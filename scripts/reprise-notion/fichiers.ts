// Fichiers de Notion vers les documents de Studio (spécification v2, section 10 ; sprint 5, étape 2) : devis, factures,
// fiches projet, fiches de renseignements. Après l'import des clients et des opérations (importer.ts), sur la recette ; la
// production reçoit ensuite les documents de la recette (copier-vers-production.ts), jamais ceux de Notion.
//
//   npx tsx scripts/reprise-notion/fichiers.ts --cible recette               simulation : tout est téléchargé et vérifié
//   npx tsx scripts/reprise-notion/fichiers.ts --cible recette --appliquer   range les fichiers et écrit leurs lignes
//   options : --sauf <n°>   laisse de côté un fichier que rien ne débloque (numéro donné par le rapport ; répétable)
//             --retirer     retire les documents repris que personne n'a touchés dans Studio (simulation sans --appliquer)
//
// Variables (.env.local) : NOTION_TOKEN, DATABASE_URL (la recette) et SUPABASE_SERVICE_ROLE_KEY (clé secrète de la recette,
// collée par Alvin). Ni Notion ni Studio ne sont modifiés par une simulation.
//
// Déroulé :
//   1. chaque page reprise qui a des fichiers est relue dans Notion : ses liens signés valent une heure ;
//   2. les fichiers encore inconnus sont téléchargés (copies locales dans donnees/fichiers/, ignorées par git, effacées une
//      fois les documents rangés), leur empreinte et leur format vérifiés ;
//   3. un fichier impossible à reprendre (téléchargement, format, taille) arrête tout, avant la moindre écriture : le
//      rapport le nomme. Relancer ne retélécharge pas les autres ;
//   4. chaque fichier est rangé dans le stockage privé, puis relu et comparé à son empreinte ;
//   5. les lignes s'écrivent en une transaction, en mode reprise : ni événement, ni tâche, ni notification, ni mail ; sans
//      auteur, à la date de la page dans Notion. Un contrôle en écart annule tout.
//
// Rejouable : un fichier déjà repris est reconnu par son contenu. Un document renommé, rangé ailleurs, supprimé ou effacé
// dans Studio le reste ; un fichier retiré de Notion garde son document. Rapport : donnees/fichiers-<horodatage>.md (noms
// de clients) ; l'écran n'affiche que des nombres.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import postgres from 'postgres'
import { MOTS_CATEGORIE, TAILLE_MAX_DOCUMENT, tailleFichier, type CategorieDocument } from '../../lib/data/documents'
import { avecReprise, clefSuspecte, deposerEtRelire, empreinteFichier, enParallele, fileDeTaches, stockageSupabase, type Stockage } from '../stockage'
import type { CodeBase } from './bases'
import { canonique, chargerEnv, connexionSuspecte, DONNEES, ecrireJson, erreurDeBase, horodatage, INSTANTANE, OUVERTE_AU_PLUS, RACINE, sha256, variable } from './commun'
import { egal } from './fusion'
import {
  COLONNES_DE_FICHIERS, colonneInconnue, disparusDeNotion, examiner, numeroFichier, planifierFichiers, refusTaille, sourceDuLien, trierFichiers,
  type Contenu, type DocumentExistant, type DocumentRepris, type Dossier, type FichierListe, type PlanFichiers, type ValeursFichier,
} from './import-fichiers'
import type { AnomaliePrevue } from './import-clients'
import { PROJETS, type ControleImport } from './importer'
import { clientNotion, ErreurNotion, type ClientNotion } from './notion'
import { lirePage, type FichierLu } from './pages'

/** Étiquette des anomalies de ce script (reprise.anomalies.donnees.etape), remplacées à chaque passage. */
const ETAPE = 'fichiers'
/** Copies locales des fichiers téléchargés, nommées par leur identité, jamais par leur nom. */
export const COPIES = join(DONNEES, 'fichiers')

interface PageADeplier {
  base: CodeBase
  page_id: string
  titre: string | null
  fichiers: FichierLu[]
  cree_le: string
  lu_le: string
  client_id: string | null
  operation_id: string | null
  client: string | null
}

/** Un fichier dans le rapport : son dossier et son nom (données de clients : jamais à l'écran). */
interface FichierNomme { dossier: string; propriete: string; nom: string; numero: string }

export interface BilanFichiers {
  /** Écrit pour de vrai (false : simulation, ou reprise arrêtée). */
  applique: boolean
  /** Arrêtée avant d'écrire, ou annulée par un contrôle. */
  arrete: boolean
  pages: { relues: number; ecartees: number }
  fichiers: { listes: number; nouveaux: number; dejaRepris: number; identiques: number; laisses: number; bloques: number; pagesEcartees: number; plusDansNotion: number }
  octets: { nouveaux: number }
  parType: Partial<Record<CategorieDocument, { fichiers: number; octets: number }>>
  controles: ControleImport[]
  anomalies: AnomaliePrevue[]
  secondes: { lecture: number; rangement: number }
  details: {
    bloques: (FichierNomme & { message: string })[]
    laisses: (FichierNomme & { motif: string })[]
    renommes: (FichierNomme & { studio: string })[]
    /** Type lu dans le nom du fichier, et non donné par sa colonne. */
    selonLeNom: (FichierNomme & { type: string })[]
    identiques: FichierNomme[]
    pagesEcartees: FichierNomme[]
    /** Documents repris auparavant dont le fichier n'est plus au stockage. */
    sansFichier: { id: string; dossier: string; nom: string }[]
    /** Nom du dossier de chaque page citée par une anomalie. */
    pages: Record<string, string>
    lecture: string | null
  }
}

class Annulation extends Error {}
class LienExpire extends Error {}
class TropGros extends Error { constructor(readonly octets: number) { super('trop gros') } }

/**
 * Télécharge un fichier de Notion et vérifie qu'il est arrivé entier, à sa taille annoncée. L'ETag ne sert pas : Notion
 * chiffre ses fichiers, il ressemble à une empreinte MD5 mais n'est pas celle du contenu.
 */
export async function telechargerFichier(lien: string, fetchImpl: typeof fetch = fetch, pause?: (ms: number) => Promise<void>): Promise<Buffer> {
  return avecReprise(async () => {
    const r = await fetchImpl(lien, { signal: AbortSignal.timeout(300_000) })
    if (r.status === 403 || r.status === 404) throw new LienExpire(`lien refusé (${r.status})`)
    if (!r.ok) throw new Error(`téléchargement refusé (${r.status})`)
    const annonce = Number(r.headers.get('content-length') ?? NaN)
    if (annonce > TAILLE_MAX_DOCUMENT) { await r.body?.cancel(); throw new TropGros(annonce) }
    const octets = Buffer.from(await r.arrayBuffer())
    if (Number.isFinite(annonce) && !r.headers.get('content-encoding') && octets.length !== annonce) throw new Error('fichier incomplet')
    return octets
  }, (e) => e instanceof LienExpire || e instanceof TropGros, pause)
}

export interface EntreeFichiers {
  /** Connexion Postgres de la base visée. */
  url: string
  stockage: Stockage
  notion: ClientNotion
  appliquer: boolean
  /** Dossier des copies locales. */
  copies: string
  /** Numéros des fichiers à laisser de côté. */
  sauf?: Set<string>
  telecharger?: (lien: string) => Promise<Buffer>
  journal?: (message: string) => void
}

/** Relit une page : ses fichiers du moment, et leurs liens signés ; « corbeille », ou null si Notion ne la donne pas. */
async function relirePage(notion: ClientNotion, p: PageADeplier): Promise<{ fichiers: FichierListe[]; liens: Map<string, string> } | 'corbeille' | null> {
  let brute
  try {
    brute = await notion.page(p.page_id)
  } catch (e) {
    if (e instanceof ErreurNotion && e.statut === 404) return null
    throw e
  }
  if (brute.in_trash ?? brute.archived) return 'corbeille'
  const fichiers: FichierListe[] = []
  const liens = new Map<string, string>()
  await lirePage(notion, p.base, brute, {
    contenu: p.fichiers.some((f) => f.propriete.startsWith('(')),   // texte de la page et sous-pages : seulement s'ils en ont
    surLien: (f, lien) => {
      const source = sourceDuLien(lien)
      fichiers.push({ base: p.base, page_id: p.page_id, propriete: f.propriete, rang: f.rang, nom: f.nom, externe: f.type === 'external', source })
      if (lien) liens.set(source, lien)
    },
  })
  return { fichiers, liens }
}

const clePage = (f: { base: string; page_id: string }) => `${f.base}:${f.page_id}`

export async function reprendreFichiers(e: EntreeFichiers): Promise<BilanFichiers> {
  const journal = e.journal ?? (() => {})
  const telecharger = e.telecharger ?? ((lien: string) => telechargerFichier(lien))
  const bilan: BilanFichiers = {
    applique: false, arrete: false, pages: { relues: 0, ecartees: 0 },
    fichiers: { listes: 0, nouveaux: 0, dejaRepris: 0, identiques: 0, laisses: 0, bloques: 0, pagesEcartees: 0, plusDansNotion: 0 },
    octets: { nouveaux: 0 }, parType: {}, controles: [], anomalies: [], secondes: { lecture: 0, rangement: 0 },
    details: { bloques: [], laisses: [], renommes: [], selonLeNom: [], identiques: [], pagesEcartees: [], sansFichier: [], pages: {}, lecture: null },
  }
  let titres = new Map<string, string>()   // dossier de chaque page, pour le rapport
  const signaler = (a: AnomaliePrevue) => {
    bilan.anomalies.push(a)
    const page = a.base && a.page_id ? `${a.base}:${a.page_id}` : null
    if (page && titres.has(page)) bilan.details.pages[page] = titres.get(page)!
  }
  const debut = Date.now()
  mkdirSync(e.copies, { recursive: true })
  const copie = (source: string) => join(e.copies, source)
  const sql = postgres(e.url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-fichiers' } })
  try {
    // 1. Ce que la base sait : pages qui ont des fichiers, leur client et leur opération, documents déjà là
    const depart = await lireDepart(sql)
    await e.stockage.verifier()
    titres = new Map(depart.pages.map((p) => [clePage(p), [p.titre, p.client].filter((x, i, l) => x && l.indexOf(x) === i).join(', ')]))
    const nomme = (f: { base: string; page_id: string; propriete: string; nom: string; source?: string }): FichierNomme =>
      ({ dossier: titres.get(clePage(f)) ?? '', propriete: f.propriete, nom: f.nom, numero: numeroFichier(f.source ?? '') })
    bilan.details.lecture = depart.pages.map((p) => p.lu_le).sort().at(-1) ?? null
    const dossiers = new Map<string, Dossier>()
    for (const p of depart.pages) {
      if (p.client_id) { dossiers.set(clePage(p), { clientId: p.client_id, operationId: p.operation_id }); continue }
      bilan.pages.ecartees++
      bilan.fichiers.pagesEcartees += p.fichiers.length
      bilan.details.pagesEcartees.push(...p.fichiers.map((f) => nomme({ ...p, ...f })))
      signaler({ base: p.base, page_id: p.page_id, gravite: 'info', code: 'fichiers_page_ecartee', message: `Page sans client ni opération dans Studio : ${p.fichiers.length} fichier(s) non repris`, donnees: { fichiers: p.fichiers.length } })
    }

    // 2. Notion, page par page ; les téléchargements suivent aussitôt, 5 à la fois
    const listes: FichierListe[] = []
    const relues = new Set<string>()
    const recus = new Map<string, Contenu>()        // par identité du fichier
    const refuses = new Map<string, { code: string; message: string }>()
    const demandes = new Set<string>()              // un même fichier listé par deux pages n'est téléchargé qu'une fois
    const file = fileDeTaches(5)
    let octetsRecus = 0
    const recevoir = async (f: FichierListe, p: PageADeplier, lien: string) => {
      try {
        let octets: Buffer
        if (existsSync(copie(f.source))) octets = readFileSync(copie(f.source))
        else {
          try { octets = await telecharger(lien) } catch (err) {
            if (!(err instanceof LienExpire)) throw err
            const relue = await relirePage(e.notion, p)
            const neuf = relue && relue !== 'corbeille' ? relue.liens.get(f.source) : null
            if (!neuf) throw err
            octets = await telecharger(neuf)
          }
          writeFileSync(`${copie(f.source)}.part`, octets)
          renameSync(`${copie(f.source)}.part`, copie(f.source))
        }
        const contenu = examiner(f, octets, empreinteFichier(octets))
        if ('code' in contenu) { refuses.set(f.source, contenu); return }
        recus.set(f.source, contenu)
        octetsRecus += contenu.taille
        if (recus.size % 25 === 0) journal(`${recus.size} fichiers reçus, ${tailleFichier(octetsRecus)}`)
      } catch (err) {
        refuses.set(f.source, err instanceof TropGros ? refusTaille(err.octets) : { code: 'telechargement_impossible', message: `Téléchargement impossible : ${(err as Error).message}` })
      }
    }
    const aRelire = depart.pages.filter((p) => dossiers.has(clePage(p)))
    const introuvables = new Map<CodeBase, number>()
    for (const p of aRelire) {
      const relue = await relirePage(e.notion, p)
      if (!relue || relue === 'corbeille') {
        if (!relue) introuvables.set(p.base, (introuvables.get(p.base) ?? 0) + 1)
        const dejaLa = depart.repris.filter((r) => r.valeurs && clePage(r) === clePage(p)).length
        const manquent = Math.max(0, p.fichiers.length - dejaLa)
        signaler({
          base: p.base, page_id: p.page_id, gravite: manquent ? 'a_verifier' : 'info', code: 'page_absente_de_notion', donnees: { fichiers: p.fichiers.length, manquent },
          message: `Page ${relue ? 'à la corbeille de Notion' : 'introuvable dans Notion'} : ${manquent ? `${manquent} de ses ${p.fichiers.length} fichier(s) ne sont pas repris. La rétablir dans Notion, ou laisser : rien d'autre ne les demande` : 'ses documents, déjà repris, restent dans Studio'}`,
        })
        continue
      }
      relues.add(clePage(p))
      if (++bilan.pages.relues % 50 === 0) journal(`${bilan.pages.relues} / ${aRelire.length} pages relues`)
      const liste = (l: { propriete: string; rang: number; nom: string }[]) => l.map((f) => `${f.propriete}|${f.rang}|${f.nom}`).sort()
      if (!egal(liste(relue.fichiers), liste(p.fichiers))) {
        signaler({ base: p.base, page_id: p.page_id, gravite: 'info', code: 'page_changee', message: 'Fichiers changés dans Notion depuis la lecture enregistrée : ceux d\'aujourd\'hui sont suivis' })
      }
      listes.push(...relue.fichiers)
      for (const f of trierFichiers(relue.fichiers, depart.repris, e.sauf)) {
        if (f.etat !== 'a_telecharger' || demandes.has(f.source)) continue
        demandes.add(f.source)
        const lien = relue.liens.get(f.source)
        if (lien) await file.ajouter(() => recevoir(f, p, lien))   // attend une place : un lien ne sert que frais
        else refuses.set(f.source, { code: 'telechargement_impossible', message: 'Notion ne donne aucun lien pour ce fichier' })
      }
    }
    await file.fin()
    // Toute une base introuvable : c'est l'accès de l'intégration qui manque, pas les pages
    for (const [base, n] of introuvables) {
      if (n === aRelire.filter((p) => p.base === base).length && !depart.repris.some((r) => r.base === base && r.valeurs)) {
        signaler({ base: null, page_id: null, gravite: 'bloquante', code: 'base_inaccessible', message: `Base « ${base} » : aucune de ses ${n} page(s) à fichiers n'est accessible. La partager de nouveau avec l'intégration dans Notion, puis relancer`, donnees: { base } })
      }
    }

    // 3. Tri complet, dans l'ordre des pages : le résultat ne dépend pas de l'ordre d'arrivée
    const tries = trierFichiers(listes, depart.repris, e.sauf)
    bilan.fichiers.listes = listes.length
    bilan.fichiers.dejaRepris = tries.filter((f) => f.etat === 'deja_repris').length
    const MOTIFS = { laisse: 'laissé de côté (--sauf)', externe: 'lien externe, gardé dans import_notion', piece_identite: 'pièce d\'identité d\'après son nom : elles ne se gardent pas dans Studio' } as const
    for (const f of tries) {
      if (f.etat !== 'laisse' && f.etat !== 'externe' && f.etat !== 'piece_identite') continue
      bilan.fichiers.laisses++
      bilan.details.laisses.push({ ...nomme(f), motif: MOTIFS[f.etat] })
      signaler({ base: f.base, page_id: f.page_id, gravite: f.etat === 'externe' ? 'info' : 'a_verifier', code: `fichier_${f.etat}`, message: `Fichier non repris : ${MOTIFS[f.etat]}`, donnees: { propriete: f.propriete, numero: numeroFichier(f.source) } })
    }
    for (const f of tries.filter((x) => x.etat === 'a_telecharger' && colonneInconnue(x))) {
      refuses.set(f.source, { code: 'colonne_inconnue', message: `Colonne « ${f.propriete} » absente de l'inventaire : dire d'abord son type de document dans import-fichiers.ts (COLONNES_DE_FICHIERS) et bases.ts` })
    }
    for (const f of tries.filter((x) => x.etat === 'a_telecharger' && refuses.has(x.source))) {
      const { code, message } = refuses.get(f.source)!
      bilan.fichiers.bloques++
      bilan.details.bloques.push({ ...nomme(f), message })
      signaler({ base: f.base, page_id: f.page_id, gravite: 'bloquante', code, message, donnees: { propriete: f.propriete, numero: numeroFichier(f.source) } })
    }

    // Un fichier déjà ajouté à la main dans Studio, au même dossier : même taille, puis même contenu
    const documents = depart.documents
    const telecharges = tries.filter((f) => f.etat === 'a_telecharger' && recus.has(f.source)).map((f) => ({ fichier: f as FichierListe, contenu: recus.get(f.source)! }))
    const tailles = new Set(telecharges.map((t) => `${dossiers.get(clePage(t.fichier))!.clientId}:${t.contenu.taille}`))
    for (const d of documents.filter((x) => !x.sha256 && tailles.has(`${x.client_id}:${x.taille_octets}`))) {
      const octets = await e.stockage.lire(d.storage_path)
      if (octets) d.sha256 = empreinteFichier(octets)
    }

    const plan = planifierFichiers(telecharges, { dossiers, creeLe: new Map(depart.pages.map((p) => [clePage(p), p.cree_le])), repris: depart.repris, documents })
    bilan.fichiers.nouveaux = plan.nouveaux.length
    bilan.fichiers.identiques = plan.identiques.length
    bilan.fichiers.dejaRepris += plan.dejaRepris.length
    bilan.details.identiques = plan.identiques.map((i) => nomme(i.fichier))
    for (const { ligne, fichier } of plan.nouveaux) {
      bilan.octets.nouveaux += ligne.taille_octets
      const t = bilan.parType[ligne.categorie] ??= { fichiers: 0, octets: 0 }
      t.fichiers++
      t.octets += ligne.taille_octets
      if (ligne.nom !== fichier.nom) bilan.details.renommes.push({ ...nomme(fichier), studio: ligne.nom })
      if (ligne.categorie !== COLONNES_DE_FICHIERS[`${fichier.base}:${fichier.propriete}`]?.categorie) {
        bilan.details.selonLeNom.push({ ...nomme(fichier), type: `${MOTS_CATEGORIE[ligne.categorie].libelle}${ligne.confidentiel ? ' (confidentiel)' : ''}` })
      }
    }
    const disparus = disparusDeNotion(listes, depart.repris, relues, new Map([...recus].map(([s, c]) => [s, c.sha256])))
    bilan.fichiers.plusDansNotion = disparus.length
    for (const d of disparus) {
      signaler({ base: d.base as CodeBase, page_id: d.page_id, gravite: 'info', code: 'fichier_retire_de_notion', message: 'Fichier repris qui n\'est plus dans Notion : son document reste dans Studio', donnees: { document: d.cible_id } })
    }
    bilan.secondes.lecture = Math.round((Date.now() - debut) / 1000)
    if (bilan.anomalies.some((a) => a.gravite === 'bloquante')) { bilan.arrete = true; return bilan }

    // 4. Fichiers d'abord, sans leur ligne personne ne les voit ; puis les lignes, en une transaction
    const debutRangement = Date.now()
    if (e.appliquer) {
      let ranges = 0
      await enParallele(plan.nouveaux, 4, async ({ ligne, fichier }) => {
        await deposerEtRelire(e.stockage, ligne.storage_path, readFileSync(copie(fichier.source)), ligne.type_mime, ligne.sha256, depart.stockes.has(ligne.storage_path))
        if (++ranges % 25 === 0) journal(`${ranges} / ${plan.nouveaux.length} fichiers rangés`)
      })
    }
    await ecrire(sql, plan, bilan, listes.length, e.appliquer)
    bilan.secondes.rangement = Math.round((Date.now() - debutRangement) / 1000)
    bilan.arrete = bilan.controles.some((c) => !c.ok)
    if (bilan.applique) rmSync(e.copies, { recursive: true, force: true })
    return bilan
  } finally {
    await sql.end({ timeout: 5 })
  }
}

/** Pages qui ont des fichiers et leur dossier, documents de Studio, documents déjà repris, fichiers déjà au stockage. */
async function lireDepart(sql: postgres.Sql): Promise<{ pages: PageADeplier[]; repris: DocumentRepris[]; documents: DocumentExistant[]; stockes: Set<string> }> {
  const [{ pret }] = await sql<{ pret: boolean }[]>`select exists (select 1 from storage.buckets where id = 'documents' and not public) as pret`
  if (!pret) throw new Error('Stockage privé « documents » absent : appliquer d\'abord la migration v2_documents sur cette base. Rien n\'est écrit.')
  // Une page d'opération suit son opération ; les autres, leur client ; une interaction, le client de son événement
  const pages = await sql<PageADeplier[]>`
    select n.base, n.page_id::text, n.titre, n.fichiers, n.cree_le::text, n.lu_le::text, o.id::text as operation_id,
           coalesce(o.client_id, case when n.base <> 'suivi_projets' then coalesce(c.id, a.client_id) end)::text as client_id,
           (select x.nom from public.clients x where x.id = coalesce(o.client_id, c.id, a.client_id)) as client
      from reprise.notion_brut n
      left join reprise.correspondances ro on ro.base = n.base and ro.page_id = n.page_id and ro.table_cible = 'operations' and ro.rang = 0
      left join public.operations o on o.id::text = ro.cible_id
      left join reprise.correspondances rc on rc.base = n.base and rc.page_id = n.page_id and rc.table_cible = 'clients' and rc.rang = 0
      left join public.clients c on c.id::text = rc.cible_id
      left join reprise.correspondances ra on ra.base = n.base and ra.page_id = n.page_id and ra.table_cible = 'activites' and ra.rang = 0
      left join public.activites a on a.id::text = ra.cible_id
     where pg_catalog.jsonb_array_length(n.fichiers) > 0
     order by n.base, n.cree_le, n.page_id`
  const repris = await sql<DocumentRepris[]>`
    select base, page_id::text, rang::int as rang, cible_id, valeurs from reprise.correspondances where table_cible = 'documents'`
  const documents = await sql<DocumentExistant[]>`
    select id::text, client_id::text, operation_id::text, nom, sha256, taille_octets::int as taille_octets, storage_path, supprime_le is not null as corbeille
      from public.documents where statut = 'disponible' order by created_at, id`
  const stockes = await sql<{ name: string }[]>`select name from storage.objects where bucket_id = 'documents'`
  return { pages: [...pages], repris: [...repris], documents: [...documents], stockes: new Set(stockes.map((s) => s.name)) }
}

/** Lignes, correspondances et anomalies, en une transaction ; un contrôle en écart, ou une simulation, annule tout. */
async function ecrire(sql: postgres.Sql, plan: PlanFichiers, bilan: BilanFichiers, listes: number, appliquer: boolean) {
  const json = (tx: postgres.TransactionSql, v: unknown) => tx.json(v as postgres.JSONValue)
  try {
    await sql.begin(INSTANTANE, async (tx) => {
      await tx`set local capsul.reprise = 'on'`   // ni événement, ni tâche, ni notification, ni mail
      await tx`set local lock_timeout = '5s'`
      await tx`set local statement_timeout = '60s'`
      await tx.unsafe(`set local idle_in_transaction_session_timeout = '${OUVERTE_AU_PLUS}'`)
      const compter = async () => (await tx<{ activites: number; taches: number; notifications: number; emails: number; reprises: number }[]>`
        select (select count(*) from public.activites)::int as activites, (select count(*) from public.taches)::int as taches,
               (select count(*) from public.notifications)::int as notifications, (select count(*) from public.emails)::int as emails,
               (select count(*) from reprise.correspondances where table_cible = 'documents')::int as reprises`)[0]
      const avant = await compter()
      if (plan.nouveaux.length) {
        await tx`
          insert into public.documents (id, client_id, operation_id, categorie, nom, storage_path, type_mime, taille_octets, statut, confidentiel, sha256, notion_ref, created_at)
          select x.id, x.client_id, x.operation_id, x.categorie, x.nom, x.storage_path, x.type_mime, x.taille_octets, x.statut, x.confidentiel, x.sha256, x.notion_ref, x.created_at
            from pg_catalog.jsonb_to_recordset(${json(tx, plan.nouveaux.map((n) => n.ligne))}::jsonb) as x(id uuid, client_id uuid, operation_id uuid, categorie text,
              nom text, storage_path text, type_mime text, taille_octets bigint, statut text, confidentiel boolean, sha256 text, notion_ref text, created_at timestamptz)`
      }
      if (plan.correspondances.length) {
        await tx`
          insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte, valeurs)
          select x.base, x.page_id, x.rang, 'documents', x.cible_id, x.empreinte, x.valeurs
            from pg_catalog.jsonb_to_recordset(${json(tx, plan.correspondances.map((c) => ({ ...c, empreinte: sha256(canonique(c.valeurs)) })))}::jsonb)
                 as x(base text, page_id uuid, rang smallint, cible_id text, empreinte text, valeurs jsonb)`
      }
      await tx`delete from reprise.anomalies where donnees->>'etape' = ${ETAPE}`
      if (bilan.anomalies.length) {
        await tx`
          insert into reprise.anomalies (base, page_id, gravite, code, message, donnees)
          select x.base, x.page_id, x.gravite, x.code, x.message, x.donnees
            from pg_catalog.jsonb_to_recordset(${json(tx, bilan.anomalies.map((a) => ({ ...a, donnees: { ...(a.donnees ?? {}), etape: ETAPE } })))}::jsonb)
                 as x(base text, page_id uuid, gravite text, code text, message text, donnees jsonb)`
      }

      // Contrôles
      const controle = (nom: string, attendu: number, trouve: number) => bilan.controles.push({ nom, attendu, trouve, ok: attendu === trouve })
      const apres = await compter()
      const f = bilan.fichiers
      controle('Fichiers des pages reprises : nouveaux, déjà repris, identiques ou laissés de côté', listes, f.nouveaux + f.dejaRepris + f.identiques + f.laisses)
      const ids = plan.nouveaux.map((n) => n.ligne.id)
      const [ranges] = await tx<{ n: number; octets: string }[]>`
        select count(*)::int as n, coalesce(sum(taille_octets), 0)::text as octets from public.documents where id = any(${ids}::uuid[]) and statut = 'disponible' and sha256 is not null`
      controle('Documents ajoutés', plan.nouveaux.length, ranges.n)
      controle('Octets des documents ajoutés', bilan.octets.nouveaux, Number(ranges.octets))
      controle('Correspondances ajoutées', plan.correspondances.length, apres.reprises - avant.reprises)
      const [ecarts] = await tx<{ sans_fichier: number; visibles: number; mal_ranges: number }[]>`
        select count(*) filter (where not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = d.storage_path
                                                     and (o.metadata->>'size')::bigint = d.taille_octets))::int as sans_fichier,
               count(*) filter (where d.categorie in ('fiche_renseignements', 'financement') and not d.confidentiel)::int as visibles,
               count(*) filter (where d.categorie = 'fiche_renseignements' and d.operation_id is not null)::int as mal_ranges
          from public.documents d
         where d.notion_ref is not null and d.supprime_le is null and (${appliquer} or d.id <> all(${ids}::uuid[]))`
      controle(`Documents repris sans leur fichier au stockage${appliquer ? '' : ' (passages précédents)'}`, 0, ecarts.sans_fichier)
      if (ecarts.sans_fichier) {
        bilan.details.sansFichier = [...await tx<{ id: string; dossier: string; nom: string }[]>`
          select d.id::text, coalesce(o.adresse, c.nom) as dossier, d.nom from public.documents d join public.clients c on c.id = d.client_id left join public.operations o on o.id = d.operation_id
           where d.notion_ref is not null and d.supprime_le is null and (${appliquer} or d.id <> all(${ids}::uuid[]))
             and not exists (select 1 from storage.objects x where x.bucket_id = 'documents' and x.name = d.storage_path and (x.metadata->>'size')::bigint = d.taille_octets)`]
      }
      controle('Pièces confidentielles visibles de toute l\'équipe', 0, ecarts.visibles)
      controle('Fiches de renseignements rangées à une opération', 0, ecarts.mal_ranges)
      controle('Événements créés', 0, apres.activites - avant.activites)
      controle('Tâches créées', 0, apres.taches - avant.taches)
      controle('Notifications créées', 0, apres.notifications - avant.notifications)
      controle('Mails créés', 0, apres.emails - avant.emails)
      if (!appliquer || bilan.controles.some((c) => !c.ok)) throw new Annulation()
      bilan.applique = true
    })
  } catch (e) {
    bilan.applique = false
    if (!(e instanceof Annulation)) throw erreurDeBase(e)
  }
}

/**
 * Retire les documents repris que personne n'a touchés dans Studio (ni renommés, ni rangés ailleurs, ni supprimés), leurs
 * fichiers et leurs correspondances, pour recommencer une reprise. Les autres restent, avec leur correspondance.
 */
export async function retirerFichiers(url: string, stockage: Stockage, { appliquer }: { appliquer: boolean }): Promise<{ retires: number; gardes: number; applique: boolean }> {
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-fichiers' } })
  try {
    let chemins: string[] = []
    const r = { retires: 0, gardes: 0, applique: false }
    try {
      await sql.begin(INSTANTANE, async (tx) => {
        await tx`set local capsul.reprise = 'on'`
        await tx`set local lock_timeout = '5s'`
        await tx.unsafe(`set local idle_in_transaction_session_timeout = '${OUVERTE_AU_PLUS}'`)
        const corr = await tx<{ cible_id: string; valeurs: ValeursFichier }[]>`select cible_id, valeurs from reprise.correspondances where table_cible = 'documents'`
        const lignes = await tx<{ id: string; nom: string; categorie: string; operation_id: string | null; confidentiel: boolean; storage_path: string; supprime_le: Date | null }[]>`
          select id::text, nom, categorie, operation_id::text, confidentiel, storage_path, supprime_le from public.documents where notion_ref is not null for update`
        const range = new Map(corr.filter((c) => c.valeurs?.range).map((c) => [c.cible_id, c.valeurs.range!]))
        const intacts = lignes.filter((l) => !l.supprime_le && egal(range.get(l.id), { nom: l.nom, categorie: l.categorie, operation_id: l.operation_id, confidentiel: l.confidentiel }))
        const ids = intacts.map((l) => l.id)
        chemins = intacts.map((l) => l.storage_path)
        r.retires = ids.length
        r.gardes = lignes.length - ids.length
        await tx`delete from reprise.correspondances where table_cible = 'documents' and (cible_id = any(${ids}::text[]) or valeurs->'range' = 'null'::jsonb)`
        await tx`delete from public.documents where id = any(${ids}::uuid[])`
        await tx`delete from reprise.anomalies where donnees->>'etape' = ${ETAPE}`
        if (!appliquer) throw new Annulation()
        r.applique = true
      })
    } catch (e) {
      if (!(e instanceof Annulation)) throw erreurDeBase(e)
    }
    if (r.applique) await stockage.retirer(chemins)   // sans leur ligne, personne ne les voyait déjà plus
    return r
  } finally {
    await sql.end({ timeout: 5 })
  }
}

// ─── Rapport ──────────────────────────────────────────────────────────────────────────────────────────────────

const cellule = (t: string) => t.replace(/\|/g, '\\|').replace(/\n/g, ' ')

export function rapportFichiers(b: BilanFichiers, { cible }: { cible: string }): string {
  const l: string[] = []
  l.push(`# Fichiers de Notion, ${b.applique ? 'rangés dans Studio' : b.arrete ? 'reprise arrêtée, rien n\'est écrit' : 'simulation, rien n\'est écrit'}`, '')
  l.push(`Base « ${cible} ». Pages connues par la lecture du ${b.details.lecture?.slice(0, 10) ?? '-'}, relues à l'instant dans Notion (${b.pages.relues}).`, '')
  const f = b.fichiers
  l.push('| | Fichiers |', '|---|---|', `| Dans les pages reprises | ${f.listes} |`, `| Nouveaux | ${f.nouveaux} (${tailleFichier(b.octets.nouveaux)}) |`,
    `| Déjà repris | ${f.dejaRepris} |`, `| Identiques à un document du même dossier | ${f.identiques} |`, `| Laissés de côté | ${f.laisses} |`, `| Impossibles à reprendre | ${f.bloques} |`,
    `| Repris auparavant, retirés de Notion depuis (document gardé) | ${f.plusDansNotion} |`, `| Dans des pages non reprises | ${f.pagesEcartees} |`, '')
  const types = Object.entries(b.parType).sort((x, y) => y[1].fichiers - x[1].fichiers)
  if (types.length) {
    l.push('## Nouveaux documents, par type', '', '| Type | Documents | Taille |', '|---|---|---|')
    for (const [c, t] of types) l.push(`| ${MOTS_CATEGORIE[c as CategorieDocument].libelle} | ${t.fichiers} | ${tailleFichier(t.octets)} |`)
    l.push('')
  }
  if (b.controles.length) {
    l.push('## Contrôles', '', '| Contrôle | Attendu | Trouvé | |', '|---|---|---|---|')
    for (const c of b.controles) l.push(`| ${c.nom} | ${c.attendu} | ${c.trouve} | ${c.ok ? 'ok' : '**écart**'} |`)
    l.push('')
  }
  const tableau = <T extends FichierNomme>(titre: string, liste: T[], colonne: string, valeur: (x: T) => string, aide?: string) => {
    if (!liste.length) return
    l.push(`## ${titre} : ${liste.length}`, '')
    if (aide) l.push(aide, '')
    l.push(`| Dossier | Colonne Notion | Fichier | ${colonne} |`, '|---|---|---|---|')
    for (const x of liste) l.push(`| ${cellule(x.dossier)} | ${cellule(x.propriete)} | ${cellule(x.nom)} | ${cellule(valeur(x))} |`)
    l.push('')
  }
  tableau('Impossibles à reprendre', b.details.bloques, 'Pourquoi', (x) => `${x.message} (n° ${x.numero})`, 'Rien n\'est écrit tant qu\'il en reste. Corriger dans Notion puis relancer, ou laisser le fichier de côté : `--sauf <n°>`.')
  if (b.details.sansFichier.length) {
    l.push(`## Documents dont le fichier manque au stockage : ${b.details.sansFichier.length}`, '', 'Rien n\'est écrit tant qu\'il en reste. Ajouter de nouveau le fichier dans Studio et mettre l\'ancien à la corbeille, puis relancer.', '', '| Dossier | Document |', '|---|---|',
      ...b.details.sansFichier.map((d) => `| ${cellule(d.dossier)} | ${cellule(d.nom)} |`), '')
  }
  tableau('Laissés de côté', b.details.laisses, 'Pourquoi', (x) => x.motif)
  tableau('Noms changés', b.details.renommes, 'Dans Studio', (x) => x.studio, 'Un nom qui ne disait rien prend celui de son type ; deux fichiers différents du même dossier ne portent jamais le même nom.')
  tableau('Types lus dans le nom du fichier', b.details.selonLeNom, 'Type', (x) => x.type, 'Leur colonne n\'aurait pas donné ce type. À corriger d\'un clic dans Studio s\'il est faux.')
  tableau('Identiques à un document du même dossier, rangés une seule fois', b.details.identiques, 'N°', (x) => x.numero)
  tableau('Dans des pages non reprises (écartées par le rapprochement, ou retirées de Notion)', b.details.pagesEcartees, '', () => '')
  const generales = b.anomalies.filter((a) => a.gravite === 'bloquante' && !a.page_id)
  if (generales.length) l.push('## Bloquant', '', ...generales.map((a) => `- ${a.message}`), '')
  const autres = b.anomalies.filter((a) => a.gravite !== 'bloquante' && !/^fichier/.test(a.code))
  if (autres.length) {
    l.push('## À vérifier et pour information', '', '| | Dossier | Message |', '|---|---|---|')
    for (const a of autres) l.push(`| ${a.gravite === 'a_verifier' ? 'à vérifier' : 'info'} | ${cellule(b.details.pages[`${a.base}:${a.page_id}`] ?? '')} | ${cellule(a.message)} |`)
    l.push('')
  }
  return l.join('\n') + '\n'
}

// ─── Commande ─────────────────────────────────────────────────────────────────────────────────────────────────

async function principal() {
  const args = process.argv.slice(2)
  const sauf = new Set<string>()
  let cible: string | null = null
  let appliquer = false
  let retirer = false
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--cible') cible = args[++i] ?? null
    else if (a === '--appliquer') appliquer = true
    else if (a === '--retirer') retirer = true
    else if (a === '--sauf') { const n = args[++i] ?? ''; if (!/^[0-9a-f]{12}$/.test(n)) { console.error('--sauf : numéro de fichier donné par le rapport (12 caractères)'); process.exit(2) } sauf.add(n) }
    else { console.error(`Option inconnue : ${a} (voir l'en-tête du script)`); process.exit(2) }
  }
  if (cible !== 'recette') {
    console.error(cible === 'production'
      ? 'Refusé : la production reçoit les documents de la recette (copier-vers-production.ts), jamais ceux de Notion.'
      : 'Préciser la base visée : --cible recette')
    process.exit(2)
  }
  chargerEnv()
  const url = variable('DATABASE_URL', 'connexion Postgres de la recette, dans .env.local')
  const cle = variable('SUPABASE_SERVICE_ROLE_KEY', 'clé secrète de la recette (Supabase, branche recette, Settings, API Keys), dans .env.local')
  for (const [nom, souci] of [['DATABASE_URL', connexionSuspecte(url, PROJETS.recette)], ['SUPABASE_SERVICE_ROLE_KEY', clefSuspecte(cle, PROJETS.recette)]]) {
    if (souci) { console.error(`${nom} (la recette) : ${souci}. Rien n'est fait.`); process.exit(2) }
  }
  const stockage = stockageSupabase(`https://${PROJETS.recette}.supabase.co`, cle)

  if (retirer) {
    const r = await retirerFichiers(url, stockage, { appliquer })
    console.log(`${r.applique ? 'Retirés' : 'Simulation, rien n\'est retiré'} : ${r.retires} document(s) repris intact(s) ; gardés : ${r.gardes} touché(s) dans Studio.`)
    return
  }
  const notion = clientNotion({ jeton: variable('NOTION_TOKEN', 'jeton de l\'intégration Notion de la reprise, dans .env.local'), journal: (m) => console.log(`  ${m}`) })
  const b = await reprendreFichiers({ url, stockage, notion, appliquer, copies: COPIES, sauf, journal: (m) => console.log(`  ${m}`) })
  const nom = join(DONNEES, `fichiers-${horodatage()}`)
  writeFileSync(`${nom}.md`, rapportFichiers(b, { cible }), 'utf8')
  ecrireJson(`${nom}.json`, { ...b, details: undefined })

  const f = b.fichiers
  console.log(`${b.applique ? 'Fichiers rangés dans la base' : b.arrete ? 'Reprise arrêtée, rien n\'est écrit' : 'Simulation, rien n\'est écrit'} (« ${cible} »).`)
  console.log(`Pages relues : ${b.pages.relues} ; fichiers listés : ${f.listes} ; dans des pages non reprises : ${f.pagesEcartees}`)
  console.log(`Nouveaux : ${f.nouveaux} (${tailleFichier(b.octets.nouveaux)}), déjà repris : ${f.dejaRepris}, identiques : ${f.identiques}, laissés de côté : ${f.laisses}, impossibles à reprendre : ${f.bloques}, retirés de Notion : ${f.plusDansNotion}`)
  console.log(`Types : ${Object.entries(b.parType).map(([c, t]) => `${MOTS_CATEGORIE[c as CategorieDocument].libelle.toLowerCase()} ${t!.fichiers}`).join(', ') || 'aucun'}`)
  console.log(`Durée : lecture ${b.secondes.lecture} s, rangement ${b.secondes.rangement} s`)
  for (const c of b.controles) if (!c.ok) console.log(`Contrôle en écart : ${c.nom} (attendu ${c.attendu}, trouvé ${c.trouve})`)
  for (const [code, n] of Object.entries(b.anomalies.reduce<Record<string, number>>((m, a) => ({ ...m, [`${a.gravite} ${a.code}`]: (m[`${a.gravite} ${a.code}`] ?? 0) + 1 }), {}))) console.log(`Anomalie ${code} : ${n}`)
  console.log(`Rapport : ${relative(RACINE, `${nom}.md`)}`)
  if (!b.applique && existsSync(COPIES)) console.log(`Copies locales gardées pour la suite : ${relative(RACINE, COPIES)} (documents de clients ; effacées une fois les fichiers rangés)`)
  if (b.arrete) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
