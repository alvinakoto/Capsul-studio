// Copie de la recette vers la production, le jour de la bascule (J0, docs/v2/bascule.md). La recette fait foi (décision
// d'Alvin du 22 décembre 2026, après l'entretien avec Lucas) : la production n'est jamais remplie depuis Notion. La
// dernière lecture de Notion est importée dans la recette (importer.ts, puis fichiers.ts), Lucas et Alvin relisent les
// rapports, la recette est figée, puis ce script copie :
//   partenaires, clients, personnes, villes recherchées, opérations, intervenants, partenaires d'opération, fil
//   (commentaires et événements), documents (lignes et fichiers), tâches (sprint 4 : ce que l'équipe a préparé et coché),
//   modèles de mails et signatures de chacun, et le schéma reprise (pages lues, correspondances, anomalies). Les 46 modèles
//   de tâches ont les mêmes identifiants des deux côtés (migration v2_taches) : ceux de la recette, modifiés ou ajoutés par
//   un admin, remplacent ceux de la production.
// Pas les notifications (décision du 22 décembre 2026), ni les mails, simulés sur la recette, avec leurs événements du fil et
// les fiches parties avec eux (plan du 28 décembre 2026), ni un envoi de document jamais terminé.
//
//   npx tsx scripts/reprise-notion/copier-vers-production.ts               simulation : rien ne reste en production
//   npx tsx scripts/reprise-notion/copier-vers-production.ts --appliquer   écrit pour de vrai
//   ... --repetition <référence>   la même chose vers une base Supabase jetable, qui joue la production
//
// .env.local : DATABASE_URL et SUPABASE_SERVICE_ROLE_KEY (la recette, comme pour l'import et les fichiers), puis
// DATABASE_URL_PRODUCTION et SUPABASE_SERVICE_ROLE_KEY_PRODUCTION, que seul Alvin ajoute, le jour J (jamais écrites par un
// script, jamais demandées dans une conversation), et retire ensuite. Pour une répétition : DATABASE_URL_REPETITION et
// SUPABASE_SERVICE_ROLE_KEY_REPETITION ; celles de la production ne sont même pas lues.
//
// Déroulé :
//   1. la recette est lue d'un seul instantané ; toutes les lignes sont écrites en production puis annulées : les refus et
//      les contrôles se voient avant de toucher à quoi que ce soit ;
//   2. chaque fichier de la recette est lu et comparé à son empreinte. Avec --appliquer, il est rangé en production puis
//      relu : sans sa ligne, personne ne le voit encore ;
//   3. avec --appliquer, la recette est relue. Si elle a changé pendant ce temps, rien n'est écrit : relancer (les fichiers
//      déjà rangés ne sont pas renvoyés). Sinon les lignes sont écrites, en une transaction, avec les mêmes contrôles et
//      celui de chaque fichier, et la recette est relue une dernière fois juste avant de valider. La moindre erreur annule
//      toutes les lignes.
//
// Identifiants : ceux des clients, personnes, opérations, partenaires, documents, du fil et des anomalies sont gardés. Les
// comptes sont retrouvés par leur nom complet et leur rôle, les villes par leur slug (identifiants différents d'une
// base à l'autre), partout où ils apparaissent : colonnes, données des événements, mentions, jetons des commentaires,
// valeurs importées (dont l'empreinte est recalculée). Mode reprise : ni événement, ni tâche, ni notification, ni
// mail ; dates de création et auteurs gardés ; « modifié le » prend la date de la copie et « modifié par » reste vide
// (la base les pose elle-même à chaque écriture).
//
// Refus avant d'écrire : production qui n'est pas vide, colonnes différentes d'une base à l'autre, compte ou ville
// cités sans équivalent unique en production, fiche liée à une opération ou à un client de la recette, correspondance
// sans valeurs importées (l'import final doit être fait avec la fusion à trois), document dont le fichier manque ou a
// changé sur la recette, stockage privé absent en production.
//
// Sont écrits dans donnees/ (ignoré par git, données de clients) : le bilan (copie-<horodatage>.json, nombres et identifiants),
// la photo de ce que la copie a mis en production (…-production.json : une sauvegarde de tout le suivi, et ce qu'il faut à
// retirer-copie.ts pour la défaire), les fiches à rattacher et les documents à remplacer s'il y en a (…csv).
import postgres from 'postgres'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tailleFichier } from '../../lib/data/documents'
import { clefSuspecte, deposerEtRelire, empreinteFichier, enParallele, stockageSupabase, type Stockage } from '../stockage'
import { canonique, chargerEnv, connexionSuspecte, DONNEES, ecrireJson, erreurDeBase, horodatage, INSTANTANE, OUVERTE_AU_PLUS, sha256, variable } from './commun'
import { adressesProches } from './fusion'
import { PROJETS, type ControleImport } from './importer'

/** Tables copiées, dans l'ordre des clés étrangères. */
export const TABLES_COPIEES = [
  'public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes', 'public.operations', 'public.operation_membres',
  'public.operation_partenaires', 'public.activites', 'public.documents', 'public.modeles_taches', 'public.taches', 'public.modeles_mails',
  'public.signatures_mails', 'reprise.notion_brut', 'reprise.correspondances', 'reprise.anomalies',
] as const
export type TableCopiee = typeof TABLES_COPIEES[number]

/**
 * Lignes de la recette laissées de côté : mails simulés (événements, fiches parties avec eux et ce qu'elles sont devenues),
 * envois de documents jamais terminés, documents dont les 30 jours de corbeille sont passés (le ménage de la nuit les efface,
 * fichier d'abord).
 */
const FILTRES: Partial<Record<TableCopiee, string>> = {
  'public.activites': `where evenement is distinct from 'email_envoye'
                         and not exists (select 1 from public.documents d where d.email_id is not null and d.id::text = t.donnees->>'document_id')
                         -- … y compris effacée depuis par le ménage : il n'en reste que son identifiant dans le mail
                         and not exists (select 1 from public.emails e where t.donnees->>'document_id' = any (e.pieces_jointes::text[])
                                                                         and not exists (select 1 from public.documents d where d.id::text = t.donnees->>'document_id'))`,
  'public.documents': `where statut = 'disponible' and email_id is null and (supprime_le is null or supprime_le > now() - interval '30 days')`,
}
/** Déjà remplie en production par la migration, avec les mêmes identifiants : la copie la met à jour. */
export const MODELES: TableCopiee = 'public.modeles_taches'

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
  /** Fichiers des documents : lus et comparés à leur empreinte ; rangés en production (0 en simulation), ou déjà là. */
  fichiers: { documents: number; octets: number; verifies: number; ranges: number; dejaLa: number; secondes: number }
  /** Comptes cités mais inactifs en production (à activer avant d'ouvrir le suivi), lignes de la recette non copiées. */
  avertissements: string[]
  /** Documents dont le fichier manque ou a changé sur la recette : les remplacer ou les mettre à la corbeille dans Studio. */
  documentsEnDefaut: { id: string; motif: 'absent' | 'différent'; client: string; operation: string; nom: string }[]
  /** Documents (identifiants) dont un fichier est au stockage de la production sans être à copier : invisible, à effacer. */
  fichiersInattendus: string[]
  /** Fiches d'analyse de la production à la même adresse qu'une opération ouverte : à rattacher par leur auteur, jamais d'office. */
  fichesProposees: { auteur: string; fiche: string; creee: string; operation: string; client: string }[]
}

/** Stockages privés des deux projets, nécessaires dès que la recette a des documents. */
export interface Stockages { recette: Stockage; production: Stockage }

export type Ligne = Record<string, unknown>
/** Tout ce que la copie a mis en production, tel que la base le garde. */
export interface PhotoCopie { projet: string; faite_le: string; lignes: Record<TableCopiee, Ligne[]> }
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

export const nomDe = (t: string) => t.replace('public.', '')

/** `contenu` : ce que l'équipe saisit sur la ville (ni photos, propres à chaque base, ni dates). */
interface Ville { id: string; slug: string; contenu: string }
const lireVilles = (sql: postgres.Sql | postgres.TransactionSql) => sql<Ville[]>`
  select v.id::text, v.slug, (pg_catalog.to_jsonb(v) - array['id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'updated_by_nom', 'photo_path', 'carte_path', 'carte_largeur', 'carte_hauteur'])::text as contenu
    from public.villes v order by v.id`

interface Recette {
  lignes: Record<TableCopiee, Ligne[]>
  colonnes: Record<string, string>
  comptes: { id: string; nom: string | null; role: string; fonctions: string }[]
  villes: Ville[]
  mails: number
  envoisInacheves: number
  /** Documents dont les 30 jours de corbeille sont passés, que le ménage de la nuit n'a pas encore effacés. */
  perimes: number
  /** Fiches d'analyse créées sur la recette, dont celles liées à une opération ou à un client. */
  fiches: number
  fichesLiees: number
}

/** Tout ce que la copie reprend, dans un seul instantané (rien ne bouge pendant la lecture). */
async function lireRecette(src: postgres.Sql): Promise<Recette> {
  return await src.begin('isolation level repeatable read read only', async (tx) => {
    const lignes = {} as Record<TableCopiee, Ligne[]>
    for (const t of TABLES_COPIEES) {
      lignes[t] = (await tx.unsafe(`select pg_catalog.to_jsonb(t) as r from ${t} t ${FILTRES[t] ?? ''} order by pg_catalog.to_jsonb(t)::text`)).map((l) => l.r as Ligne)
    }
    const colonnes = await colonnesDes(tx)
    const comptes = await tx<Recette['comptes']>`select id::text, full_name as nom, role, array_to_string(array(select f from unnest(fonctions) f order by f), ', ') as fonctions from public.users order by id`
    const villes = await lireVilles(tx)
    const [n] = await tx<{ mails: number; envois: number; perimes: number; fiches: number; liees: number }[]>`
      select (select count(*) from public.emails)::int as mails, (select count(*) from public.documents where statut <> 'disponible')::int as envois,
             (select count(*) from public.documents where statut = 'disponible' and email_id is null and supprime_le <= now() - interval '30 days')::int as perimes,
             (select count(*) from public.projects)::int as fiches,
             (select count(*) from public.projects p where p.client_id is not null or exists (select 1 from public.operations o where o.fiche_id = p.id))::int as liees`
    return { lignes, colonnes, comptes: [...comptes], villes: [...villes], mails: n.mails, envoisInacheves: n.envois, perimes: n.perimes, fiches: n.fiches, fichesLiees: n.liees }
  }) as Recette
}

/** Lignes des tables copiées, telles que cette base les garde. */
export async function photographier(sql: postgres.Sql | postgres.TransactionSql): Promise<Record<TableCopiee, Ligne[]>> {
  const lignes = {} as Record<TableCopiee, Ligne[]>
  for (const t of TABLES_COPIEES) lignes[t] = (await sql.unsafe(`select pg_catalog.to_jsonb(t) as r from ${t} t order by pg_catalog.to_jsonb(t)::text`)).map((l) => l.r as Ligne)
  return lignes
}

interface DocumentACopier { id: string; client_id: string; operation_id: string | null; nom: string; storage_path: string; type_mime: string; taille_octets: number; sha256: string | null; supprime_le: string | null }

/**
 * Copie la recette (`source`) vers la production (`cible`). Sans `appliquer`, rien ne reste en production. `garder` reçoit la
 * photo de ce que la copie écrit, juste avant de valider.
 */
export async function copierVersProduction(source: string, cible: string, { appliquer, stockages, journal = () => {}, garder }: {
  appliquer: boolean; stockages?: Stockages; journal?: (message: string) => void; garder?: (lignes: PhotoCopie['lignes']) => void
}): Promise<BilanCopie> {
  const bilan: BilanCopie = {
    applique: false, arrete: false, refus: [], lignes: {}, comptes: [], villes: [], controles: [],
    fichiers: { documents: 0, octets: 0, verifies: 0, ranges: 0, dejaLa: 0, secondes: 0 }, avertissements: [], documentsEnDefaut: [], fichiersInattendus: [], fichesProposees: [],
  }
  const src = postgres(source, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-copie-lecture' } })
  const dst = postgres(cible, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-copie-ecriture' } })
  const shaDesFichiers = new Map<string, string>()   // par document
  const sansFichier = new Set<string>()               // à la corbeille, et leur fichier manque : laissés de côté
  try {
    const lu = await lireRecette(src)
    for (const t of TABLES_COPIEES) bilan.lignes[nomDe(t)] = { recette: lu.lignes[t].length, production: null }
    const documents = lu.lignes['public.documents'] as unknown as DocumentACopier[]
    bilan.fichiers.documents = documents.length
    bilan.fichiers.octets = documents.reduce((n, d) => n + Number(d.taille_octets ?? 0), 0)

    // 1. Refus, puis toutes les lignes écrites et annulées : les contrôles passent avant qu'un seul fichier parte
    if (lu.fichesLiees) bilan.refus.push(`${lu.fichesLiees} fiche(s) d'analyse de la recette liée(s) à une opération ou à un client : les fiches vivent en production. Les délier sur la recette, copier, puis rattacher celles de la production`)
    if (lu.fiches) bilan.avertissements.push(`${lu.fiches} fiche(s) d'analyse créée(s) sur la recette : non copiées, les fiches vivent en production`)
    const sansValeurs = lu.lignes['reprise.correspondances'].filter((c) => !c.valeurs).length
    if (sansValeurs) bilan.refus.push(`${sansValeurs} correspondance(s) sans valeurs importées : faire d'abord l'import final avec la fusion à trois`)
    if (documents.length && !stockages) bilan.refus.push(`${documents.length} document(s) sur la recette, sans la clé des deux stockages`)
    if (lu.mails) bilan.avertissements.push(`${lu.mails} mail(s) de la recette, simulés : non copiés, ni leurs événements, ni les fiches parties avec eux`)
    if (lu.envoisInacheves) bilan.avertissements.push(`${lu.envoisInacheves} envoi(s) de document jamais terminé(s) sur la recette : non copiés`)
    if (lu.perimes) bilan.avertissements.push(`${lu.perimes} document(s) à la corbeille depuis plus de 30 jours : non copiés`)
    await ecrireLignes(dst, lu, bilan, { shaDesFichiers, sansFichier }, false)
    bilan.arrete = bilan.refus.length > 0 || bilan.controles.some((c) => !c.ok)
    if (bilan.arrete) return bilan

    bilan.fichesProposees = await proposerFiches(dst, lu)

    // 2. Fichiers
    if (documents.length && stockages) {
      const debut = Date.now()
      await stockages.recette.verifier()
      await stockages.production.verifier()
      const presents = new Set((await dst<{ name: string }[]>`select name from storage.objects where bucket_id = 'documents'`).map((o) => o.name))
      const prevus = new Set(documents.map((d) => d.storage_path))
      bilan.fichiersInattendus = [...presents].filter((c) => !prevus.has(c)).map((c) => c.split('/')[0]).sort()
      if (bilan.fichiersInattendus.length) bilan.avertissements.push(`${bilan.fichiersInattendus.length} fichier(s) au stockage de la production sans document à copier : invisibles, à effacer (bilan : fichiersInattendus)`)
      const enDefaut = bilan.documentsEnDefaut
      const signaler = (d: DocumentACopier, motif: 'absent' | 'différent') => {
        if (d.supprime_le) { sansFichier.add(d.id); return }   // à la corbeille : personne ne l'attend, il n'arrête pas la bascule
        const [client, operation] = [lu.lignes['public.clients'].find((c) => c.id === d.client_id)?.nom, lu.lignes['public.operations'].find((o) => o.id === d.operation_id)?.adresse]
        enDefaut.push({ id: d.id, motif, client: String(client ?? ''), operation: String(operation ?? ''), nom: d.nom })
      }
      await enParallele(documents, 4, async (d) => {
        const octets = await stockages.recette.lire(d.storage_path)
        if (!octets) return signaler(d, 'absent')
        const sha = empreinteFichier(octets)
        if ((d.sha256 && d.sha256 !== sha) || octets.length !== Number(d.taille_octets)) return signaler(d, 'différent')
        shaDesFichiers.set(d.id, sha)
        if (++bilan.fichiers.verifies % 50 === 0) journal(`${bilan.fichiers.verifies} / ${documents.length} fichiers`)
        if (!appliquer || enDefaut.length) return
        if (await deposerEtRelire(stockages.production, d.storage_path, octets, d.type_mime, sha, presents.has(d.storage_path))) bilan.fichiers.ranges++
        else bilan.fichiers.dejaLa++
      })
      bilan.fichiers.secondes = Math.round((Date.now() - debut) / 1000)
      if (sansFichier.size) bilan.avertissements.push(`${sansFichier.size} document(s) à la corbeille dont le fichier manque : non copiés`)
      if (enDefaut.length) bilan.refus.push(`${enDefaut.length} document(s) dont le fichier manque ou a changé sur la recette (liste des documents à remplacer) : l'ajouter de nouveau dans Studio et mettre l'ancien à la corbeille, puis relancer`)
    }

    // 3. Pour de vrai, si la recette n'a pas bougé pendant la copie des fichiers
    if (appliquer && !bilan.refus.length) {
      const attendue = sha256(canonique(lu))
      const inchangee = async () => {
        if (sha256(canonique(await lireRecette(src))) === attendue) return true
        bilan.refus.push('La recette a changé pendant la copie : la figer, puis relancer')
        return false
      }
      if (await inchangee()) {
        bilan.controles = []
        await ecrireLignes(dst, lu, bilan, { shaDesFichiers, sansFichier }, true, async (tx) => {
          garder?.(await photographier(tx))
          return inchangee()
        })
      }
    }
  } finally {
    await src.end({ timeout: 5 })
    await dst.end({ timeout: 5 })
  }
  bilan.arrete = bilan.refus.length > 0 || bilan.controles.some((c) => !c.ok)
  return bilan
}

/** Fiches de la production, sans client, à la même adresse qu'une opération en cours ou en standby de la recette. */
async function proposerFiches(dst: postgres.Sql, lu: Recette): Promise<BilanCopie['fichesProposees']> {
  const fiches = await dst<{ nom: string | null; adresse: string; creee: string; auteur: string | null }[]>`
    select p.name as nom, p.adresse, p.created_at::date::text as creee, u.full_name as auteur
      from public.projects p left join public.users u on u.id = p.charge_id where p.client_id is null and p.adresse is not null order by p.created_at desc`
  const villes = (await dst<{ nom: string }[]>`select nom from public.villes`).map((v) => v.nom)
  const clients = new Map(lu.lignes['public.clients'].map((c) => [c.id, String(c.nom)]))
  return lu.lignes['public.operations'].filter((o) => o.statut === 'en_cours' || o.statut === 'standby').flatMap((o) =>
    fiches.filter((f) => adressesProches(f.adresse, String(o.adresse), villes))
      .map((f) => ({ auteur: f.auteur ?? '', fiche: f.nom ?? f.adresse, creee: f.creee, operation: String(o.adresse), client: clients.get(o.client_id) ?? '' })))
    .sort((a, b) => a.auteur.localeCompare(b.auteur, 'fr') || a.operation.localeCompare(b.operation, 'fr') || b.creee.localeCompare(a.creee))
}

/**
 * Toutes les lignes, en une transaction, puis les contrôles. Un refus, un écart, un essai (`appliquer` faux) ou une recette
 * qui a bougé au dernier moment (`avantDeValider` rend faux) annule tout.
 */
async function ecrireLignes(dst: postgres.Sql, lu: Recette, bilan: BilanCopie, { shaDesFichiers, sansFichier }: { shaDesFichiers: Map<string, string>; sansFichier: Set<string> }, appliquer: boolean, avantDeValider?: (tx: postgres.TransactionSql) => Promise<boolean>): Promise<void> {
  try {
    await dst.begin(INSTANTANE, async (tx) => {
      await tx`set local capsul.reprise = 'on'`   // ni événement, ni tâche, ni notification, ni mail
      await tx`set local lock_timeout = '5s'`
      await tx`set local statement_timeout = '300s'`
      await tx.unsafe(`set local idle_in_transaction_session_timeout = '${OUVERTE_AU_PLUS}'`)
      const colonnesCible = await colonnesDes(tx)
      const occupees: string[] = []
      for (const t of TABLES_COPIEES) {
        if (lu.colonnes[t] !== colonnesCible[t]) bilan.refus.push(`Colonnes de ${t} différentes entre la recette et la production (migrations à aligner)`)
        const n = Number((await tx.unsafe(`select count(*)::int as n from ${t}`))[0].n)
        bilan.lignes[nomDe(t)].production = n
        if (n && t !== MODELES) occupees.push(`${t} n'est pas vide en production (${n} ligne(s)) : la copie se fait sur une production vide`)
      }
      // La copie s'écrit d'un bloc : les mêmes dossiers en production, c'est qu'elle est faite (réponse perdue en route, par exemple)
      const memes = occupees.length ? (await tx<{ n: number }[]>`
        select (select count(*) from public.clients where id = any(${lu.lignes['public.clients'].map((l) => String(l.id))}::uuid[])) + (select count(*) from public.operations where id = any(${lu.lignes['public.operations'].map((l) => String(l.id))}::uuid[]))::int as n`)[0].n : 0
      if (memes && Number(memes) === lu.lignes['public.clients'].length + lu.lignes['public.operations'].length) bilan.refus.push('La copie est déjà faite : tous les clients et toutes les opérations de la recette sont en production. Rien à relancer')
      else bilan.refus.push(...occupees)
      const [{ prive }] = await tx<{ prive: boolean }[]>`select exists (select 1 from storage.buckets where id = 'documents' and not public) as prive`
      if (!prive && lu.lignes['public.documents'].length) bilan.refus.push('Stockage privé « documents » absent en production (migration v2_documents)')

      // Comptes par nom complet et rôle, villes par slug
      const comptesCible = await tx<{ id: string; nom: string | null; role: string; actif: boolean; fonctions: string }[]>`
        select id::text, full_name as nom, role, actif, array_to_string(array(select f from unnest(fonctions) f order by f), ', ') as fonctions from public.users`
      const villesCible = await lireVilles(tx)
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
      const avertir = (texte: string) => { if (!bilan.avertissements.includes(texte)) bilan.avertissements.push(texte) }
      for (const c of bilan.comptes) {
        const la = comptesCible.find((x) => x.id === c.production)!
        const ici = lu.comptes.find((x) => x.id === c.recette)!
        if (!la.actif) avertir(`Compte cité inactif en production, à activer avant d'ouvrir le suivi : ${c.nom}`)
        if (la.fonctions !== ici.fonctions) avertir(`Fonction différente en production, qui fait foi : ${c.nom} (${la.fonctions || 'aucune'} ; sur la recette : ${ici.fonctions || 'aucune'})`)
      }
      // Le catalogue des villes vit en production, où les fiches d'analyse s'en servent : jamais copié, mais dit
      const absentes = lu.villes.filter((v) => !villesCible.some((x) => x.slug === v.slug)).map((v) => v.slug)
      const differentes = lu.villes.filter((v) => villesCible.some((x) => x.slug === v.slug && x.contenu !== v.contenu)).map((v) => v.slug)
      if (absentes.length) avertir(`Ville(s) ajoutée(s) sur la recette, à créer en production si elles servent : ${absentes.join(', ')}`)
      if (differentes.length) avertir(`Ville(s) dont les chiffres ou les textes diffèrent de ceux de la production, qui restent : ${differentes.join(', ')}`)
      if (bilan.refus.length) throw new Annulation()

      // Valeurs importées : listes triées de nouveau, empreinte recalculée
      copie['reprise.correspondances'] = copie['reprise.correspondances'].map((c) => {
        const valeurs = valeursRemplacees(String(c.table_cible), c.valeurs as Ligne)
        return { ...c, valeurs, empreinte: sha256(canonique(valeurs)) }
      })
      // Un document ajouté depuis l'application n'a pas d'empreinte : celle de son fichier, relevée au passage
      // (fiche_id : les fiches d'analyse vivent en production, une copie de PDF n'a pas la sienne)
      copie['public.documents'] = copie['public.documents'].filter((d) => !sansFichier.has(String(d.id))).map((d) => ({ ...d, fiche_id: null, fiche_version: null, sha256: d.sha256 ?? shaDesFichiers.get(String(d.id)) ?? null }))

      // Écriture, dans l'ordre des clés étrangères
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
      await inserer('public.documents')
      await inserer(MODELES)
      await inserer('public.taches')   // après le fil : une tâche peut venir d'un commentaire
      await inserer('public.modeles_mails')
      await inserer('public.signatures_mails')
      await inserer('reprise.notion_brut')
      await inserer('reprise.correspondances')
      await inserer('reprise.anomalies')
      for (const t of ['public.activites', 'reprise.anomalies']) {
        await tx.unsafe(`select pg_catalog.setval(pg_catalog.pg_get_serial_sequence('${t}', 'id'), coalesce((select max(id) from ${t}), 0) + 1, false)`)
      }

      // Contrôles : un écart annule tout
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
      // Une personne retirée ou un document effacé dans Studio garde sa correspondance : seul compte ce que la recette a encore
      const idsDe = (t: TableCopiee) => copie[t].map((l) => String(l.id))
      const orphelines = (await tx<{ n: number }[]>`
        select count(*)::int as n from reprise.correspondances r
         where (r.table_cible = 'clients' and not exists (select 1 from public.clients x where x.id::text = r.cible_id))
            or (r.table_cible = 'contacts' and not exists (select 1 from public.contacts x where x.id::text = r.cible_id) and r.cible_id = any(${idsDe('public.contacts')}::text[]))
            or (r.table_cible = 'documents' and not exists (select 1 from public.documents x where x.id::text = r.cible_id) and r.cible_id = any(${idsDe('public.documents')}::text[]))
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
            or exists (select 1 from public.documents d where d.ajoute_par::text = e.id or d.supprime_par::text = e.id)
            or exists (select 1 from public.modeles_mails m where m.user_id::text = e.id)
            or exists (select 1 from public.signatures_mails s where s.user_id::text = e.id)
            or exists (select 1 from reprise.correspondances r where r.valeurs::text like '%' || e.id || '%')`)[0].n
      controle('Identifiants de comptes ou de villes de la recette restés en production', 0, restes)
      const [doc] = await tx<{ octets: string; corbeille: number; visibles: number; sans_empreinte: number; sans_fichier: number }[]>`
        select coalesce(sum(d.taille_octets), 0)::text as octets, count(*) filter (where d.supprime_le is not null)::int as corbeille,
               count(*) filter (where d.categorie in ('fiche_renseignements', 'financement') and not d.confidentiel)::int as visibles,
               count(*) filter (where d.sha256 is null)::int as sans_empreinte,
               count(*) filter (where not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = d.storage_path
                                                     and (o.metadata->>'size')::bigint = d.taille_octets))::int as sans_fichier
          from public.documents d`
      controle('Octets des documents', copie['public.documents'].reduce((n, d) => n + Number(d.taille_octets ?? 0), 0), Number(doc.octets))
      controle('Documents à la corbeille', copie['public.documents'].filter((d) => d.supprime_le).length, doc.corbeille)
      controle('Pièces confidentielles visibles de toute l\'équipe', 0, doc.visibles)
      if (appliquer) {
        controle('Documents sans empreinte', 0, doc.sans_empreinte)
        controle('Documents sans leur fichier au stockage de la production', 0, doc.sans_fichier)
      }
      const effetsApres = await compterEffets()
      controle('Tâches ajoutées, celles de la recette et aucune autre', copie['public.taches'].length, effetsApres.taches - effetsAvant.taches)
      const aFaire = (await tx<{ n: number }[]>`select count(*)::int as n from public.taches where statut = 'a_faire'`)[0].n
      controle('Tâches à faire', copie['public.taches'].filter((t) => t.statut === 'a_faire').length, aFaire)
      controle('Notifications créées', 0, effetsApres.notifications - effetsAvant.notifications)
      controle('Mails créés', 0, effetsApres.emails - effetsAvant.emails)
      if (bilan.controles.some((c) => !c.ok)) throw new Annulation()
      if (!appliquer || (avantDeValider && !await avantDeValider(tx))) throw new Annulation()
      bilan.applique = true
    })
  } catch (e) {
    bilan.applique = false
    if (!(e instanceof Annulation)) throw erreurDeBase(e)
  }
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

/** Photo d'une copie, à côté de son bilan (retirer-copie.ts prend la plus récente). */
export const nomPhoto = (nom: string) => `${nom}-production.json`

async function principal() {
  const args = process.argv.slice(2)
  let appliquer = false
  let repetition: string | null = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--appliquer') appliquer = true
    else if (args[i] === '--repetition') {
      repetition = args[++i] ?? ''
      if (!/^[a-z]{20}$/.test(repetition) || Object.values(PROJETS).includes(repetition)) { console.error('--repetition : référence (20 lettres) d\'un projet Supabase jetable, ni la recette ni la production'); process.exit(2) }
    } else { console.error(`Option inconnue : ${args[i]} (voir l'en-tête du script)`); process.exit(2) }
  }
  chargerEnv()
  const suffixe = repetition ? '_REPETITION' : '_PRODUCTION'
  const [reference, quoi] = repetition ? [repetition, 'la base jetable de la répétition'] : [PROJETS.production, 'la production']
  const quand = `ajoutée par Alvin dans .env.local ${repetition ? 'pour la répétition' : 'le jour de la bascule'}`
  const recette = variable('DATABASE_URL', 'connexion Postgres de la recette, dans .env.local')
  const production = variable(`DATABASE_URL${suffixe}`, `connexion Postgres de ${quoi}, ${quand}`)
  const cles = {
    recette: variable('SUPABASE_SERVICE_ROLE_KEY', 'clé secrète de la recette (Supabase, branche recette, Settings, API Keys), dans .env.local'),
    production: variable(`SUPABASE_SERVICE_ROLE_KEY${suffixe}`, `clé secrète de ${quoi}, ${quand}`),
  }
  // Chaque connexion et chaque clé vise son projet, et lui seul
  for (const [nom, base, souci] of [
    ['DATABASE_URL', 'la recette', connexionSuspecte(recette, PROJETS.recette)], [`DATABASE_URL${suffixe}`, quoi, connexionSuspecte(production, reference)],
    ['SUPABASE_SERVICE_ROLE_KEY', 'la recette', clefSuspecte(cles.recette, PROJETS.recette)], [`SUPABASE_SERVICE_ROLE_KEY${suffixe}`, quoi, clefSuspecte(cles.production, reference)],
  ]) {
    if (souci) { console.error(`${nom} (${base}) : ${souci}. Rien n'est copié.`); process.exit(2) }
  }
  const stockage = (projet: string, cle: string) => stockageSupabase(`https://${projet}.supabase.co`, cle)
  const nom = join(DONNEES, `copie-${horodatage()}`)
  const photo = nomPhoto(nom)
  const b = await copierVersProduction(recette, production, {
    appliquer, stockages: { recette: stockage(PROJETS.recette, cles.recette), production: stockage(reference, cles.production) }, journal: (m) => console.log(`  ${m}`),
    garder: (lignes) => writeFileSync(photo, JSON.stringify({ projet: reference, faite_le: new Date().toISOString(), lignes } satisfies PhotoCopie), 'utf8'),
  })
  if (!b.applique) rmSync(photo, { force: true })   // rien n'a été écrit : cette photo ne dirait rien de vrai
  const fichier = `${nom}.json`
  ecrireJson(fichier, { ...b, fichesProposees: b.fichesProposees.length, documentsEnDefaut: b.documentsEnDefaut.map(({ id, motif }) => ({ id, motif })) })
  const tableau = (suite: string, entetes: string[], lignes: string[][]) => {
    if (!lignes.length) return
    const csv = (x: string) => (/[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)
    writeFileSync(`${nom}-${suite}.csv`, `\ufeff${[entetes, ...lignes].map((l) => l.map(csv).join(';')).join('\n')}\n`, 'utf8')
  }
  tableau('fiches-a-rattacher', ['Auteur', 'Fiche d\'analyse', 'Créée le', 'Opération', 'Client'], b.fichesProposees.map((f) => [f.auteur, f.fiche, f.creee, f.operation, f.client]))
  tableau('documents-a-remplacer', ['Client', 'Opération', 'Document', 'Fichier', 'Identifiant'], b.documentsEnDefaut.map((d) => [d.client, d.operation, d.nom, d.motif, d.id]))
  const etat = `${b.applique ? `Copie écrite dans ${quoi}` : b.arrete ? 'Copie arrêtée, rien n\'est écrit' : 'Simulation, rien n\'est écrit'}${repetition ? ' (répétition)' : ''}`
  console.log(`${etat}.`)
  for (const [t, n] of Object.entries(b.lignes)) console.log(`  ${t} : ${n.recette} ligne(s) de la recette${n.production ? `, ${n.production} déjà en production` : ''}`)
  const f = b.fichiers
  if (f.documents) console.log(`Fichiers : ${f.verifies} / ${f.documents} vérifiés (${tailleFichier(f.octets)}), ${f.ranges} rangés en production, ${f.dejaLa} déjà là, en ${f.secondes} s`)
  console.log(`Comptes cités : ${b.comptes.length} (retrouvés par nom complet et rôle) ; villes citées : ${b.villes.length} (par slug)`)
  for (const r of b.refus) console.log(`Refus : ${r}`)
  for (const a of b.avertissements) console.log(`À savoir : ${a}`)
  for (const c of b.controles) if (!c.ok) console.log(`Contrôle en écart : ${c.nom} (attendu ${c.attendu}, trouvé ${c.trouve})`)
  if (b.documentsEnDefaut.length) console.log(`Documents à remplacer : ${nom}-documents-a-remplacer.csv (noms de clients)`)
  if (b.fichesProposees.length) console.log(`Fiches d'analyse à la même adresse qu'une opération ouverte : ${b.fichesProposees.length}, à rattacher par leur auteur (${nom}-fiches-a-rattacher.csv, noms de clients)`)
  console.log(`Bilan : ${fichier}`)
  if (b.applique) console.log(`Photo de la copie, à ranger dans SharePoint avec l'export de Notion : ${photo} (tout le suivi, données de clients). Pour défaire la copie : retirer-copie.ts`)
  if (b.arrete) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
