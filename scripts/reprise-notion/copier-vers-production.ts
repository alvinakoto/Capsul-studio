// Copie de la recette vers la production, le jour de la bascule (J0). La recette fait foi (décision d'Alvin du
// 22 décembre 2026, après l'entretien avec Lucas) : la production n'est jamais remplie depuis Notion. La dernière
// lecture de Notion est importée dans la recette (importer.ts), Lucas et Alvin relisent import.md et corrections.md,
// la recette est figée, puis ce script copie, en une seule transaction :
//   partenaires, clients, personnes, villes recherchées, opérations, intervenants, partenaires d'opération, fil
//   (commentaires et événements), tâches (sprint 4 : ce que l'équipe a préparé et coché), et le schéma reprise (pages
//   lues, correspondances, anomalies). Les 46 modèles de tâches ont les mêmes identifiants des deux côtés (migration
//   v2_taches) : ceux de la recette, modifiés ou ajoutés par un admin, remplacent ceux de la production.
// Pas les notifications (décision du 22 décembre 2026). Documents et mails n'existent pas encore dans le suivi : la copie
// refuse s'il y en a sur la recette, plutôt que de les perdre.
//
//   npx tsx scripts/reprise-notion/copier-vers-production.ts               simulation : tout est écrit puis annulé
//   npx tsx scripts/reprise-notion/copier-vers-production.ts --appliquer   écrit pour de vrai
//
// .env.local : DATABASE_URL (la recette, comme pour l'import) et DATABASE_URL_PRODUCTION, que seul Alvin ajoute, le
// jour J (jamais écrite par un script, jamais demandée dans une conversation).
//
// Identifiants : ceux des clients, personnes, opérations, partenaires, du fil et des anomalies sont gardés. Les
// comptes sont retrouvés par leur nom complet et leur rôle, les villes par leur slug (identifiants différents d'une
// base à l'autre), partout où ils apparaissent : colonnes, données des événements, mentions, jetons des commentaires,
// valeurs importées (dont l'empreinte est recalculée). Mode reprise : ni événement, ni tâche, ni notification, ni
// mail ; dates de création et auteurs gardés ; « modifié le » prend la date de la copie et « modifié par » reste vide
// (la base les pose elle-même à chaque écriture).
//
// Refus avant d'écrire : production qui n'est pas vide, colonnes différentes d'une base à l'autre, compte ou ville
// cités sans équivalent unique en production, documents ou mails sur la recette, fiche liée à une opération
// ou à un client de la recette, correspondance sans valeurs importées (l'import final doit être fait avec la fusion à
// trois). Après l'écriture, contrôles chiffrés ; un écart annule tout.
import postgres from 'postgres'
import { join } from 'node:path'
import { canonique, chargerEnv, DONNEES, ecrireJson, horodatage, sha256, variable } from './commun'
import { PROJETS, type ControleImport } from './importer'

/** Tables copiées, dans l'ordre des clés étrangères. */
export const TABLES_COPIEES = [
  'public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes', 'public.operations', 'public.operation_membres',
  'public.operation_partenaires', 'public.activites', 'public.modeles_taches', 'public.taches', 'reprise.notion_brut', 'reprise.correspondances',
  'reprise.anomalies',
] as const
type TableCopiee = typeof TABLES_COPIEES[number]

/** Tables du suivi qui citent un client ou une opération et que la copie ne sait pas reprendre : vides sur la recette. */
const TABLES_NON_COPIEES = ['public.documents', 'public.emails'] as const
/** Déjà remplie en production par la migration, avec les mêmes identifiants : la copie la met à jour. */
const MODELES: TableCopiee = 'public.modeles_taches'

export interface BilanCopie {
  /** Écrit pour de vrai (false : simulation, ou copie arrêtée). */
  applique: boolean
  /** Arrêtée avant d'écrire (refus) ou annulée par un contrôle. */
  arrete: boolean
  /** Raisons d'un arrêt avant écriture. */
  refus: string[]
  lignes: Record<string, { recette: number; production: number | null }>
  /** Comptes cités par les lignes copiées : identifiant de la recette, de la production, nom complet. */
  comptes: { recette: string; production: string; nom: string }[]
  villes: { slug: string; recette: string; production: string }[]
  controles: ControleImport[]
  /** Comptes cités mais inactifs en production (à activer avant d'ouvrir le suivi). */
  avertissements: string[]
}

type Ligne = Record<string, unknown>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const UUID_ET_ROLE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(.+)$/
const JETON = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/g

/**
 * Remplace, dans une valeur quelconque (ligne, jsonb, tableau), les identifiants de comptes et de villes de la recette
 * par ceux de la production : valeur seule, « compte:rôle » (intervenants des valeurs importées) et jeton de mention
 * « <@compte> ». Un identifiant de la recette sans équivalent est noté dans `manquants`.
 */
export function remplacerIdentifiants(v: unknown, table: Map<string, string>, connus: Set<string>, manquants: Set<string>): unknown {
  if (typeof v === 'string') {
    if (UUID.test(v)) {
      if (table.has(v)) return table.get(v)
      if (connus.has(v)) manquants.add(v)
      return v
    }
    const r = UUID_ET_ROLE.exec(v)
    if (r && (table.has(r[1]) || connus.has(r[1]))) {
      if (!table.has(r[1])) { manquants.add(r[1]); return v }
      return `${table.get(r[1])}:${r[2]}`
    }
    return v.replace(JETON, (jeton, id: string) => {
      if (table.has(id)) return `<@${table.get(id)}>`
      if (connus.has(id)) manquants.add(id)
      return jeton
    })
  }
  if (Array.isArray(v)) return v.map((x) => remplacerIdentifiants(x, table, connus, manquants))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remplacerIdentifiants(x, table, connus, manquants)]))
  return v
}

/** Valeurs importées d'une correspondance, identifiants remplacés : listes de nouveau triées, comme à l'import. */
export function valeursRemplacees(tableCible: string, valeurs: Ligne): Ligne {
  const v = { ...valeurs }
  if (tableCible === 'clients' && Array.isArray(v.villes)) v.villes = [...(v.villes as string[])].sort()
  if (tableCible === 'operations' && Array.isArray(v.intervenants)) v.intervenants = [...(v.intervenants as string[])].sort()
  return v
}

class Annulation extends Error {}

const nomDe = (t: string) => t.replace('public.', '')

/** Copie la recette (`source`) vers la production (`cible`). Sans `appliquer`, tout est écrit puis annulé. */
export async function copierVersProduction(source: string, cible: string, { appliquer }: { appliquer: boolean }): Promise<BilanCopie> {
  const bilan: BilanCopie = { applique: false, arrete: false, refus: [], lignes: {}, comptes: [], villes: [], controles: [], avertissements: [] }
  const src = postgres(source, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-copie-lecture' } })
  const dst = postgres(cible, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-copie-ecriture' } })
  try {
    // 1. Lecture de la recette, dans un seul instantané (rien ne bouge pendant la lecture)
    const lu = await src.begin('isolation level repeatable read read only', async (tx) => {
      const lignes = {} as Record<TableCopiee, Ligne[]>
      for (const t of TABLES_COPIEES) {
        lignes[t] = (await tx.unsafe(`select pg_catalog.to_jsonb(t) as r from ${t} t`)).map((l) => l.r as Ligne)
      }
      const colonnes = await colonnesDes(tx)
      const comptes = await tx<{ id: string; nom: string | null; role: string }[]>`select id::text, full_name as nom, role from public.users`
      const villes = await tx<{ id: string; slug: string }[]>`select id::text, slug from public.villes`
      const nonCopiees: Record<string, number> = {}
      for (const t of TABLES_NON_COPIEES) nonCopiees[t] = Number((await tx.unsafe(`select count(*)::int as n from ${t}`))[0].n)
      const fiches = (await tx<{ n: number }[]>`
        select ((select count(*) from public.operations where fiche_id is not null) + (select count(*) from public.projects where client_id is not null))::int as n`)[0].n
      return { lignes, colonnes, comptes, villes, nonCopiees, fiches }
    })
    for (const t of TABLES_COPIEES) bilan.lignes[nomDe(t)] = { recette: lu.lignes[t].length, production: null }

    // 2. Refus avant d'écrire
    for (const [t, n] of Object.entries(lu.nonCopiees)) if (n) bilan.refus.push(`${n} ligne(s) dans ${t} sur la recette : la copie ne les reprend pas`)
    if (lu.fiches) bilan.refus.push(`${lu.fiches} fiche(s) liée(s) à une opération ou à un client sur la recette : les fiches vivent en production, à relier après la copie`)
    const sansValeurs = lu.lignes['reprise.correspondances'].filter((c) => !c.valeurs).length
    if (sansValeurs) bilan.refus.push(`${sansValeurs} correspondance(s) sans valeurs importées : faire d'abord l'import final avec la fusion à trois`)

    await dst.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`   // ni événement, ni tâche, ni notification, ni mail
      await tx`set local lock_timeout = '5s'`
      await tx`set local statement_timeout = '300s'`
      const colonnesCible = await colonnesDes(tx)
      for (const t of TABLES_COPIEES) {
        if (lu.colonnes[t] !== colonnesCible[t]) bilan.refus.push(`Colonnes de ${t} différentes entre la recette et la production (migrations à aligner)`)
        const n = Number((await tx.unsafe(`select count(*)::int as n from ${t}`))[0].n)
        bilan.lignes[nomDe(t)].production = n
        if (n && t !== MODELES) bilan.refus.push(`${t} n'est pas vide en production (${n} ligne(s)) : la copie se fait sur une production vide`)
      }

      // Comptes par nom complet et rôle, villes par slug
      const comptesCible = await tx<{ id: string; nom: string | null; role: string; actif: boolean }[]>`select id::text, full_name as nom, role, actif from public.users`
      const villesCible = await tx<{ id: string; slug: string }[]>`select id::text, slug from public.villes`
      const table = new Map<string, string>()
      const connus = new Set([...lu.comptes.map((c) => c.id), ...lu.villes.map((v) => v.id)])
      for (const c of lu.comptes) {
        const memes = comptesCible.filter((x) => (x.nom ?? '').trim() === (c.nom ?? '').trim() && x.role === c.role && (c.nom ?? '').trim() !== '')
        if (memes.length === 1) table.set(c.id, memes[0].id)
      }
      for (const v of lu.villes) {
        const meme = villesCible.find((x) => x.slug === v.slug)
        if (meme) table.set(v.id, meme.id)
      }
      const manquants = new Set<string>()
      const copie = {} as Record<TableCopiee, Ligne[]>
      for (const t of TABLES_COPIEES) copie[t] = lu.lignes[t].map((l) => remplacerIdentifiants(l, table, connus, manquants) as Ligne)
      for (const id of manquants) {
        const c = lu.comptes.find((x) => x.id === id)
        const v = lu.villes.find((x) => x.id === id)
        bilan.refus.push(c ? `Compte cité sans équivalent unique en production (nom complet et rôle) : ${c.nom ?? id} (${c.role})`
          : `Ville citée absente du catalogue de la production : ${v?.slug ?? id}`)
      }
      const cites = new Set<string>()
      const relever = (v: unknown) => {
        if (typeof v === 'string') { if (UUID.test(v)) cites.add(v); else { const r = UUID_ET_ROLE.exec(v); if (r) cites.add(r[1]); for (const m of v.matchAll(JETON)) cites.add(m[1]) } }
        else if (Array.isArray(v)) v.forEach(relever)
        else if (v && typeof v === 'object') Object.values(v).forEach(relever)
      }
      for (const t of TABLES_COPIEES) lu.lignes[t].forEach(relever)
      bilan.comptes = lu.comptes.filter((c) => cites.has(c.id) && table.has(c.id)).map((c) => ({ recette: c.id, production: table.get(c.id)!, nom: c.nom ?? '' }))
      bilan.villes = lu.villes.filter((v) => cites.has(v.id) && table.has(v.id)).map((v) => ({ slug: v.slug, recette: v.id, production: table.get(v.id)! }))
      for (const c of bilan.comptes) {
        if (!comptesCible.find((x) => x.id === c.production)?.actif) bilan.avertissements.push(`Compte cité inactif en production : ${c.nom}`)
      }
      if (bilan.refus.length) throw new Annulation()

      // Valeurs importées : listes triées de nouveau, empreinte recalculée
      copie['reprise.correspondances'] = copie['reprise.correspondances'].map((c) => {
        const valeurs = valeursRemplacees(String(c.table_cible), c.valeurs as Ligne)
        return { ...c, valeurs, empreinte: sha256(canonique(valeurs)) }
      })

      // 3. Écriture, dans l'ordre des clés étrangères
      const compterEffets = async () => (await tx<{ taches: number; notifications: number; emails: number }[]>`
        select (select count(*) from public.taches)::int as taches, (select count(*) from public.notifications)::int as notifications,
               (select count(*) from public.emails)::int as emails`)[0]
      const effetsAvant = await compterEffets()
      // Lignes passées en un objet jsonb (tx.json : encodé une seule fois), colonnes reprises par jsonb_populate_recordset
      const inserer = async (t: TableCopiee) => {
        if (!copie[t].length) return
        const nom = tx(t)
        const identite = t === 'public.activites' || t === 'reprise.anomalies' ? tx`overriding system value` : tx``
        const conflit = t === 'public.operation_membres'
          ? tx`on conflict (operation_id, user_id) do update set role = excluded.role, ajoute_par = excluded.ajoute_par, ajoute_le = excluded.ajoute_le`
          : t === MODELES
            ? tx`on conflict (id) do update set code = excluded.code, etape = excluded.etape, ordre = excluded.ordre, titre = excluded.titre, aide = excluded.aide,
                 role_cible = excluded.role_cible, echeance_ref = excluded.echeance_ref, echeance_jours = excluded.echeance_jours, natures = excluded.natures,
                 sauf_comptant = excluded.sauf_comptant, sauf_interne = excluded.sauf_interne, role_partenaire = excluded.role_partenaire, actif = excluded.actif`
            : tx``
        await tx`insert into ${nom} ${identite} select * from pg_catalog.jsonb_populate_recordset(null::${nom}, ${tx.json(copie[t] as postgres.JSONValue)}::jsonb) ${conflit}`
      }
      await inserer('public.partenaires')
      await inserer('public.clients')
      await inserer('public.contacts')
      await inserer('public.client_villes')
      await inserer('public.operations')   // c_operations_apres ajoute le référent en « charge » : repris tel quel ci-dessous
      await inserer('public.operation_membres')
      await inserer('public.operation_partenaires')
      await inserer('public.activites')
      await inserer(MODELES)
      await inserer('public.taches')   // après le fil : une tâche peut venir d'un commentaire
      await inserer('reprise.notion_brut')
      await inserer('reprise.correspondances')
      await inserer('reprise.anomalies')
      for (const t of ['public.activites', 'reprise.anomalies']) {
        await tx.unsafe(`select pg_catalog.setval(pg_catalog.pg_get_serial_sequence('${t}', 'id'), coalesce((select max(id) from ${t}), 0) + 1, false)`)
      }

      // 4. Contrôles : un écart annule tout
      const controle = (nom: string, attendu: number, trouve: number) => bilan.controles.push({ nom, attendu, trouve, ok: attendu === trouve })
      for (const t of TABLES_COPIEES) {
        const n = Number((await tx.unsafe(`select count(*)::int as n from ${t}`))[0].n)
        controle(`Lignes de ${t}`, copie[t].length, n)
      }
      const somme = (lignes: Ligne[], col: string) => Math.round(lignes.reduce((s, l) => s + (l[col] === null || l[col] === undefined ? 0 : Number(l[col])), 0) * 100)
      const sommes = (await tx<Record<string, string>[]>`
        select (select coalesce(sum(budget), 0) from public.clients)::text as budget,
               (select coalesce(sum(prix_affiche), 0) from public.operations)::text as prix_affiche,
               (select coalesce(sum(prix_achat), 0) from public.operations)::text as prix_achat,
               (select coalesce(sum(budget_travaux), 0) from public.operations)::text as budget_travaux,
               (select coalesce(sum(budget_decoration), 0) from public.operations)::text as budget_decoration,
               (select coalesce(sum(honoraires_achat_factures), 0) from public.operations)::text as honoraires_achat_factures`)[0]
      controle('Somme des budgets des clients (centimes)', somme(copie['public.clients'], 'budget'), Math.round(Number(sommes.budget) * 100))
      for (const c of ['prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration', 'honoraires_achat_factures']) {
        controle(`Somme de ${c} (centimes)`, somme(copie['public.operations'], c), Math.round(Number(sommes[c]) * 100))
      }
      const orphelines = (await tx<{ n: number }[]>`
        select count(*)::int as n from reprise.correspondances r
         where (r.table_cible = 'clients' and not exists (select 1 from public.clients x where x.id::text = r.cible_id))
            or (r.table_cible = 'contacts' and not exists (select 1 from public.contacts x where x.id::text = r.cible_id)
                and exists (select 1 from pg_catalog.jsonb_array_elements(${tx.json(lu.lignes['public.contacts'].map((k) => k.id) as never)}::jsonb) as e(id) where e.id #>> '{}' = r.cible_id))
            or (r.table_cible = 'operations' and not exists (select 1 from public.operations x where x.id::text = r.cible_id))
            or (r.table_cible = 'activites' and not exists (select 1 from public.activites x where x.id::text = r.cible_id))`)[0].n
      controle('Correspondances qui ne désignent plus rien', 0, orphelines)
      const empreintes = await tx<{ empreinte: string; valeurs: Ligne }[]>`select empreinte, valeurs from reprise.correspondances`
      controle('Correspondances dont l\'empreinte n\'est pas celle des valeurs', 0, empreintes.filter((c) => sha256(canonique(c.valeurs)) !== c.empreinte).length)
      const referents = (await tx<{ n: number }[]>`
        select count(*)::int as n from public.operations o
         where o.charge_id is not null
           and not exists (select 1 from public.operation_membres m where m.operation_id = o.id and m.user_id = o.charge_id and m.role = 'charge')`)[0].n
      controle('Opérations dont le référent n\'est pas intervenant « charge »', 0, referents)
      const restes = (await tx<{ n: number }[]>`
        select count(*)::int as n from pg_catalog.jsonb_array_elements_text(${tx.json([...connus].filter((id) => table.has(id) && table.get(id) !== id) as never)}::jsonb) as e(id)
         where exists (select 1 from public.clients c where c.charge_id::text = e.id or c.created_by::text = e.id)
            or exists (select 1 from public.operations o where o.charge_id::text = e.id or o.created_by::text = e.id or o.ville_id::text = e.id)
            or exists (select 1 from public.operation_membres m where m.user_id::text = e.id or m.ajoute_par::text = e.id)
            or exists (select 1 from public.activites a where a.auteur_id::text = e.id or a.donnees::text like '%' || e.id || '%' or a.contenu like '%' || e.id || '%')
            or exists (select 1 from public.taches t where t.assigne_id::text = e.id or t.traitee_par::text = e.id or t.created_by::text = e.id)
            or exists (select 1 from public.client_villes v where v.ville_id::text = e.id)
            or exists (select 1 from reprise.correspondances r where r.valeurs::text like '%' || e.id || '%')`)[0].n
      controle('Identifiants de comptes ou de villes de la recette restés en production', 0, restes)
      const effetsApres = await compterEffets()
      controle('Tâches ajoutées, celles de la recette et aucune autre', copie['public.taches'].length, effetsApres.taches - effetsAvant.taches)
      const aFaire = (await tx<{ n: number }[]>`select count(*)::int as n from public.taches where statut = 'a_faire'`)[0].n
      controle('Tâches à faire', copie['public.taches'].filter((t) => t.statut === 'a_faire').length, aFaire)
      controle('Notifications créées', 0, effetsApres.notifications - effetsAvant.notifications)
      controle('Mails créés', 0, effetsApres.emails - effetsAvant.emails)
      if (bilan.controles.some((c) => !c.ok)) throw new Annulation()
      if (!appliquer) throw new Annulation()
      bilan.applique = true
    })
  } catch (e) {
    if (!(e instanceof Annulation)) throw e
  } finally {
    await src.end({ timeout: 5 })
    await dst.end({ timeout: 5 })
  }
  bilan.arrete = bilan.refus.length > 0 || bilan.controles.some((c) => !c.ok)
  return bilan
}

/** Colonnes de chaque table copiée (nom et type, dans l'ordre) : elles doivent être les mêmes des deux côtés. */
async function colonnesDes(tx: postgres.TransactionSql): Promise<Record<string, string>> {
  const lignes = await tx<{ t: string; colonnes: string }[]>`
    select n.nspname || '.' || c.relname as t,
           pg_catalog.string_agg(a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum) as colonnes
      from pg_catalog.pg_attribute a
      join pg_catalog.pg_class c on c.oid = a.attrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname || '.' || c.relname = any(${[...TABLES_COPIEES]}::text[]) and a.attnum > 0 and not a.attisdropped
     group by 1`
  return Object.fromEntries(lignes.map((l) => [l.t, l.colonnes]))
}

// ─── Commande ─────────────────────────────────────────────────────────────────────────────────────────────────

async function principal() {
  const args = process.argv.slice(2)
  const inconnues = args.filter((a) => a !== '--appliquer')
  if (inconnues.length) { console.error(`Option inconnue : ${inconnues.join(' ')} (voir l'en-tête du script)`); process.exit(2) }
  const appliquer = args.includes('--appliquer')
  chargerEnv()
  const recette = variable('DATABASE_URL', 'connexion Postgres de la recette, dans .env.local')
  const production = variable('DATABASE_URL_PRODUCTION', 'connexion Postgres de la production, ajoutée par Alvin dans .env.local le jour de la bascule')
  if (!recette.includes(PROJETS.recette) || recette.includes(PROJETS.production)) { console.error(`DATABASE_URL ne vise pas la recette (projet ${PROJETS.recette}) : rien n'est copié.`); process.exit(2) }
  if (!production.includes(PROJETS.production) || production.includes(PROJETS.recette)) { console.error(`DATABASE_URL_PRODUCTION ne vise pas la production (projet ${PROJETS.production}) : rien n'est copié.`); process.exit(2) }

  const b = await copierVersProduction(recette, production, { appliquer })
  const fichier = join(DONNEES, `copie-${horodatage()}.json`)
  ecrireJson(fichier, b)
  const etat = b.applique ? 'Copie écrite en production' : b.arrete ? 'Copie arrêtée, rien n\'est écrit' : 'Simulation, rien n\'est écrit'
  console.log(`${etat}.`)
  for (const [t, n] of Object.entries(b.lignes)) console.log(`  ${t} : ${n.recette} ligne(s) de la recette${n.production ? `, ${n.production} déjà en production` : ''}`)
  console.log(`Comptes cités : ${b.comptes.length} (retrouvés par nom complet et rôle) ; villes citées : ${b.villes.length} (par slug)`)
  for (const r of b.refus) console.log(`Refus : ${r}`)
  for (const a of b.avertissements) console.log(`À faire avant d'ouvrir le suivi : ${a}`)
  for (const c of b.controles) if (!c.ok) console.log(`Contrôle en écart : ${c.nom} (attendu ${c.attendu}, trouvé ${c.trouve})`)
  console.log(`Bilan : ${fichier}`)
  if (b.arrete) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
