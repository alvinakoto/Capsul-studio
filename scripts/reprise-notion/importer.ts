// Import de Notion dans Studio (spécification v2, section 10), depuis une lecture enregistrée dans
// reprise.notion_brut, le rapprochement et ses décisions :
//   - reprise à blanc n°1 : clients, personnes (contacts) et villes recherchées ;
//   - reprise à blanc n°2 : opérations, intervenants, et un événement « Repris de Notion » par opération et par
//     interaction client dans le fil.
// Rien d'autre : ni fichier (fichiers.ts, après l'import), ni tâche, notification ou mail (mode reprise, contrôlé).
//
//   npx tsx scripts/reprise-notion/importer.ts --cible recette                    simulation, dernière lecture
//   npx tsx scripts/reprise-notion/importer.ts <dossier de lecture> --cible recette
//   npx tsx scripts/reprise-notion/importer.ts ... --appliquer                    écrit pour de vrai
//   options : --decisions <decisions.csv>  (défaut : celui du dossier de la lecture, sinon de la lecture la plus récente
//                                          qui en a un, copié alors dans ce dossier)
//             --sans-decisions             (toute première lecture seulement : sans aucune décision, l'import s'arrête)
//             --membres <membres.json>     (défaut : scripts/reprise-notion/donnees/membres.json)
//             --charge-a-completer operation_recente | aucun   (défaut : operation_recente)
//             --clients-seuls              (sans les opérations : reprise à blanc n°1)
//             --lectures-precedentes <dossier>[,<dossier>]   (lectures des imports d'avant la fusion à trois)
//
// Une seule transaction : un contrôle qui échoue annule tout. Sans --appliquer, tout est écrit puis annulé, et le
// rapport dit ce qui aurait été fait. Rejouable : chaque page pointe vers sa ligne dans reprise.correspondances.
//
// La recette fait foi (décision d'Alvin du 22 décembre 2026, après l'entretien avec Lucas) : fusion.ts compare,
// colonne par colonne, la valeur importée la dernière fois (reprise.correspondances.valeurs), celle de Studio et celle
// de Notion. Une colonne que Studio n'a pas touchée suit Notion ; une colonne corrigée dans Studio garde la correction
// (à vérifier si Notion l'a changée aussi). Ce que Studio a retiré (personne, ville recherchée, intervenant) reste
// retiré ; un client fusionné dans Studio le reste ; un client ou une opération créés dans Studio ne sont jamais
// modifiés : une page de Notion au même mail ou au même nom (même client et même adresse pour une opération) s'y
// relie au lieu de créer un doublon. Une page qui n'est plus dans Notion (corbeille, page écartée) retire sa ligne si
// personne n'y a touché dans Studio, et la garde sinon.
//
// Rapports dans le dossier de la lecture (ignoré par git : noms de clients) : import.md et import.json, et
// corrections.md, les colonnes où Studio garde une autre valeur que Notion, avec leur dernier auteur connu.
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import postgres from 'postgres'
import { BASES, type CodeBase } from './bases'
import { canonique, chargerEnv, connexionSuspecte, derniereLecture, DONNEES, ecrireJson, erreurDeBase, INSTANTANE, lireJson, lireJsonl, OUVERTE_AU_PLUS, RACINE, sha256, trouverDecisions, variable } from './commun'
import { AVANCEMENT, cleAdresse, clePersonne, egal, fusionner, LIEU, NOM_PERSONNE, type Fusion, type Issue, type Valeurs } from './fusion'
import { planifierClients, type AnomaliePrevue, type ClientPrevu, type LigneClient, type LigneContact, type OptionsPlan, type PlanClients } from './import-clients'
import { COLONNES_SOMMEES, planifierOperations, type LigneOperation, type OperationPrevue, type PlanOperations } from './import-operations'
import { lireMembres, resoudreMembres, type Membres, type PersonneNotion } from './membres'
import type { PageLue } from './pages'
import { BASES_RAPPROCHEES, lireDecisions, rapprocher, type Decision, type Rapprochement } from './rapprochement'
import { cleDeNom, type CompteStudio, type VilleCatalogue } from './regles'

/** Projets Supabase : la base visée doit correspondre à --cible. */
export const PROJETS: Record<string, string> = { recette: 'buxmelcpkbtecpautiwp', production: 'atgedsxwrbatrntupuwe' }

/** Étiquette des anomalies écrites par cet import (reprise.anomalies.donnees.etape), remplacées à chaque passage. */
export const ETAPE = 'import'
/** Étiquettes des passages précédents, remplacées elles aussi. */
const ETAPES_REMPLACEES = [ETAPE, 'import_clients']

/**
 * Par table : lignes créées, modifiées (au moins une colonne reprise de Notion), inchangées, reliées à une ligne
 * créée dans Studio (créées, modifiées, inchangées et reliées ne se recouvrent pas) ; et, à part, celles qui gardent
 * au moins une correction de Studio, dont celles changées des deux côtés (conflits, à vérifier).
 */
export interface Compteurs { crees: number; modifies: number; inchanges: number; relies: number; corriges: number; conflits: number }
const compteurs = (): Compteurs => ({ crees: 0, modifies: 0, inchanges: 0, relies: 0, corriges: 0, conflits: 0 })

export interface ControleImport { nom: string; attendu: number; trouve: number; ok: boolean }

/** Une colonne où Studio garde une autre valeur que Notion (rapport des corrections faites dans Studio). */
export interface Correction {
  table: 'clients' | 'contacts' | 'operations'
  id: string
  /** Client, personne (et son client) ou opération (adresse et client) : pour corrections.md seulement. */
  libelle: string
  champ: string
  issue: Exclude<Issue, 'egal' | 'notion'>
  studio: unknown
  notion: unknown
  base: unknown
  /** Ligne créée dans Studio, reliée à une page de Notion : jamais modifiée par l'import. */
  creeDansStudio: boolean
  /** Dernier auteur connu de la valeur de Studio : le fil, sinon la dernière modification de la ligne. */
  auteur: string | null
}

export interface BilanImport {
  /** Écrit pour de vrai (false : simulation, ou import arrêté). */
  applique: boolean
  /** Arrêté avant d'écrire, ou annulé par un contrôle : voir les anomalies bloquantes et les contrôles. */
  arrete: boolean
  clients: Compteurs
  contacts: Compteurs
  villes: { ajoutees: number; retirees: number }
  correspondances: number
  controles: ControleImport[]
  anomalies: AnomaliePrevue[]
  plan: PlanClients | null
  /** Client Studio de chaque dossier (créé, modifié, inchangé ou relié). */
  clientsDesDossiers: Record<string, string>
  operations: Compteurs
  intervenants: { ajoutes: number; retires: number }
  evenements: { crees: number; modifies: number; retires: number }
  planOperations: PlanOperations | null
  /** Lignes reprises dont la page n'est plus dans Notion : retirées si personne n'y a touché dans Studio, gardées sinon. */
  horsNotion: { clientsRetires: number; clientsGardes: number; operationsRetirees: number; operationsGardees: number }
  /** Colonnes où Studio garde une autre valeur que Notion. */
  corrections: Correction[]
  /** Correspondances écrites avant la fusion à trois : valeurs de départ prises dans Studio (ligne inchangée depuis), dans une lecture précédente, ou introuvables (Studio gardé). */
  depart: { studio: number; lecture: number; introuvables: number }
  /** Noms des comptes, des villes et des clients, pour corrections.md. */
  libelles: { comptes: Record<string, string>; villes: Record<string, string>; clients: Record<string, string> }
}

// ─── Valeurs et empreintes : une seule normalisation, pour Notion comme pour ce que la base garde ─────────────

type ColonnesClient = Omit<LigneClient, 'created_at'>
const deux = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v).toFixed(2))

/** Empreinte de valeurs : sha256 de leur forme canonique (reprise.correspondances.empreinte). */
export const empreinteDe = (v: Valeurs) => sha256(canonique(v))

/** Colonnes importées d'un client, villes recherchées comprises (une seule colonne). */
export function valeursClient(c: ColonnesClient, villes: string[]): Valeurs {
  return {
    type_client: c.type_client, nom: c.nom, statut: c.statut, charge_id: c.charge_id ?? null,
    date_signature_contrat: c.date_signature_contrat ?? null, budget: deux(c.budget),
    exploitations_recherchees: [...(c.exploitations_recherchees ?? [])].sort(), ville_indifferente: c.ville_indifferente,
    villes_hors_catalogue: [...(c.villes_hors_catalogue ?? [])].sort(), notes: c.notes ?? null, origine: c.origine,
    a_completer: c.a_completer, notion_id: c.notion_id ?? null, import_notion: c.import_notion ?? null,
    villes: [...villes].sort(),
  }
}
export const empreinteClient = (c: ColonnesClient, villes: string[]) => empreinteDe(valeursClient(c, villes))

export function valeursContact(k: LigneContact): Valeurs {
  return { prenom: k.prenom ?? null, nom: k.nom ?? null, email: k.email ?? null, telephone: k.telephone ?? null, est_principal: k.est_principal }
}
export const empreinteContact = (k: LigneContact) => empreinteDe(valeursContact(k))

type Montant = number | string | null
type ColonnesOperation = Omit<LigneOperation, 'created_at' | 'prix_affiche' | 'prix_achat' | 'budget_travaux' | 'budget_decoration' | 'honoraires_achat_factures'> & {
  prix_affiche: Montant; prix_achat: Montant; budget_travaux: Montant; budget_decoration: Montant; honoraires_achat_factures: Montant
}

/** Colonnes importées d'une opération, son client et ses intervenants (« user:role », référent exclu, une seule colonne). */
export function valeursOperation(o: ColonnesOperation, clientId: string, intervenants: string[]): Valeurs {
  return {
    client_id: clientId, adresse: o.adresse, ville_id: o.ville_id ?? null, ville_autre: o.ville_autre ?? null, type_bien: o.type_bien ?? null,
    nature: o.nature, projet_supp: o.projet_supp, etape: o.etape, statut: o.statut, motif_abandon: o.motif_abandon ?? null,
    charge_id: o.charge_id ?? null, charge_historique: o.charge_historique ?? null, intervenants_historiques: [...(o.intervenants_historiques ?? [])],
    date_offre_validee: o.date_offre_validee ?? null, date_compromis: o.date_compromis ?? null, date_limite_pret: o.date_limite_pret ?? null,
    date_acte_prevue: o.date_acte_prevue ?? null, date_acte: o.date_acte ?? null,
    prix_affiche: deux(o.prix_affiche), prix_achat: deux(o.prix_achat), budget_travaux: deux(o.budget_travaux),
    budget_decoration: deux(o.budget_decoration), honoraires_achat_factures: deux(o.honoraires_achat_factures),
    notion_id: o.notion_id, import_notion: o.import_notion ?? null, intervenants: [...intervenants].sort(),
  }
}
export const empreinteOperation = (o: ColonnesOperation, clientId: string, intervenants: string[]) => empreinteDe(valeursOperation(o, clientId, intervenants))
const intervenantsDuPlan = (o: OperationPrevue) => o.intervenants.map((i) => `${i.user_id}:${i.role}`)

/** Colonnes techniques, figées dans Studio : jamais dans le rapport des corrections. */
const TECHNIQUES = new Set(['notion_id', 'import_notion', 'charge_historique', 'intervenants_historiques'])

interface OperationEnBase extends ColonnesOperation { id: string; client_id: string; intervenants: string[]; cree_par: string | null }

const colonnesOperation = (tx: postgres.TransactionSql, ids: string[]) => tx<OperationEnBase[]>`
  select o.id::text, o.client_id::text, o.adresse, o.ville_id::text, o.ville_autre, o.type_bien, o.nature, o.projet_supp, o.etape,
         o.statut, o.motif_abandon, o.charge_id::text, o.charge_historique, o.intervenants_historiques,
         o.date_offre_validee::text, o.date_compromis::text, o.date_limite_pret::text, o.date_acte_prevue::text, o.date_acte::text,
         o.prix_affiche::text as prix_affiche, o.prix_achat::text as prix_achat, o.budget_travaux::text as budget_travaux,
         o.budget_decoration::text as budget_decoration, o.honoraires_achat_factures::text as honoraires_achat_factures,
         o.notion_id, o.import_notion, o.created_by::text as cree_par,
         coalesce((select pg_catalog.array_agg(m.user_id::text || ':' || m.role order by m.user_id::text)
                     from public.operation_membres m where m.operation_id = o.id and m.role <> 'charge'), '{}') as intervenants
    from public.operations o where o.id = any(${ids}::uuid[])`

/** Jour de Paris (AAAA-MM-JJ). */
export const jourDeParis = (date = new Date()) =>
  new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

interface ClientEnBase extends ColonnesClient { id: string; villes: string[]; cree_par: string | null }
interface ContactEnBase extends LigneContact { id: string; client_id: string }

const colonnesClient = (tx: postgres.TransactionSql, ids: string[]) => tx<ClientEnBase[]>`
  select c.id::text, c.type_client, c.nom, c.statut, c.charge_id::text, c.date_signature_contrat::text,
         c.budget::text as budget, c.exploitations_recherchees, c.ville_indifferente, c.villes_hors_catalogue, c.notes,
         c.origine, c.a_completer, c.notion_id, c.import_notion, c.created_by::text as cree_par,
         coalesce((select pg_catalog.array_agg(cv.ville_id::text order by cv.ville_id::text)
                     from public.client_villes cv where cv.client_id = c.id), '{}') as villes
    from public.clients c where c.id = any(${ids}::uuid[])`

const colonnesContact = (tx: postgres.TransactionSql, ids: string[]) => tx<ContactEnBase[]>`
  select id::text, client_id::text, prenom, nom, email, telephone, est_principal
    from public.contacts where id = any(${ids}::uuid[])`

interface Correspondance { base: string; page_id: string; rang: number; table_cible: string; cible_id: string; empreinte: string; valeurs: Valeurs | null; importe_le: Date }
interface CorrespondanceAEcrire { base: string; page_id: string; rang: number; table_cible: string; cible_id: string; valeurs: Valeurs }

const cle = (base: string, page: string) => `${base}:${page}`
const clePersonneImportee = (base: string, page: string, rang: number) => `${base}:${page}:${rang}`

class Annulation extends Error {}

/** La fusion à trois garde les valeurs importées dans reprise.correspondances.valeurs (migration v2_reprise_valeurs). */
async function exigerValeurs(tx: postgres.TransactionSql) {
  const [{ ok }] = await tx<{ ok: boolean }[]>`
    select exists (select 1 from pg_catalog.pg_attribute where attrelid = 'reprise.correspondances'::pg_catalog.regclass
                    and attname = 'valeurs' and not attisdropped) as ok`
  if (!ok) throw new Error('reprise.correspondances.valeurs absente : appliquer d\'abord la migration v2_reprise_valeurs sur cette base. Rien n\'est écrit.')
}

// ─── Valeurs de départ : correspondances écrites avant la fusion à trois ───────────────────────────────────────

/** Lecture d'un import précédent : ses pages et les décisions avec lesquelles il a été fait. */
export interface LecturePrecedente { nom: string; pages: PageLue[]; decisions: Decision[] }

interface ValeursDesLectures { clients: Map<string, Valeurs[]>; contacts: Map<string, Valeurs[]>; operations: Map<string, Valeurs[]> }

/**
 * Valeurs que chaque lecture précédente aurait importées (même code de planification, mêmes comptes et catalogue),
 * pour retrouver celles d'une correspondance écrite avant la fusion à trois : celles dont l'empreinte est la sienne.
 * Une opération dépend du jour de l'import (acte passé réel ou à venir prévu) : un plan par jour d'import connu.
 */
function valeursDesLectures(lectures: LecturePrecedente[], ctx: {
  personnes: Map<string, PersonneNotion>; catalogue: VilleCatalogue[]; options: OptionsPlan
  clientDeLaPage: Map<string, Correspondance>; jours: string[]
}): ValeursDesLectures {
  const v: ValeursDesLectures = { clients: new Map(), contacts: new Map(), operations: new Map() }
  const ajouter = (m: Map<string, Valeurs[]>, k: string, x: Valeurs) => (m.get(k) ?? m.set(k, []).get(k)!).push(x)
  for (const l of lectures) {
    const r = rapprocher(l.pages, l.decisions)
    const plan = planifierClients(r, l.pages, ctx.personnes, ctx.catalogue, ctx.options)
    for (const c of plan.clients) {
      const vc = valeursClient(c.client, c.villes)
      for (const p of c.pages) ajouter(v.clients, cle(p.base, p.page_id), vc)
      c.contacts.forEach((k, rang) => ajouter(v.contacts, clePersonneImportee(c.principale.base, c.principale.page_id, rang), valeursContact(k)))
    }
    const exploitations = new Map(plan.clients.map((c) => [c.dossier, c.client.exploitations_recherchees]))
    const clientDuDossier = new Map(plan.clients.map((c) => [c.dossier, c.pages.map((p) => ctx.clientDeLaPage.get(cle(p.base, p.page_id))?.cible_id).find((x) => x)]))
    for (const jour of ctx.jours) {
      const ops = planifierOperations(r, l.pages, ctx.personnes, ctx.catalogue, l.decisions, { jour, exploitationsDuDossier: exploitations })
      for (const o of ops.operations) {
        const clientId = clientDuDossier.get(o.dossier)
        if (clientId) ajouter(v.operations, o.page_id, valeursOperation(o.operation, clientId, intervenantsDuPlan(o)))
      }
    }
  }
  return v
}

/**
 * Import des clients dans la base `url`, en une transaction. `cible` choisit la colonne de membres.json (recette,
 * production, banc pour les tests). Sans `appliquer`, tout est annulé à la fin.
 */
export async function importerClients(url: string, entree: {
  pages: PageLue[]
  rapprochement: Rapprochement
  membres: Membres
  cible: string
  options: OptionsPlan
  appliquer: boolean
  /** Décisions de decisions.csv (« valeur » : prix obtenu d'une opération). */
  decisions?: Decision[]
  /** Reprise à blanc n°2 : opérations, intervenants et fil en plus des clients. */
  avecOperations?: boolean
  /** Jour de l'import (AAAA-MM-JJ) : acte passé réel, acte à venir prévu. Défaut : aujourd'hui à Paris. */
  jour?: string
  /** Lectures des imports faits avant la fusion à trois (valeurs de départ, voir valeursDesLectures). */
  lecturesPrecedentes?: LecturePrecedente[]
}): Promise<BilanImport> {
  const { pages, rapprochement: r, membres, cible, options, appliquer } = entree
  const bilan: BilanImport = {
    applique: false, arrete: false,
    clients: compteurs(), contacts: compteurs(), operations: compteurs(),
    villes: { ajoutees: 0, retirees: 0 }, correspondances: 0, controles: [], anomalies: [], plan: null, clientsDesDossiers: {},
    intervenants: { ajoutes: 0, retires: 0 }, evenements: { crees: 0, modifies: 0, retires: 0 }, planOperations: null,
    horsNotion: { clientsRetires: 0, clientsGardes: 0, operationsRetirees: 0, operationsGardees: 0 },
    corrections: [], depart: { studio: 0, lecture: 0, introuvables: 0 }, libelles: { comptes: {}, villes: {}, clients: {} },
  }
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-import' } })
  const bloquer = () => bilan.anomalies.some((a) => a.gravite === 'bloquante')
  const signaler = (a: AnomaliePrevue) => { bilan.anomalies.push(a) }
  const page = (p: { base: CodeBase; page_id: string } | null | undefined) => ({ base: p?.base ?? null, page_id: p?.page_id ?? null })
  try {
    await sql.begin(INSTANTANE, async (tx) => {
      await tx`set local capsul.reprise = 'on'`   // coupe événements, tâches, notifications et mails
      await tx`set local lock_timeout = '5s'`
      await tx.unsafe(`set local idle_in_transaction_session_timeout = '${OUVERTE_AU_PLUS}'`)
      await tx`set local statement_timeout = '120s'`
      await exigerValeurs(tx)

      // 1. Comptes et catalogue de la base visée, puis le plan
      const comptes = await tx<CompteStudio[]>`select id::text, email, actif, coalesce(fonctions, '{}') as fonctions, full_name as nom from public.users`
      const catalogue = await tx<VilleCatalogue[]>`select id::text, slug, nom from public.villes`
      bilan.libelles = {
        comptes: Object.fromEntries(comptes.map((c) => [c.id, c.nom ?? c.email])),
        villes: Object.fromEntries(catalogue.map((v) => [v.id, v.nom])),
        clients: Object.fromEntries((await tx<{ id: string; nom: string }[]>`select id::text, nom from public.clients`).map((c) => [c.id, c.nom])),
      }
      const { personnes, problemes } = resoudreMembres(membres, cible, comptes)
      for (const p of problemes) signaler({ base: null, page_id: null, gravite: 'bloquante', code: p.code, message: p.message, donnees: { personne: p.notionId } })
      const plan = planifierClients(r, pages, personnes, catalogue, options)
      bilan.plan = plan
      bilan.anomalies.push(...plan.anomalies)
      const jour = entree.jour ?? jourDeParis()
      const planOps = entree.avecOperations
        ? planifierOperations(r, pages, personnes, catalogue, entree.decisions ?? [], {
          jour,
          exploitationsDuDossier: new Map(plan.clients.map((c) => [c.dossier, c.client.exploitations_recherchees])),
        })
        : null
      bilan.planOperations = planOps
      if (planOps) bilan.anomalies.push(...planOps.anomalies)
      for (const c of r.controles) {
        if (c.ecart !== 0) signaler({ base: null, page_id: null, gravite: 'bloquante', code: 'rapprochement_incomplet', message: `${c.base} : ${c.pages} pages, ${c.rattachees} rattachées, ${c.ecartees} écartées` })
      }

      // 2. La lecture doit être celle que la base garde (reprise.notion_brut), page par page
      const lecture = new Map(pages.map((p) => [cle(p.base, p.page_id), p.empreinte]))
      const enBase = new Map((await tx<{ base: string; page_id: string; empreinte: string }[]>`
        select base, page_id::text, empreinte from reprise.notion_brut`).map((l) => [cle(l.base, l.page_id), l.empreinte]))
      for (const c of plan.clients) {
        for (const p of c.pages) {
          const k = cle(p.base, p.page_id)
          if (!enBase.has(k)) signaler({ ...page(p), gravite: 'bloquante', code: 'page_non_enregistree', message: 'Page absente de reprise.notion_brut : enregistrer la lecture (lire.ts) avant l\'import' })
          else if (enBase.get(k) !== lecture.get(k)) signaler({ ...page(p), gravite: 'bloquante', code: 'lecture_differente', message: 'La base garde une autre version de cette page : importer depuis la lecture enregistrée' })
        }
      }
      for (const i of planOps?.interactions ?? []) {
        const k = cle('interactions', i.page_id)
        if (enBase.get(k) !== lecture.get(k)) signaler({ base: 'interactions', page_id: i.page_id, gravite: 'bloquante', code: enBase.has(k) ? 'lecture_differente' : 'page_non_enregistree', message: 'Interaction absente de reprise.notion_brut ou dans une autre version : importer depuis la lecture enregistrée' })
      }
      if (bloquer()) throw new Annulation()

      // 3. Correspondances existantes : chaque dossier vers son client. Plusieurs dossiers vers un même client : client
      //    fusionné dans Studio. Un dossier vers plusieurs clients : à trancher (fusion dans Studio ou décision).
      const corresp = await tx<Correspondance[]>`
        select base, page_id::text, rang, table_cible, cible_id, empreinte, valeurs, importe_le from reprise.correspondances
         where table_cible in ('clients', 'contacts', 'operations', 'activites')`
      const avant = new Map(corresp.map((c) => [`${c.base}:${c.page_id}:${c.rang}:${c.table_cible}`, c]))
      const clientDeLaPage = new Map(corresp.filter((c) => c.table_cible === 'clients').map((c) => [cle(c.base, c.page_id), c]))
      const pagesDuPlan = new Set(plan.clients.flatMap((c) => c.pages.map((p) => cle(p.base, p.page_id))))
      const existantDuDossier = new Map<string, string>()
      for (const c of plan.clients) {
        const ids = [...new Set(c.pages.map((p) => clientDeLaPage.get(cle(p.base, p.page_id))?.cible_id).filter((x): x is string => !!x))]
        if (ids.length > 1) signaler({ ...page(c.principale), gravite: 'bloquante', code: 'dossier_sur_plusieurs_clients', message: `Les pages de « ${c.client.nom} » désignent ${ids.length} clients de Studio : les fusionner dans Studio, ou garder deux dossiers par une décision « distincts » (decisions.csv)`, donnees: { clients: ids } })
        else if (ids.length === 1) existantDuDossier.set(c.dossier, ids[0])
      }
      if (bloquer()) throw new Annulation()

      // Dossier nouveau dans Notion : client déjà créé dans Studio, au même mail (sinon au même nom, sans mail contraire) ?
      const reliesAuStudio = new Set<string>()
      const sansClient = plan.clients.filter((c) => !existantDuDossier.has(c.dossier))
      if (sansClient.length) {
        const candidats = await tx<{ id: string; nom: string; emails: string[] }[]>`
          select c.id::text, c.nom,
                 coalesce((select pg_catalog.array_agg(k.email) from public.contacts k where k.client_id = c.id and k.email is not null), '{}') as emails
            from public.clients c
           where not exists (select 1 from reprise.correspondances r where r.table_cible = 'clients' and r.cible_id = c.id::text)`
        for (const c of sansClient) {
          const mails = new Set(c.contacts.map((k) => k.email).filter((m): m is string => !!m))
          const parMail = candidats.filter((k) => k.emails.some((m) => mails.has(m)))
          const nomCle = cleDeNom(c.client.nom).cle
          const parNom = parMail.length || !nomCle ? [] : candidats.filter((k) => cleDeNom(k.nom).cle === nomCle && !(k.emails.length && mails.size))
          const trouves = parMail.length ? parMail : parNom
          const par = parMail.length ? 'mail' : 'nom'
          if (trouves.length === 1) {
            existantDuDossier.set(c.dossier, trouves[0].id)
            reliesAuStudio.add(c.dossier)
            signaler({ ...page(c.principale), gravite: 'a_verifier', code: 'client_relie_studio', message: `Client de Notion déjà créé dans Studio (même ${par}) : relié, sans rien y changer (${c.client.nom})`, donnees: { client: trouves[0].id } })
          } else if (trouves.length > 1) {
            signaler({ ...page(c.principale), gravite: 'a_verifier', code: 'client_studio_ambigu', message: `${trouves.length} clients de Studio ont le même ${par} que ce client de Notion : créé à part, à fusionner si c'est le même (${c.client.nom})`, donnees: { clients: trouves.map((k) => k.id) } })
          }
        }
      }

      const dossiersDuClient = new Map<string, ClientPrevu[]>()
      for (const c of plan.clients) {
        const id = existantDuDossier.get(c.dossier)
        if (id) dossiersDuClient.set(id, [...(dossiersDuClient.get(id) ?? []), c])
      }
      const pagesHorsPlan = [...clientDeLaPage.values()].filter((c) => !pagesDuPlan.has(cle(c.base, c.page_id)))
      const idsLus = [...new Set([...dossiersDuClient.keys(), ...pagesHorsPlan.map((c) => c.cible_id)])]
      const lignesClients = new Map((await colonnesClient(tx, idsLus)).map((l) => [l.id, l]))
      for (const id of idsLus) {
        if (!lignesClients.has(id)) signaler({ base: null, page_id: null, gravite: 'bloquante', code: 'client_disparu', message: `Client importé introuvable dans la base : ${id}`, donnees: { client: id } })
      }
      if (bloquer()) throw new Annulation()

      // Valeurs de départ d'une correspondance écrite avant la fusion à trois
      const joursAnciens = planOps
        ? [...new Set(corresp.filter((c) => c.table_cible === 'operations' && !c.valeurs).map((c) => jourDeParis(new Date(c.importe_le))))]
        : []
      const anciennes = valeursDesLectures(entree.lecturesPrecedentes ?? [], { personnes, catalogue, options, clientDeLaPage, jours: joursAnciens })
      const valeursDeDepart = (co: Correspondance, studio: Valeurs, candidates: Valeurs[] | undefined): Valeurs | null => {
        if (co.valeurs) return co.valeurs
        if (empreinteDe(studio) === co.empreinte) { bilan.depart.studio++; return studio }
        const trouvee = candidates?.find((x) => empreinteDe(x) === co.empreinte)
        if (trouvee) { bilan.depart.lecture++; return trouvee }
        bilan.depart.introuvables++
        return null
      }
      const noter = (table: Correction['table'], id: string, libelle: string, f: Fusion, compteur: Compteurs, ou: { base: CodeBase; page_id: string } | null, creeDansStudio = false) => {
        // Colonnes où Studio garde une autre valeur que Notion (une colonne d'un groupe gardé, égale des deux côtés, n'en est pas)
        const differentes = f.champs.filter((ch) => ch.issue !== 'egal' && ch.issue !== 'notion' && !TECHNIQUES.has(ch.champ) && !egal(ch.studio, ch.notion))
        for (const ch of differentes) {
          bilan.corrections.push({ table, id, libelle, champ: ch.champ, issue: ch.issue as Correction['issue'], studio: ch.studio, notion: ch.notion, base: ch.base, creeDansStudio, auteur: null })
        }
        if (differentes.length) compteur.corriges++
        if (f.conflit) {
          compteur.conflits++
          const champs = [...new Set(f.champs.filter((ch) => ch.issue === 'les_deux').map((ch) => ch.champ))]
          signaler({ ...page(ou), gravite: 'a_verifier', code: 'conflit', message: `Modifié dans Studio et dans Notion depuis le dernier import, Studio gardé (${champs.join(', ')}) : ${libelle}`, donnees: { [table]: id, champs } })
        }
      }

      // 4. Clients : créés, reliés, ou fusionnés colonne par colonne (dossier de la page principale pour un client fusionné)
      const idDuDossier = new Map<string, string>()
      const nouveaux: ClientPrevu[] = []
      for (const c of plan.clients) {
        const id = existantDuDossier.get(c.dossier)
        if (id) idDuDossier.set(c.dossier, id)
        else { idDuDossier.set(c.dossier, randomUUID()); nouveaux.push(c) }
      }
      bilan.clients.crees = nouveaux.length
      for (const [d, id] of idDuDossier) bilan.clientsDesDossiers[d] = id
      const nomDuDossier = new Map(plan.clients.map((c) => [c.dossier, c.client.nom]))

      const attendus = { clients: new Map<string, Valeurs>(), contacts: new Map<string, Valeurs>(), operations: new Map<string, Valeurs>() }
      const corrClients: CorrespondanceAEcrire[] = []
      for (const c of nouveaux) {
        const v = valeursClient(c.client, c.villes)
        attendus.clients.set(idDuDossier.get(c.dossier)!, v)
        for (const p of c.pages) corrClients.push({ base: p.base, page_id: p.page_id, rang: 0, table_cible: 'clients', cible_id: idDuDossier.get(c.dossier)!, valeurs: v })
      }
      const correspondanceDuDossier = (d: ClientPrevu, id: string) => {
        const liste = d.pages.map((p) => clientDeLaPage.get(cle(p.base, p.page_id))).filter((x): x is Correspondance => !!x && x.cible_id === id)
        return liste.find((x) => x.base === d.principale.base && x.page_id === d.principale.page_id) ?? liste.find((x) => x.valeurs) ?? liste[0] ?? null
      }
      const majClients: { id: string; client: LigneClient; colonnes: string[]; villes: string[] | null }[] = []
      const clientsStudio = new Set<string>()
      for (const [id, dossiers] of dossiersDuClient) {
        const ligne = lignesClients.get(id)!
        const studio = valeursClient(ligne, ligne.villes)
        for (const d of dossiers) {
          const v = valeursClient(d.client, d.villes)
          for (const p of d.pages) corrClients.push({ base: p.base, page_id: p.page_id, rang: 0, table_cible: 'clients', cible_id: id, valeurs: v })
        }
        const relie = dossiers.some((d) => reliesAuStudio.has(d.dossier))
        if (ligne.cree_par) {
          clientsStudio.add(id)
          attendus.clients.set(id, studio)
          const d = dossiers[0]
          noter('clients', id, ligne.nom, fusionner(studio, null, valeursClient(d.client, d.villes)), bilan.clients, d.principale, true)
          if (relie) bilan.clients.relies++
          else bilan.clients.inchanges++
          continue
        }
        const dossierPrincipal = dossiers.length === 1 ? dossiers[0] : dossiers.find((d) => d.principale.page_id === ligne.notion_id) ?? null
        if (dossiers.length > 1) {
          signaler({ ...page(dossierPrincipal?.principale), gravite: dossierPrincipal ? 'info' : 'a_verifier', code: 'client_fusionne', message: dossierPrincipal
            ? `Client fusionné dans Studio (${dossiers.length} dossiers de Notion) : seules les colonnes du dossier de sa page principale suivent Notion (${ligne.nom})`
            : `Client fusionné dans Studio (${dossiers.length} dossiers de Notion), sans sa page principale : laissé tel quel (${ligne.nom})`, donnees: { client: id } })
        }
        if (!dossierPrincipal) { attendus.clients.set(id, studio); bilan.clients.inchanges++; continue }
        const notion = valeursClient(dossierPrincipal.client, dossierPrincipal.villes)
        const co = correspondanceDuDossier(dossierPrincipal, id)
        const base = co ? valeursDeDepart(co, studio, anciennes.clients.get(cle(co.base, co.page_id))) : null
        if (co && co.page_id !== dossierPrincipal.principale.page_id) {
          signaler({ ...page(dossierPrincipal.principale), gravite: 'a_verifier', code: 'page_principale_changee', message: `La page principale de « ${dossierPrincipal.client.nom} » a changé depuis l'import : ses personnes sont reconnues par leur mail ou leur nom`, donnees: { client: id } })
        }
        const f = fusionner(studio, base, notion)
        attendus.clients.set(id, f.resultat)
        noter('clients', id, ligne.nom, f, bilan.clients, dossierPrincipal.principale)
        if (f.aEcrire.length) {
          majClients.push({ id, client: dossierPrincipal.client, colonnes: f.aEcrire.filter((k) => k !== 'villes'), villes: f.aEcrire.includes('villes') ? dossierPrincipal.villes : null })
          bilan.clients.modifies++
        } else if (relie) bilan.clients.relies++
        else bilan.clients.inchanges++
      }
      if (bloquer()) throw new Annulation()

      const compterEffets = async () => (await tx<{ activites: number; taches: number; notifications: number; emails: number }[]>`
        select (select count(*) from public.activites where evenement is distinct from 'import_notion')::int as activites,
               (select count(*) from public.taches)::int as taches,
               (select count(*) from public.notifications)::int as notifications, (select count(*) from public.emails)::int as emails`)[0]
      const effetsAvant = await compterEffets()

      // Auteurs des corrections de clients, lus avant toute écriture (une mise à jour de l'import efface updated_by)
      await attribuerAuteurs(tx, bilan, 'clients')

      if (nouveaux.length) {
        const lignes = nouveaux.map((c) => ({ id: idDuDossier.get(c.dossier), ...c.client }))
        await tx`
          insert into public.clients (id, type_client, nom, statut, charge_id, date_signature_contrat, budget,
            exploitations_recherchees, ville_indifferente, villes_hors_catalogue, notes, origine, a_completer, notion_id,
            import_notion, created_at)
          select x.id, x.type_client, x.nom, x.statut, x.charge_id, x.date_signature_contrat, x.budget,
                 x.exploitations_recherchees, x.ville_indifferente, x.villes_hors_catalogue, x.notes, x.origine,
                 x.a_completer, x.notion_id, x.import_notion, x.created_at
            from pg_catalog.jsonb_to_recordset(${tx.json(lignes as unknown as postgres.JSONValue)}::jsonb) as x(
              id uuid, type_client text, nom text, statut text, charge_id uuid, date_signature_contrat date, budget numeric,
              exploitations_recherchees text[], ville_indifferente boolean, villes_hors_catalogue text[], notes text,
              origine text, a_completer boolean, notion_id text, import_notion jsonb, created_at timestamptz)`
      }
      // Seulement les colonnes reprises de Notion : les autres gardent la valeur de Studio
      for (const m of majClients.filter((x) => x.colonnes.length)) {
        const l = m.client
        const e = (k: string) => m.colonnes.includes(k)
        await tx`
          update public.clients set
            type_client = case when ${e('type_client')} then ${l.type_client} else type_client end,
            nom = case when ${e('nom')} then ${l.nom} else nom end,
            statut = case when ${e('statut')} then ${l.statut} else statut end,
            charge_id = case when ${e('charge_id')} then ${l.charge_id}::uuid else charge_id end,
            date_signature_contrat = case when ${e('date_signature_contrat')} then ${l.date_signature_contrat}::date else date_signature_contrat end,
            budget = case when ${e('budget')} then ${l.budget}::numeric else budget end,
            exploitations_recherchees = case when ${e('exploitations_recherchees')} then ${l.exploitations_recherchees}::text[] else exploitations_recherchees end,
            ville_indifferente = case when ${e('ville_indifferente')} then ${l.ville_indifferente} else ville_indifferente end,
            villes_hors_catalogue = case when ${e('villes_hors_catalogue')} then ${l.villes_hors_catalogue}::text[] else villes_hors_catalogue end,
            notes = case when ${e('notes')} then ${l.notes} else notes end,
            origine = case when ${e('origine')} then ${l.origine} else origine end,
            a_completer = case when ${e('a_completer')} then ${l.a_completer} else a_completer end,
            notion_id = case when ${e('notion_id')} then ${l.notion_id} else notion_id end,
            import_notion = case when ${e('import_notion')} then ${tx.json(l.import_notion as postgres.JSONValue)}::jsonb else import_notion end
           where id = ${m.id}::uuid`
      }

      // Villes recherchées : celles de Notion, ni plus ni moins, quand la colonne suit Notion (et pour un client créé)
      const villesVoulues = [
        ...nouveaux.flatMap((c) => c.villes.map((v) => ({ client_id: idDuDossier.get(c.dossier)!, ville_id: v }))),
        ...majClients.filter((m) => m.villes).flatMap((m) => m.villes!.map((v) => ({ client_id: m.id, ville_id: v }))),
      ]
      const synchronises = majClients.filter((m) => m.villes).map((m) => m.id)
      if (synchronises.length) {
        const retirees = await tx`
          delete from public.client_villes cv where cv.client_id = any(${synchronises}::uuid[])
             and not exists (select 1 from pg_catalog.jsonb_to_recordset(${tx.json(villesVoulues as unknown as postgres.JSONValue)}::jsonb)
                               as x(client_id uuid, ville_id uuid) where x.client_id = cv.client_id and x.ville_id = cv.ville_id)`
        bilan.villes.retirees = retirees.count
      }
      if (villesVoulues.length) {
        const ajoutees = await tx`
          insert into public.client_villes (client_id, ville_id)
          select x.client_id, x.ville_id from pg_catalog.jsonb_to_recordset(${tx.json(villesVoulues as unknown as postgres.JSONValue)}::jsonb)
                 as x(client_id uuid, ville_id uuid)
          on conflict do nothing`
        bilan.villes.ajoutees = ajoutees.count
      }

      // 5. Personnes : une correspondance par personne (page principale, rang = place de la personne). Une personne sans
      //    correspondance (nouvelle dans Notion, page principale changée) est d'abord cherchée parmi celles du client,
      //    par son mail puis par son nom. Rien pour un client créé dans Studio.
      const contactDe = new Map(corresp.filter((c) => c.table_cible === 'contacts').map((c) => [clePersonneImportee(c.base, c.page_id, c.rang), c]))
      const clientsAvecPersonnes = [...dossiersDuClient.keys()].filter((id) => !clientsStudio.has(id))
      const lignesContacts = new Map((await tx<ContactEnBase[]>`
        select id::text, client_id::text, prenom, nom, email, telephone, est_principal from public.contacts
         where client_id = any(${clientsAvecPersonnes}::uuid[]) or id::text = any(${[...contactDe.values()].map((c) => c.cible_id)}::text[])`).map((l) => [l.id, l]))
      type PersonnePrevue = { d: ClientPrevu; clientId: string; k: LigneContact; rang: number; libelle: string }
      const avecCorresp: (PersonnePrevue & { co: Correspondance })[] = []
      const sansCorresp: PersonnePrevue[] = []
      const corrContacts: CorrespondanceAEcrire[] = []
      const contactsCrees: (LigneContact & { id: string; client_id: string; created_at: string })[] = []
      const nouveauxIds = new Set(nouveaux.map((c) => idDuDossier.get(c.dossier)!))
      const libellePersonne = (k: LigneContact, d: ClientPrevu) => `${[k.prenom, k.nom].filter(Boolean).join(' ')} (${d.client.nom})`
      for (const c of nouveaux) {
        c.contacts.forEach((k, rang) => {
          const id = randomUUID()
          contactsCrees.push({ ...k, id, client_id: idDuDossier.get(c.dossier)!, created_at: c.client.created_at })
          corrContacts.push({ base: c.principale.base, page_id: c.principale.page_id, rang, table_cible: 'contacts', cible_id: id, valeurs: valeursContact(k) })
        })
      }
      for (const [clientId, dossiers] of dossiersDuClient) {
        if (clientsStudio.has(clientId)) {
          const n = dossiers.reduce((t, d) => t + d.contacts.length, 0)
          if (n) signaler({ ...page(dossiers[0].principale), gravite: 'info', code: 'personnes_non_reprises', message: `Client créé dans Studio : ses personnes de Notion (${n}) ne sont pas reprises (${dossiers[0].client.nom})`, donnees: { client: clientId } })
          continue
        }
        for (const d of dossiers) {
          d.contacts.forEach((k, rang) => {
            const co = contactDe.get(clePersonneImportee(d.principale.base, d.principale.page_id, rang))
            const p = { d, clientId, k, rang, libelle: libellePersonne(k, d) }
            if (co) avecCorresp.push({ ...p, co })
            else sansCorresp.push(p)
          })
          // Personnes importées qui ne sont plus dans Notion : laissées dans Studio
          for (const [k, co] of contactDe) {
            if (k.startsWith(`${d.principale.base}:${d.principale.page_id}:`) && co.rang >= d.contacts.length) {
              signaler({ ...page(d.principale), gravite: 'a_verifier', code: 'personne_retiree', message: `Personne importée qui n'est plus dans Notion, laissée dans Studio (${d.client.nom})`, donnees: { contact: co.cible_id } })
            }
          }
        }
      }
      const pointees = new Map<string, number>()
      for (const p of avecCorresp) pointees.set(p.co.cible_id, (pointees.get(p.co.cible_id) ?? 0) + 1)
      const reclames = new Set<string>()
      const majContacts: { id: string; clientId: string; contact: LigneContact; colonnes: string[]; f: Fusion; studio: Valeurs }[] = []
      for (const p of avecCorresp) {
        const notion = valeursContact(p.k)
        corrContacts.push({ base: p.d.principale.base, page_id: p.d.principale.page_id, rang: p.rang, table_cible: 'contacts', cible_id: p.co.cible_id, valeurs: notion })
        const ligne = lignesContacts.get(p.co.cible_id)
        if (!ligne) {
          signaler({ ...page(p.d.principale), gravite: 'info', code: 'personne_retiree_studio', message: `Personne retirée dans Studio, pas recréée : ${p.libelle}` })
          continue
        }
        if (ligne.client_id !== p.clientId) {
          signaler({ ...page(p.d.principale), gravite: 'a_verifier', code: 'personne_autre_client', message: `Personne rattachée à un autre client dans Studio, laissée telle quelle : ${p.libelle}`, donnees: { contact: ligne.id } })
          continue
        }
        reclames.add(ligne.id)
        const studio = valeursContact(ligne)
        if ((pointees.get(ligne.id) ?? 0) > 1) {
          attendus.contacts.set(ligne.id, studio)
          signaler({ ...page(p.d.principale), gravite: 'info', code: 'personne_fusionnee', message: `Personne fusionnée dans Studio (plusieurs personnes de Notion) : laissée telle quelle (${p.libelle})`, donnees: { contact: ligne.id } })
          bilan.contacts.inchanges++
          continue
        }
        const base = valeursDeDepart(p.co, studio, anciennes.contacts.get(clePersonneImportee(p.d.principale.base, p.d.principale.page_id, p.rang)))
        const f = fusionner(studio, base, notion, [NOM_PERSONNE])
        attendus.contacts.set(ligne.id, f.resultat)
        noter('contacts', ligne.id, p.libelle, f, bilan.contacts, p.d.principale)
        if (f.aEcrire.length) { majContacts.push({ id: ligne.id, clientId: p.clientId, contact: p.k, colonnes: [...f.aEcrire], f, studio }); bilan.contacts.modifies++ }
        else bilan.contacts.inchanges++
      }
      for (const p of sansCorresp) {
        const notion = valeursContact(p.k)
        const cleNom = clePersonne(p.k.prenom, p.k.nom)
        const libres = [...lignesContacts.values()].filter((l) => l.client_id === p.clientId && !reclames.has(l.id))
        const parMail = p.k.email ? libres.filter((l) => l.email === p.k.email) : []
        const parNom = parMail.length || !cleNom ? [] : libres.filter((l) => clePersonne(l.prenom, l.nom) === cleNom && !(l.email && p.k.email))
        const trouves = parMail.length ? parMail : parNom
        if (trouves.length === 1) {
          const ligne = trouves[0]
          reclames.add(ligne.id)
          corrContacts.push({ base: p.d.principale.base, page_id: p.d.principale.page_id, rang: p.rang, table_cible: 'contacts', cible_id: ligne.id, valeurs: notion })
          const f = fusionner(valeursContact(ligne), null, notion, [NOM_PERSONNE])
          attendus.contacts.set(ligne.id, f.resultat)
          noter('contacts', ligne.id, p.libelle, f, bilan.contacts, p.d.principale)
          bilan.contacts.relies++
          signaler({ ...page(p.d.principale), gravite: 'info', code: 'personne_reliee', message: `Personne de Notion déjà dans Studio (même ${parMail.length ? 'mail' : 'nom'}) : reliée, sans rien y changer (${p.libelle})`, donnees: { contact: ligne.id } })
          continue
        }
        const id = randomUUID()
        contactsCrees.push({ ...p.k, id, client_id: p.clientId, created_at: p.d.client.created_at })
        corrContacts.push({ base: p.d.principale.base, page_id: p.d.principale.page_id, rang: p.rang, table_cible: 'contacts', cible_id: id, valeurs: notion })
      }

      // Une seule personne principale et un mail par personne pour chaque client touché : sinon Studio garde la sienne
      const clientsTouches = new Set([...majContacts.map((m) => m.clientId), ...contactsCrees.filter((k) => !nouveauxIds.has(k.client_id)).map((k) => k.client_id)])
      for (const clientId of clientsTouches) {
        const existants = [...lignesContacts.values()].filter((l) => l.client_id === clientId)
        const majs = majContacts.filter((m) => m.clientId === clientId)
        const crees = contactsCrees.filter((k) => k.client_id === clientId)
        const principales = () => [
          ...existants.map((l) => { const m = majs.find((x) => x.id === l.id); return m && m.colonnes.includes('est_principal') ? m.contact.est_principal : l.est_principal }),
          ...crees.map((k) => k.est_principal),
        ].filter(Boolean).length
        const nom = nomDuDossier.get([...idDuDossier].find(([, id]) => id === clientId)?.[0] ?? '') ?? clientId
        if (principales() !== 1) {
          for (const m of majs) m.colonnes = m.colonnes.filter((k) => k !== 'est_principal')
          const dejaUne = existants.some((l) => l.est_principal)
          let premiere = !dejaUne
          for (const k of crees) { if (k.est_principal && premiere) premiere = false; else k.est_principal = false }
          if (principales() !== 1) signaler({ base: null, page_id: null, gravite: 'a_verifier', code: 'sans_personne_principale', message: `Client sans personne principale dans Studio, laissé ainsi : ${nom}`, donnees: { client: clientId } })
          else if (majs.length || crees.length) signaler({ base: null, page_id: null, gravite: 'info', code: 'principale_de_studio', message: `Personne principale de Studio gardée : ${nom}`, donnees: { client: clientId } })
        }
        const mailFinal = (l: ContactEnBase) => { const m = majs.find((x) => x.id === l.id); return m && m.colonnes.includes('email') ? m.contact.email : l.email }
        for (const m of majs.filter((x) => x.colonnes.includes('email') && x.contact.email)) {
          if (existants.some((l) => l.id !== m.id && mailFinal(l) === m.contact.email) || crees.some((k) => k.email === m.contact.email)) {
            m.colonnes = m.colonnes.filter((k) => k !== 'email')
            signaler({ base: null, page_id: null, gravite: 'a_verifier', code: 'mail_deja_pris', message: `Mail de Notion déjà porté par une autre personne du client dans Studio, non repris : ${m.contact.email} (${nom})`, donnees: { contact: m.id } })
          }
        }
        for (const k of crees.filter((x) => x.email)) {
          if (existants.some((l) => mailFinal(l) === k.email)) {
            signaler({ base: null, page_id: null, gravite: 'a_verifier', code: 'mail_deja_pris', message: `Mail de Notion déjà porté par une autre personne du client dans Studio, non repris : ${k.email} (${nom})`, donnees: { client: clientId } })
            k.email = null
          }
        }
      }
      for (const m of majContacts) {
        // Colonne retirée ci-dessus : la valeur de Studio reste
        attendus.contacts.set(m.id, { ...m.f.resultat, ...Object.fromEntries(m.f.aEcrire.filter((k) => !m.colonnes.includes(k)).map((k) => [k, m.studio[k]])) })
      }
      for (const k of contactsCrees) attendus.contacts.set(k.id, valeursContact(k))
      bilan.contacts.crees = contactsCrees.length

      // Une seule personne principale à tout moment : celles qui cessent de l'être d'abord, les nouvelles en dernier
      const ordre = (m: { colonnes: string[]; contact: LigneContact }) => (m.colonnes.includes('est_principal') ? (m.contact.est_principal ? 2 : 0) : 1)
      for (const m of majContacts.filter((x) => x.colonnes.length).sort((a, b) => ordre(a) - ordre(b))) {
        const k = m.contact
        const e = (c: string) => m.colonnes.includes(c)
        await tx`
          update public.contacts set
            prenom = case when ${e('prenom')} then ${k.prenom} else prenom end,
            nom = case when ${e('nom')} then ${k.nom} else nom end,
            email = case when ${e('email')} then ${k.email} else email end,
            telephone = case when ${e('telephone')} then ${k.telephone} else telephone end,
            est_principal = case when ${e('est_principal')} then ${k.est_principal} else est_principal end
           where id = ${m.id}::uuid`
      }
      if (contactsCrees.length) {
        await tx`
          insert into public.contacts (id, client_id, prenom, nom, email, telephone, est_principal, created_at)
          select x.id, x.client_id, x.prenom, x.nom, x.email, x.telephone, x.est_principal, x.created_at
            from pg_catalog.jsonb_to_recordset(${tx.json(contactsCrees as unknown as postgres.JSONValue)}::jsonb) as x(
              id uuid, client_id uuid, prenom text, nom text, email text, telephone text, est_principal boolean, created_at timestamptz)`
      }

      // 6. Correspondances : valeurs de Notion (base du prochain import) et leur empreinte
      const ecrireCorrespondances = async (lignes: CorrespondanceAEcrire[]) => {
        const parCle = new Map(lignes.map((l) => [`${l.base}:${l.page_id}:${l.rang}:${l.table_cible}`, l]))
        const changees = [...parCle.entries()].filter(([k, l]) => {
          const a = avant.get(k)
          return !a || a.cible_id !== l.cible_id || !a.valeurs || !egal(a.valeurs, l.valeurs)
        }).map(([, l]) => ({ ...l, empreinte: empreinteDe(l.valeurs) }))
        if (changees.length) {
          await tx`
            insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte, valeurs)
            select x.base, x.page_id, x.rang, x.table_cible, x.cible_id, x.empreinte, x.valeurs
              from pg_catalog.jsonb_to_recordset(${tx.json(changees as unknown as postgres.JSONValue)}::jsonb) as x(
                base text, page_id uuid, rang smallint, table_cible text, cible_id text, empreinte text, valeurs jsonb)
            on conflict (base, page_id, rang, table_cible) do update set
              cible_id = excluded.cible_id, empreinte = excluded.empreinte, valeurs = excluded.valeurs, importe_le = pg_catalog.now()`
        }
        return changees.length
      }
      bilan.correspondances += await ecrireCorrespondances([...corrClients, ...corrContacts])

      // 6 bis. Opérations, intervenants et fil (reprise à blanc n°2)
      const idDeLOperation = new Map<string, string>()
      const opsStudio = new Set<string>()
      const opsSansCorrection = new Set<string>()   // opérations dont toutes les colonnes ont la valeur de Notion
      const evenementsPrevus: { client_id: string; operation_id: string | null; contenu: string | null; donnees: Record<string, unknown>; created_at: string }[] = []
      const gardees = { clients: new Set<string>(), operations: new Set<string>(), pages: [] as Correspondance[] }
      let opDeLaPage = new Map<string, Correspondance>()
      if (planOps) {
        opDeLaPage = new Map(corresp.filter((c) => c.table_cible === 'operations' && c.rang === 0).map((c) => [c.page_id, c]))
        const evDeLaPage = new Map(corresp.filter((c) => c.table_cible === 'activites' && c.rang === 0).map((c) => [cle(c.base, c.page_id), c]))
        const pagesDuPlanOps = new Set(planOps.operations.map((o) => o.page_id))
        const clientsDesNouvelles = [...new Set(planOps.operations.filter((o) => !opDeLaPage.has(o.page_id)).map((o) => idDuDossier.get(o.dossier)).filter((x): x is string => !!x))]
        const sansCorrespOps = (await tx<{ id: string }[]>`
          select o.id::text from public.operations o
           where o.client_id = any(${clientsDesNouvelles}::uuid[])
             and not exists (select 1 from reprise.correspondances r where r.table_cible = 'operations' and r.cible_id = o.id::text)`).map((l) => l.id)
        const lignesOps = new Map((await colonnesOperation(tx, [...[...opDeLaPage.values()].map((c) => c.cible_id), ...sansCorrespOps])).map((l) => [l.id, l]))
        const libresStudio = sansCorrespOps.map((id) => lignesOps.get(id)!).filter((l) => l)
        const nouvelles: OperationPrevue[] = []
        const majOps: { id: string; o: OperationPrevue; colonnes: string[]; intervenants: string[] | null }[] = []
        const corrOps: CorrespondanceAEcrire[] = []
        const reclamees = new Set<string>()
        for (const o of planOps.operations) {
          const clientId = idDuDossier.get(o.dossier)
          if (!clientId) { signaler({ base: 'suivi_projets', page_id: o.page_id, gravite: 'bloquante', code: 'client_introuvable', message: 'Le client de cette opération n\'est pas dans l\'import' }); continue }
          const notion = valeursOperation(o.operation, clientId, intervenantsDuPlan(o))
          const libelle = `${o.operation.adresse} (${nomDuDossier.get(o.dossier) ?? ''})`
          const ou = { base: 'suivi_projets' as CodeBase, page_id: o.page_id }
          const co = opDeLaPage.get(o.page_id)
          let ligne = co ? lignesOps.get(co.cible_id) : undefined
          if (co && !ligne) { signaler({ ...ou, gravite: 'bloquante', code: 'operation_disparue', message: `Opération importée introuvable dans la base : ${libelle}` }); continue }
          if (!co) {
            // Page nouvelle dans Notion : opération déjà créée dans Studio pour ce client, à la même adresse ?
            const memes = libresStudio.filter((l) => l.client_id === clientId && !reclamees.has(l.id) && cleAdresse(l.adresse) === cleAdresse(o.operation.adresse))
            if (memes.length === 1) {
              ligne = memes[0]
              reclamees.add(ligne.id)
              bilan.operations.relies++
              signaler({ ...ou, gravite: 'a_verifier', code: 'operation_reliee_studio', message: `Opération de Notion déjà créée dans Studio (même client, même adresse) : reliée, sans rien y changer (${libelle})`, donnees: { operation: ligne.id } })
            } else {
              if (memes.length > 1) signaler({ ...ou, gravite: 'a_verifier', code: 'operation_studio_ambigue', message: `${memes.length} opérations de Studio à la même adresse pour ce client : créée à part (${libelle})` })
              if (clientsStudio.has(clientId)) signaler({ ...ou, gravite: 'a_verifier', code: 'operation_ajoutee_client_studio', message: `Opération de Notion ajoutée à un client créé dans Studio : vérifier qu'elle n'y existe pas sous une autre adresse (${libelle})` })
              const id = randomUUID()
              idDeLOperation.set(o.page_id, id)
              nouvelles.push(o)
              opsSansCorrection.add(id)
              attendus.operations.set(id, notion)
              corrOps.push({ base: 'suivi_projets', page_id: o.page_id, rang: 0, table_cible: 'operations', cible_id: id, valeurs: notion })
              continue
            }
          }
          const l = ligne!
          idDeLOperation.set(o.page_id, l.id)
          corrOps.push({ base: 'suivi_projets', page_id: o.page_id, rang: 0, table_cible: 'operations', cible_id: l.id, valeurs: notion })
          const studio = valeursOperation(l, l.client_id, l.intervenants)
          if (l.cree_par) {
            opsStudio.add(l.id)
            attendus.operations.set(l.id, studio)
            noter('operations', l.id, libelle, fusionner(studio, null, notion, [AVANCEMENT, LIEU]), bilan.operations, ou, true)
            if (co) bilan.operations.inchanges++
            continue
          }
          const base = co ? valeursDeDepart(co, studio, anciennes.operations.get(o.page_id)) : null
          const f = fusionner(studio, base, notion, [AVANCEMENT, LIEU])
          // Une opération en cours ou en standby a toujours un référent : celui de Studio reste si Notion n'en a plus
          if ((f.resultat.statut === 'en_cours' || f.resultat.statut === 'standby') && !f.resultat.charge_id && studio.charge_id) {
            f.aEcrire = f.aEcrire.filter((k) => k !== 'charge_id')
            f.resultat.charge_id = studio.charge_id
            const ch = f.champs.find((c) => c.champ === 'charge_id')
            if (ch) ch.issue = 'studio'
            signaler({ ...ou, gravite: 'a_verifier', code: 'referent_de_studio_garde', message: `Opération en cours sans référent dans Notion : celui de Studio est gardé (${libelle})`, donnees: { operation: l.id } })
          }
          // Le référent n'est jamais intervenant d'un autre rôle (la base l'ajoute en « charge »)
          const charge = f.resultat.charge_id as string | null
          const intervenants = (f.resultat.intervenants as string[]).filter((x) => !charge || !x.startsWith(`${charge}:`))
          attendus.operations.set(l.id, { ...f.resultat, intervenants })
          noter('operations', l.id, libelle, f, bilan.operations, ou)
          if (!f.champs.some((ch) => ch.issue !== 'egal' && ch.issue !== 'notion')) opsSansCorrection.add(l.id)
          if (f.aEcrire.length) {
            majOps.push({ id: l.id, o, colonnes: f.aEcrire.filter((k) => k !== 'intervenants'), intervenants: f.aEcrire.includes('intervenants') || f.aEcrire.includes('charge_id') ? intervenants : null })
            bilan.operations.modifies++
          } else if (co) bilan.operations.inchanges++
        }
        if (bloquer()) throw new Annulation()
        bilan.operations.crees = nouvelles.length
        await attribuerAuteurs(tx, bilan, 'operations')

        if (nouvelles.length) {
          const lignes = nouvelles.map((o) => ({ id: idDeLOperation.get(o.page_id), client_id: idDuDossier.get(o.dossier), ...o.operation }))
          await tx`
            insert into public.operations (id, client_id, adresse, ville_id, ville_autre, type_bien, nature, projet_supp, etape, statut,
              motif_abandon, charge_id, charge_historique, intervenants_historiques, date_offre_validee, date_compromis, date_limite_pret,
              date_acte_prevue, date_acte, prix_affiche, prix_achat, budget_travaux, budget_decoration, honoraires_achat_factures,
              notion_id, import_notion, created_at)
            select x.id, x.client_id, x.adresse, x.ville_id, x.ville_autre, x.type_bien, x.nature, x.projet_supp, x.etape, x.statut,
                   x.motif_abandon, x.charge_id, x.charge_historique, x.intervenants_historiques, x.date_offre_validee, x.date_compromis,
                   x.date_limite_pret, x.date_acte_prevue, x.date_acte, x.prix_affiche, x.prix_achat, x.budget_travaux, x.budget_decoration,
                   x.honoraires_achat_factures, x.notion_id, x.import_notion, x.created_at
              from pg_catalog.jsonb_to_recordset(${tx.json(lignes as unknown as postgres.JSONValue)}::jsonb) as x(
                id uuid, client_id uuid, adresse text, ville_id uuid, ville_autre text, type_bien text, nature text, projet_supp boolean,
                etape text, statut text, motif_abandon text, charge_id uuid, charge_historique text, intervenants_historiques text[],
                date_offre_validee date, date_compromis date, date_limite_pret date, date_acte_prevue date, date_acte date,
                prix_affiche numeric, prix_achat numeric, budget_travaux numeric, budget_decoration numeric,
                honoraires_achat_factures numeric, notion_id text, import_notion jsonb, created_at timestamptz)`
        }
        for (const m of majOps.filter((x) => x.colonnes.length)) {
          const l = m.o.operation
          const e = (k: string) => m.colonnes.includes(k)
          await tx`
            update public.operations set
              client_id = case when ${e('client_id')} then ${idDuDossier.get(m.o.dossier)!}::uuid else client_id end,
              adresse = case when ${e('adresse')} then ${l.adresse} else adresse end,
              ville_id = case when ${e('ville_id')} then ${l.ville_id}::uuid else ville_id end,
              ville_autre = case when ${e('ville_autre')} then ${l.ville_autre} else ville_autre end,
              type_bien = case when ${e('type_bien')} then ${l.type_bien} else type_bien end,
              nature = case when ${e('nature')} then ${l.nature} else nature end,
              projet_supp = case when ${e('projet_supp')} then ${l.projet_supp} else projet_supp end,
              etape = case when ${e('etape')} then ${l.etape} else etape end,
              statut = case when ${e('statut')} then ${l.statut} else statut end,
              motif_abandon = case when ${e('motif_abandon')} then ${l.motif_abandon} else motif_abandon end,
              charge_id = case when ${e('charge_id')} then ${l.charge_id}::uuid else charge_id end,
              charge_historique = case when ${e('charge_historique')} then ${l.charge_historique} else charge_historique end,
              intervenants_historiques = case when ${e('intervenants_historiques')} then ${l.intervenants_historiques}::text[] else intervenants_historiques end,
              date_offre_validee = case when ${e('date_offre_validee')} then ${l.date_offre_validee}::date else date_offre_validee end,
              date_compromis = case when ${e('date_compromis')} then ${l.date_compromis}::date else date_compromis end,
              date_limite_pret = case when ${e('date_limite_pret')} then ${l.date_limite_pret}::date else date_limite_pret end,
              date_acte_prevue = case when ${e('date_acte_prevue')} then ${l.date_acte_prevue}::date else date_acte_prevue end,
              date_acte = case when ${e('date_acte')} then ${l.date_acte}::date else date_acte end,
              prix_affiche = case when ${e('prix_affiche')} then ${l.prix_affiche}::numeric else prix_affiche end,
              prix_achat = case when ${e('prix_achat')} then ${l.prix_achat}::numeric else prix_achat end,
              budget_travaux = case when ${e('budget_travaux')} then ${l.budget_travaux}::numeric else budget_travaux end,
              budget_decoration = case when ${e('budget_decoration')} then ${l.budget_decoration}::numeric else budget_decoration end,
              honoraires_achat_factures = case when ${e('honoraires_achat_factures')} then ${l.honoraires_achat_factures}::numeric else honoraires_achat_factures end,
              notion_id = case when ${e('notion_id')} then ${l.notion_id} else notion_id end,
              import_notion = case when ${e('import_notion')} then ${tx.json(l.import_notion as postgres.JSONValue)}::jsonb else import_notion end
             where id = ${m.id}::uuid`
        }

        // Intervenants : ceux de Notion pour une opération créée, ceux du résultat de la fusion quand la colonne suit
        // Notion ou que le référent change (la base passe l'ancien en « suivi », ajoute le nouveau en « charge »)
        const voulus = [
          ...nouvelles.flatMap((o) => o.intervenants.map((i) => ({ operation_id: idDeLOperation.get(o.page_id)!, user_id: i.user_id, role: i.role as string }))),
          ...majOps.filter((m) => m.intervenants).flatMap((m) => m.intervenants!.map((x) => { const [user_id, role] = x.split(':'); return { operation_id: m.id, user_id, role } })),
        ]
        const synchronisees = majOps.filter((m) => m.intervenants).map((m) => m.id)
        if (synchronisees.length) {
          const retires = await tx`
            delete from public.operation_membres m where m.operation_id = any(${synchronisees}::uuid[]) and m.role <> 'charge'
               and not exists (select 1 from pg_catalog.jsonb_to_recordset(${tx.json(voulus as unknown as postgres.JSONValue)}::jsonb)
                                 as x(operation_id uuid, user_id uuid, role text)
                                where x.operation_id = m.operation_id and x.user_id = m.user_id)`
          bilan.intervenants.retires = retires.count
        }
        if (voulus.length) {
          const ajoutes = await tx`
            insert into public.operation_membres (operation_id, user_id, role)
            select x.operation_id, x.user_id, x.role
              from pg_catalog.jsonb_to_recordset(${tx.json(voulus as unknown as postgres.JSONValue)}::jsonb) as x(operation_id uuid, user_id uuid, role text)
            on conflict (operation_id, user_id) do update set role = excluded.role
             where public.operation_membres.role is distinct from excluded.role`
          bilan.intervenants.ajoutes = ajoutes.count
        }

        // Fil : un événement « Repris de Notion » par opération reprise (daté de sa création) et par interaction client.
        // Rien pour une opération créée dans Studio, qui a déjà son événement de création.
        evenementsPrevus.push(
          ...planOps.operations.filter((o) => idDeLOperation.has(o.page_id) && !opsStudio.has(idDeLOperation.get(o.page_id)!)).map((o) => ({
            client_id: idDuDossier.get(o.dossier)!, operation_id: idDeLOperation.get(o.page_id)! as string | null, contenu: null as string | null,
            donnees: { notion_ref: o.notion_ref, base: 'suivi_projets', page_id: o.page_id } as Record<string, unknown>, created_at: o.operation.created_at,
          })),
          ...planOps.interactions.filter((i) => idDuDossier.has(i.dossier)).map((i) => ({
            client_id: idDuDossier.get(i.dossier)!, operation_id: null as string | null, contenu: i.contenu, donnees: i.donnees, created_at: i.created_at,
          })),
        )
        if (evenementsPrevus.length) {
          const crees = await tx`
            insert into public.activites (client_id, operation_id, type, evenement, contenu, donnees, created_at)
            select x.client_id, x.operation_id, 'evenement', 'import_notion', x.contenu, x.donnees, x.created_at
              from pg_catalog.jsonb_to_recordset(${tx.json(evenementsPrevus as unknown as postgres.JSONValue)}::jsonb) as x(
                client_id uuid, operation_id uuid, contenu text, donnees jsonb, created_at timestamptz)
            on conflict ((donnees->>'notion_ref')) where evenement = 'import_notion' do nothing`
          bilan.evenements.crees = crees.count
          // Interaction dont le client ou le texte a changé depuis l'import précédent
          const interactions = evenementsPrevus.filter((e) => e.operation_id === null)
          if (interactions.length) {
            const majs = await tx`
              update public.activites a set client_id = x.client_id, contenu = x.contenu, donnees = x.donnees
                from pg_catalog.jsonb_to_recordset(${tx.json(interactions as unknown as postgres.JSONValue)}::jsonb) as x(client_id uuid, contenu text, donnees jsonb)
               where a.evenement = 'import_notion' and a.operation_id is null and a.donnees->>'notion_ref' = x.donnees->>'notion_ref'
                 and (a.client_id is distinct from x.client_id or a.contenu is distinct from x.contenu or a.donnees is distinct from x.donnees)`
            bilan.evenements.modifies = majs.count
          }
        }
        // Interaction qui n'est plus dans Notion (corbeille) : son événement repris part avec sa correspondance
        const pagesLues = new Set(pages.map((p) => cle(p.base, p.page_id)))
        const interactionsParties = [...evDeLaPage.values()].filter((c) => c.base === 'interactions' && !pagesLues.has(cle(c.base, c.page_id)))
        if (interactionsParties.length) {
          const retires = await tx`
            delete from public.activites where id = any(${interactionsParties.map((c) => c.cible_id)}::bigint[])
               and evenement = 'import_notion' and operation_id is null`
          bilan.evenements.retires += retires.count
          await tx`delete from reprise.correspondances where table_cible = 'activites' and base = 'interactions'
                     and page_id = any(${interactionsParties.map((c) => c.page_id)}::uuid[])`
        }

        // Correspondances des opérations et de leurs événements
        const refs = evenementsPrevus.map((e) => e.donnees.notion_ref as string)
        const evRelus = new Map((await tx<{ id: string; ref: string; client_id: string; contenu: string | null; donnees: Record<string, unknown> }[]>`
          select id::text, donnees->>'notion_ref' as ref, client_id::text, contenu, donnees from public.activites
           where evenement = 'import_notion' and donnees->>'notion_ref' = any(${refs})`).map((l) => [l.ref, l]))
        const relierEvenement = (base: string, pageId: string, ref: string) => {
          const ev = evRelus.get(ref)
          if (ev) corrOps.push({ base, page_id: pageId, rang: 0, table_cible: 'activites', cible_id: ev.id, valeurs: { client_id: ev.client_id, contenu: ev.contenu, donnees: ev.donnees } })
        }
        for (const o of planOps.operations) if (idDeLOperation.has(o.page_id)) relierEvenement('suivi_projets', o.page_id, o.notion_ref)
        for (const i of planOps.interactions) relierEvenement('interactions', i.page_id, i.notion_ref)
        bilan.correspondances += await ecrireCorrespondances(corrOps)

        // 6 ter. Pages qui ne sont plus dans Notion (corbeille, page écartée) : leur ligne part si personne n'y a touché
        //        dans Studio et que rien n'y est rattaché ; sinon elle reste, à vérifier.
        const opsHorsPlan = [...opDeLaPage.values()].filter((c) => !pagesDuPlanOps.has(c.page_id))
        const clientsHorsPlan = [...new Set(pagesHorsPlan.map((c) => c.cible_id))].filter((id) => !dossiersDuClient.has(id))
        const attaches = await tx<{ id: string; quoi: string; raisons: string[] }[]>`
          select o.id::text, 'operations' as quoi, array_remove(array[
                   case when o.created_by is not null then 'créée dans Studio' end,
                   case when o.fiche_id is not null then 'fiche' end,
                   case when exists (select 1 from public.activites a where a.operation_id = o.id and a.evenement is distinct from 'import_notion') then 'fil' end,
                   case when exists (select 1 from public.taches t where t.operation_id = o.id) then 'tâches' end,
                   (select case when count(*) = 0 then null when bool_and(d.notion_ref is not null) then 'documents repris de Notion' else 'documents' end from public.documents d where d.operation_id = o.id),
                   case when exists (select 1 from public.emails m where m.operation_id = o.id) then 'mails' end,
                   case when exists (select 1 from public.operation_partenaires p where p.operation_id = o.id) then 'partenaires' end], null) as raisons
            from public.operations o where o.id = any(${opsHorsPlan.map((c) => c.cible_id)}::uuid[]) or o.client_id = any(${clientsHorsPlan}::uuid[])
          union all
          select c.id::text, 'clients', array_remove(array[
                   case when c.created_by is not null then 'créé dans Studio' end,
                   case when exists (select 1 from public.activites a where a.client_id = c.id and a.evenement is distinct from 'import_notion') then 'fil' end,
                   case when exists (select 1 from public.taches t where t.client_id = c.id) then 'tâches' end,
                   (select case when count(*) = 0 then null when bool_and(d.notion_ref is not null) then 'documents repris de Notion' else 'documents' end from public.documents d where d.client_id = c.id),
                   case when exists (select 1 from public.emails m where m.client_id = c.id) then 'mails' end,
                   case when exists (select 1 from public.projects p where p.client_id = c.id) then 'fiche' end,
                   case when exists (select 1 from public.clients x where x.parrain_client_id = c.id) then 'parrainage' end,
                   case when exists (select 1 from public.contacts k where k.client_id = c.id
                                      and not exists (select 1 from reprise.correspondances r where r.table_cible = 'contacts' and r.cible_id = k.id::text))
                        then 'personne ajoutée' end], null)
            from public.clients c where c.id = any(${clientsHorsPlan}::uuid[])`
        const raisons = new Map(attaches.map((a) => [`${a.quoi}:${a.id}`, a.raisons]))
        const opsDuClient = new Map<string, string[]>()
        for (const a of attaches.filter((x) => x.quoi === 'operations')) {
          const l = lignesOps.get(a.id) ?? (await colonnesOperation(tx, [a.id]))[0]
          if (l) { lignesOps.set(l.id, l); opsDuClient.set(l.client_id, [...(opsDuClient.get(l.client_id) ?? []), l.id]) }
        }
        const opDeLId = new Map([...opDeLaPage.values()].map((c) => [c.cible_id, c]))
        const opIntacte = (id: string): boolean => {
          const l = lignesOps.get(id)
          const co = opDeLId.get(id)
          if (!l || !co || (raisons.get(`operations:${id}`) ?? []).length || pagesDuPlanOps.has(co.page_id)) return false
          const studio = valeursOperation(l, l.client_id, l.intervenants)
          const base = valeursDeDepart(co, studio, anciennes.operations.get(co.page_id))
          return base !== null && egal(studio, base)
        }
        const contactsDesClients = clientsHorsPlan.length ? await tx<ContactEnBase[]>`
          select id::text, client_id::text, prenom, nom, email, telephone, est_principal from public.contacts where client_id = any(${clientsHorsPlan}::uuid[])` : []
        const corrDuContact = new Map([...contactDe.values()].map((c) => [c.cible_id, c]))
        const clientIntact = (id: string): boolean => {
          const l = lignesClients.get(id)
          if (!l || (raisons.get(`clients:${id}`) ?? []).length) return false
          const studio = valeursClient(l, l.villes)
          const corrs = pagesHorsPlan.filter((c) => c.cible_id === id)
          const co = corrs.find((c) => c.valeurs) ?? corrs[0]
          const base = co ? valeursDeDepart(co, studio, anciennes.clients.get(cle(co.base, co.page_id))) : null
          if (base === null || !egal(studio, base)) return false
          for (const k of contactsDesClients.filter((x) => x.client_id === id)) {
            const ck = corrDuContact.get(k.id)
            const sk = valeursContact(k)
            const bk = ck ? valeursDeDepart(ck, sk, anciennes.contacts.get(clePersonneImportee(ck.base, ck.page_id, ck.rang))) : null
            if (bk === null || !egal(sk, bk)) return false
          }
          return (opsDuClient.get(id) ?? []).every(opIntacte)
        }
        const opsARetirer = new Set<string>()
        const clientsARetirer = new Set<string>()
        for (const id of clientsHorsPlan) {
          const nom = lignesClients.get(id)?.nom ?? id
          const premiere = pagesHorsPlan.find((c) => c.cible_id === id)!
          if (clientIntact(id)) {
            clientsARetirer.add(id)
            for (const o of opsDuClient.get(id) ?? []) opsARetirer.add(o)
            signaler({ base: null, page_id: null, gravite: 'info', code: 'client_retire', message: `Client dont les pages ne sont plus dans Notion, intact dans Studio : retiré (${nom})`, donnees: { client: id } })
          } else {
            gardees.clients.add(id)
            for (const o of opsDuClient.get(id) ?? []) if (opDeLId.has(o)) gardees.operations.add(o)
            const pourquoi = [...new Set([...(raisons.get(`clients:${id}`) ?? []), ...(opsDuClient.get(id) ?? []).flatMap((o) => raisons.get(`operations:${o}`) ?? [])])]
            signaler({ base: premiere.base as CodeBase, page_id: premiere.page_id, gravite: 'a_verifier', code: 'client_hors_notion_garde', message: `Client dont les pages ne sont plus dans Notion, gardé${pourquoi.length ? ` pour ce qu'il a dans Studio : ${pourquoi.join(', ')}` : ', modifié dans Studio'} (${nom})`, donnees: { client: id } })
          }
        }
        for (const co of opsHorsPlan) {
          const l = lignesOps.get(co.cible_id)
          if (!l) { signaler({ base: 'suivi_projets', page_id: co.page_id, gravite: 'bloquante', code: 'operation_disparue', message: 'Opération importée introuvable dans la base' }); continue }
          if (clientsHorsPlan.includes(l.client_id)) continue   // avec son client
          if (opIntacte(l.id)) {
            opsARetirer.add(l.id)
            signaler({ base: 'suivi_projets', page_id: co.page_id, gravite: 'info', code: 'operation_retiree', message: `Opération qui n'est plus dans Notion, intacte dans Studio : retirée (${l.adresse})`, donnees: { operation: l.id } })
          } else {
            gardees.operations.add(l.id)
            const pourquoi = raisons.get(`operations:${l.id}`) ?? []
            signaler({ base: 'suivi_projets', page_id: co.page_id, gravite: 'a_verifier', code: 'operation_hors_notion_gardee', message: `Opération qui n'est plus dans Notion, gardée${pourquoi.length ? ` pour ce qu'elle a dans Studio : ${pourquoi.join(', ')}` : ', modifiée dans Studio'} (${l.adresse})`, donnees: { operation: l.id } })
          }
        }
        if (bloquer()) throw new Annulation()
        // Pages gardées : celles des clients gardés, et celles (opérations) des opérations gardées
        const pagesDesOpsGardees = new Set([...opDeLaPage.values()].filter((c) => gardees.operations.has(c.cible_id)).map((c) => c.page_id))
        gardees.pages = pagesHorsPlan.filter((c) => gardees.clients.has(c.cible_id) || (c.base === 'suivi_projets' && pagesDesOpsGardees.has(c.page_id)))
        if (opsARetirer.size || clientsARetirer.size) {
          const ops = [...opsARetirer]
          const clients = [...clientsARetirer]
          const ev = await tx<{ id: string }[]>`
            delete from public.activites where evenement = 'import_notion' and (operation_id = any(${ops}::uuid[]) or client_id = any(${clients}::uuid[]))
            returning id::text`
          bilan.evenements.retires += ev.length
          await tx`delete from public.operation_membres where operation_id = any(${ops}::uuid[])`
          await tx`delete from public.operations where id = any(${ops}::uuid[])`
          const contacts = (await tx<{ id: string }[]>`delete from public.contacts where client_id = any(${clients}::uuid[]) returning id::text`).map((l) => l.id)
          await tx`delete from public.clients where id = any(${clients}::uuid[])`
          await tx`
            delete from reprise.correspondances
             where (table_cible = 'operations' and cible_id = any(${ops}::text[])) or (table_cible = 'activites' and cible_id = any(${ev.map((l) => l.id)}::text[]))
                or (table_cible = 'clients' and cible_id = any(${clients}::text[])) or (table_cible = 'contacts' and cible_id = any(${contacts}::text[]))`
          bilan.horsNotion.clientsRetires = clients.length
          bilan.horsNotion.operationsRetirees = ops.length
        }
        bilan.horsNotion.clientsGardes = gardees.clients.size
        bilan.horsNotion.operationsGardees = gardees.operations.size
      } else if (pagesHorsPlan.length) {
        // Sans les opérations (reprise à blanc n°1) : rien n'est retiré
        for (const id of new Set(pagesHorsPlan.map((c) => c.cible_id).filter((x) => !dossiersDuClient.has(x)))) {
          gardees.clients.add(id)
          signaler({ base: null, page_id: null, gravite: 'a_verifier', code: 'client_hors_notion_garde', message: `Client dont les pages ne sont plus dans Notion, gardé (import sans les opérations) : ${lignesClients.get(id)?.nom ?? id}`, donnees: { client: id } })
        }
        gardees.pages = pagesHorsPlan.filter((c) => gardees.clients.has(c.cible_id))
        bilan.horsNotion.clientsGardes = gardees.clients.size
      }
      // Page sortie du dossier d'un client toujours repris (corbeille, page écartée) : sa correspondance part
      const detachees = pagesHorsPlan.filter((c) => dossiersDuClient.has(c.cible_id) && !gardees.pages.includes(c))
      if (detachees.length) {
        await tx`delete from reprise.correspondances where table_cible = 'clients' and (base, page_id) in
                   (select x.base, x.page_id from pg_catalog.jsonb_to_recordset(${tx.json(detachees.map((c) => ({ base: c.base, page_id: c.page_id })) as unknown as postgres.JSONValue)}::jsonb) as x(base text, page_id uuid))`
        for (const c of detachees.filter((x) => x.base !== 'suivi_projets')) {
          signaler({ base: c.base as CodeBase, page_id: c.page_id, gravite: 'info', code: 'page_detachee', message: 'Page qui n\'est plus dans Notion ou écartée, retirée de son client (le client reste)', donnees: { client: c.cible_id } })
        }
      }

      // 7. Contrôles chiffrés : un écart annule tout
      const controle = (nom: string, attendu: number, trouve: number) => bilan.controles.push({ nom, attendu, trouve, ok: attendu === trouve })
      const parBase = new Map((await tx<{ base: string; n: number }[]>`
        select base, count(*)::int as n from reprise.correspondances where table_cible = 'clients' group by base`).map((l) => [l.base, l.n]))
      for (const c of r.controles) {
        if (BASES_RAPPROCHEES.includes(c.base)) controle(`Pages de « ${BASES.find((b) => b.code === c.base)!.nom} » reliées à un client`, c.rattachees + gardees.pages.filter((p) => p.base === c.base).length, parBase.get(c.base) ?? 0)
      }
      const etat = (await tx<{ clients: number }[]>`
        select count(distinct cible_id)::int as clients from reprise.correspondances where table_cible = 'clients'`)[0]
      controle('Clients importés', dossiersDuClient.size + nouveaux.length + gardees.clients.size, etat.clients)
      const touches = [...new Set([...nouveauxIds, ...clientsTouches])]
      const sansPrincipale = (await tx<{ n: number }[]>`
        select count(*)::int as n from pg_catalog.unnest(${touches}::uuid[]) as t(id)
         where (select count(*) from public.contacts k where k.client_id = t.id and k.est_principal) <> 1`)[0].n
      controle('Clients créés ou complétés par l\'import sans exactement une personne principale', 0, sansPrincipale)
      // Chaque ligne a, colonne par colonne, la valeur prévue : celle de Notion, ou la correction de Studio gardée
      const ecarts = (attendu: Map<string, Valeurs>, relus: Map<string, Valeurs>) => [...attendu].filter(([id, v]) => !relus.has(id) || !egal(relus.get(id), v)).length
      const clientsRelus = new Map((await colonnesClient(tx, [...attendus.clients.keys()])).map((l) => [l.id, valeursClient(l, l.villes)]))
      controle('Clients dont une colonne n\'a pas la valeur prévue (Notion, ou correction de Studio)', 0, ecarts(attendus.clients, clientsRelus))
      const contactsRelus = new Map((await colonnesContact(tx, [...attendus.contacts.keys()])).map((l) => [l.id, valeursContact(l)]))
      controle('Personnes dont une colonne n\'a pas la valeur prévue (Notion, ou correction de Studio)', 0, ecarts(attendus.contacts, contactsRelus))
      if (planOps) {
        const suivi = r.controles.find((c) => c.base === 'suivi_projets')
        const nbOps = (await tx<{ n: number }[]>`select count(*)::int as n from reprise.correspondances where table_cible = 'operations'`)[0].n
        controle('Opérations importées', planOps.operations.length + gardees.operations.size, nbOps)
        controle('Pages de « Suivi Projets Client - Capsul » reliées à une opération', (suivi?.rattachees ?? 0) + gardees.operations.size, nbOps)
        const opsRelues = await colonnesOperation(tx, [...attendus.operations.keys()])
        controle('Opérations dont une colonne n\'a pas la valeur prévue (Notion, ou correction de Studio)', 0,
          ecarts(attendus.operations, new Map(opsRelues.map((l) => [l.id, valeursOperation(l, l.client_id, l.intervenants)]))))
        // Étape × statut, sommes et intervenants : sur les opérations dont toutes les colonnes ont la valeur de Notion
        const enBaseOps = await tx<{ id: string; client_id: string; etape: string; statut: string; referent_actif: boolean | null; cree_le: string; proprietes: Record<string, { number?: number | null }>; montants: Record<string, string | null> }[]>`
          select o.id::text, o.client_id::text, o.etape, o.statut, u.actif as referent_actif, o.import_notion->>'cree_le' as cree_le,
                 o.import_notion->'proprietes' as proprietes,
                 pg_catalog.jsonb_build_object('prix_affiche', o.prix_affiche::text, 'prix_achat', o.prix_achat::text,
                   'budget_travaux', o.budget_travaux::text, 'budget_decoration', o.budget_decoration::text,
                   'honoraires_achat_factures', o.honoraires_achat_factures::text) as montants
            from public.operations o left join public.users u on u.id = o.charge_id
           where o.id = any(${[...opsSansCorrection]}::uuid[])`
        const prevues = planOps.operations.filter((o) => opsSansCorrection.has(idDeLOperation.get(o.page_id) ?? ''))
        const compter = (cles: string[]) => cles.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())
        const croiseAttendu = compter(prevues.map((o) => `${o.operation.etape} / ${o.operation.statut}`))
        const croiseTrouve = compter(enBaseOps.map((o) => `${o.etape} / ${o.statut}`))
        for (const k of [...new Set([...croiseAttendu.keys(), ...croiseTrouve.keys()])].sort()) controle(`Étape / statut ${k}`, croiseAttendu.get(k) ?? 0, croiseTrouve.get(k) ?? 0)
        const sommer = (lignes: { annee: string; valeurs: Record<string, number | null> }[]) => {
          const t = new Map<string, number>()
          for (const l of lignes) for (const [k, v] of Object.entries(l.valeurs)) if (v !== null && v !== undefined) t.set(`${l.annee} ${k}`, (t.get(`${l.annee} ${k}`) ?? 0) + Number(v))
          return t
        }
        const brut = (p: Record<string, { number?: number | null } | undefined> | null, nom: string) => {
          const n = p?.[nom]?.number
          return typeof n === 'number' ? n : null
        }
        const colonnesNotion = [...Object.values(COLONNES_SOMMEES), 'Montant négocié']
        const colonnes = [...Object.keys(COLONNES_SOMMEES), 'prix_achat'] as (keyof typeof COLONNES_SOMMEES | 'prix_achat')[]
        const attendues = sommer(prevues.map((o) => ({
          annee: o.operation.created_at.slice(0, 4),
          valeurs: {
            ...Object.fromEntries(colonnes.map((c) => [c, o.operation[c]])),
            ...Object.fromEntries(colonnesNotion.map((n) => [`notion:${n}`, brut(o.operation.import_notion.proprietes as Record<string, { number?: number | null }>, n)])),
          },
        })))
        const trouvees = sommer(enBaseOps.map((o) => ({
          annee: (o.cree_le ?? '').slice(0, 4),
          valeurs: {
            ...Object.fromEntries(colonnes.map((c) => [c, o.montants[c] === null || o.montants[c] === undefined ? null : Number(o.montants[c])])),
            ...Object.fromEntries(colonnesNotion.map((n) => [`notion:${n}`, brut(o.proprietes, n)])),
          },
        })))
        const ecartsSommes = [...new Set([...attendues.keys(), ...trouvees.keys()])].filter((k) => Math.round(attendues.get(k) ?? 0) !== Math.round(trouvees.get(k) ?? 0))
        controle('Sommes par année et par colonne différentes de Notion (à l\'euro près)', 0, ecartsSommes.length)
        for (const c of colonnes) {
          const total = (m: Map<string, number>) => Math.round([...m].filter(([k]) => k.endsWith(` ${c}`)).reduce((n, [, v]) => n + v, 0))
          controle(`Somme de ${c}`, total(attendues), total(trouvees))
        }
        controle('Opérations en cours ou en standby sans référent actif', 0, enBaseOps.filter((o) => (o.statut === 'en_cours' || o.statut === 'standby') && !o.referent_actif).length)
        const clientAttendu = new Map(prevues.map((o) => [idDeLOperation.get(o.page_id)!, idDuDossier.get(o.dossier)]))
        controle('Opérations portées par un autre client que celui de leur dossier', 0, enBaseOps.filter((o) => clientAttendu.get(o.id) !== o.client_id).length)
        const permis = new Map(prevues.map((o) => [idDeLOperation.get(o.page_id)!, new Set([...(o.operation.charge_id ? [o.operation.charge_id] : []), ...o.intervenants.map((i) => i.user_id)])]))
        const membresOps = await tx<{ operation_id: string; user_id: string }[]>`
          select operation_id::text, user_id::text from public.operation_membres where operation_id = any(${[...permis.keys()]}::uuid[])`
        controle('Intervenants absents de la colonne « Personne assignées »', 0, membresOps.filter((m) => !permis.get(m.operation_id)?.has(m.user_id)).length)
        const refsDuPlan = evenementsPrevus.map((e) => e.donnees.notion_ref as string)
        const reprises = (await tx<{ n: number }[]>`
          select count(*)::int as n from public.activites where evenement = 'import_notion' and donnees->>'notion_ref' = any(${refsDuPlan})`)[0].n
        controle('Événements « Repris de Notion »', refsDuPlan.length, reprises)
      }
      const effetsApres = await compterEffets()
      controle('Événements créés, hors « Repris de Notion »', 0, effetsApres.activites - effetsAvant.activites)
      controle('Tâches créées', 0, effetsApres.taches - effetsAvant.taches)
      controle('Notifications créées', 0, effetsApres.notifications - effetsAvant.notifications)
      controle('Mails créés', 0, effetsApres.emails - effetsAvant.emails)
      if (bilan.controles.some((c) => !c.ok)) throw new Annulation()

      // 8. Anomalies de cet import, à la place de celles du passage précédent
      await tx`delete from reprise.anomalies where donnees->>'etape' = any(${ETAPES_REMPLACEES})`
      const anomalies = bilan.anomalies.map((a) => ({ base: a.base, page_id: a.page_id, gravite: a.gravite, code: a.code, message: a.message, donnees: { ...(a.donnees ?? {}), etape: ETAPE } }))
      if (anomalies.length) {
        await tx`
          insert into reprise.anomalies (base, page_id, gravite, code, message, donnees)
          select x.base, x.page_id, x.gravite, x.code, x.message, x.donnees
            from pg_catalog.jsonb_to_recordset(${tx.json(anomalies as unknown as postgres.JSONValue)}::jsonb) as x(
              base text, page_id uuid, gravite text, code text, message text, donnees jsonb)`
      }
      if (!appliquer) throw new Annulation()
      bilan.applique = true
    })
  } catch (e) {
    if (!(e instanceof Annulation)) throw erreurDeBase(e)
  } finally {
    await sql.end({ timeout: 5 })
  }
  bilan.arrete = bloquer() || bilan.controles.some((c) => !c.ok)
  return bilan
}

/**
 * Dernier auteur connu de chaque correction de la table : l'événement du fil qui a changé la colonne (statut, chargé,
 * étape, référent, intervenants, autres colonnes d'une opération), sinon la dernière modification de la ligne. Les
 * personnes n'ont pas d'auteur.
 */
async function attribuerAuteurs(tx: postgres.TransactionSql, bilan: BilanImport, table: 'clients' | 'operations') {
  const corrections = bilan.corrections.filter((c) => c.table === table && !c.auteur)
  if (!corrections.length) return
  const ids = [...new Set(corrections.map((c) => c.id))]
  const nom = (id: string | null) => (id ? bilan.libelles.comptes[id] ?? id : null)
  const lignes = table === 'clients'
    ? await tx<{ id: string; auteur: string | null }[]>`select id::text, updated_by::text as auteur from public.clients where id = any(${ids}::uuid[])`
    : await tx<{ id: string; auteur: string | null }[]>`select id::text, updated_by::text as auteur from public.operations where id = any(${ids}::uuid[])`
  const derniere = new Map(lignes.map((l) => [l.id, l.auteur]))
  const evenements = table === 'clients'
    ? await tx<{ id: string; evenement: string; donnees: Record<string, unknown>; auteur: string }[]>`
        select client_id::text as id, evenement, donnees, auteur_id::text as auteur from public.activites
         where client_id = any(${ids}::uuid[]) and operation_id is null and auteur_id is not null
           and evenement in ('statut_client', 'client_charge') order by created_at desc, id desc`
    : await tx<{ id: string; evenement: string; donnees: Record<string, unknown>; auteur: string }[]>`
        select operation_id::text as id, evenement, donnees, auteur_id::text as auteur from public.activites
         where operation_id = any(${ids}::uuid[]) and auteur_id is not null
           and evenement in ('etape', 'statut', 'charge', 'modification', 'membre_ajoute', 'membre_retire') order by created_at desc, id desc`
  const evenementsDuChamp = (champ: string): string[] => {
    if (table === 'clients') return champ === 'statut' ? ['statut_client'] : champ === 'charge_id' ? ['client_charge'] : []
    if (AVANCEMENT.includes(champ)) return ['etape', 'statut']
    if (champ === 'charge_id') return ['charge']
    if (champ === 'intervenants') return ['membre_ajoute', 'membre_retire']
    return ['modification']
  }
  for (const c of corrections) {
    const types = evenementsDuChamp(c.champ)
    const ev = evenements.find((e) => e.id === c.id && types.includes(e.evenement) && (e.evenement !== 'modification' || c.champ in (e.donnees ?? {})))
    c.auteur = nom(ev?.auteur ?? derniere.get(c.id) ?? null)
  }
}

/**
 * Ce qui a été fait dans Studio sur les lignes reprises : colonnes corrigées (valeur différente de celle importée),
 * personnes retirées, lignes créées dans Studio et reliées à une page, personnes ajoutées à un client repris, tâches
 * (l'import n'en crée aucune), fil (commentaires et événements écrits dans Studio) et documents (ceux de Notion se
 * retirent d'abord par fichiers.ts --retirer). Le retrait complet de l'import les perdrait.
 */
export async function etatDesCorrections(tx: postgres.TransactionSql): Promise<{ corrigees: number; retirees: number; creeesDansStudio: number; ajoutees: number; taches: number; fil: number; documents: number }> {
  const corr = await tx<{ table_cible: string; cible_id: string; empreinte: string; valeurs: Valeurs | null }[]>`
    select table_cible, cible_id, empreinte, valeurs from reprise.correspondances where table_cible in ('clients', 'contacts', 'operations')`
  const ids = (t: string) => [...new Set(corr.filter((c) => c.table_cible === t).map((c) => c.cible_id))]
  const clients = new Map((await colonnesClient(tx, ids('clients'))).map((l) => [l.id, l]))
  const contacts = new Map((await colonnesContact(tx, ids('contacts'))).map((l) => [l.id, l]))
  const ops = new Map((await colonnesOperation(tx, ids('operations'))).map((l) => [l.id, l]))
  const corrigees = new Set<string>()
  const retirees = new Set<string>()
  const creees = new Set<string>()
  for (const c of corr) {
    const ref = c.valeurs ? empreinteDe(c.valeurs) : c.empreinte
    let studio: Valeurs | null = null
    if (c.table_cible === 'clients') {
      const l = clients.get(c.cible_id)
      if (l?.cree_par) creees.add(`clients:${l.id}`)
      if (l) studio = valeursClient(l, l.villes)
    } else if (c.table_cible === 'contacts') {
      const l = contacts.get(c.cible_id)
      if (!l) { retirees.add(c.cible_id); continue }
      studio = valeursContact(l)
    } else {
      const l = ops.get(c.cible_id)
      if (l?.cree_par) creees.add(`operations:${l.id}`)
      if (l) studio = valeursOperation(l, l.client_id, l.intervenants)
    }
    if (studio && empreinteDe(studio) !== ref) corrigees.add(`${c.table_cible}:${c.cible_id}`)
  }
  const autres = (await tx<{ ajoutees: number; taches: number; fil: number; documents: number }[]>`
    with importes as (select distinct cible_id::uuid as id from reprise.correspondances where table_cible = 'clients'),
         dossiers as (select distinct cible_id::uuid as id from reprise.correspondances where table_cible = 'operations')
    select (select count(*) from public.contacts k join importes i on i.id = k.client_id
             where not exists (select 1 from reprise.correspondances r where r.table_cible = 'contacts' and r.cible_id = k.id::text))::int as ajoutees,
           (select count(*) from public.taches t
             where t.client_id in (select id from importes) or t.operation_id in (select id from dossiers))::int as taches,
           (select count(*) from public.activites a join importes i on i.id = a.client_id
             where a.evenement is distinct from 'import_notion')::int as fil,
           (select count(*) from public.documents d where d.client_id in (select id from importes))::int as documents`)[0]
  return { corrigees: corrigees.size, retirees: retirees.size, creeesDansStudio: creees.size, ajoutees: autres.ajoutees, taches: autres.taches, fil: autres.fil, documents: autres.documents }
}

/**
 * Retire l'import des clients : les clients pointés par reprise.correspondances (personnes et villes recherchées
 * partent avec eux), ces correspondances et les anomalies de l'import. Refusé dès que Studio a fait quelque chose sur
 * les lignes reprises (correction, personne retirée ou ajoutée, ligne créée dans Studio et reliée, tâche, fil, document) : la
 * recette fait foi, le retrait le perdrait. Rien d'autre : un client créé dans Studio n'a pas de correspondance.
 */
export async function retirerImport(url: string, { appliquer }: { appliquer: boolean }): Promise<{ clients: number; contacts: number; villes: number; operations: number; evenements: number; correspondances: number; applique: boolean }> {
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-retrait' } })
  let resultat = { clients: 0, contacts: 0, villes: 0, operations: 0, evenements: 0, correspondances: 0, applique: false }
  try {
    await sql.begin(INSTANTANE, async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`set local lock_timeout = '5s'`
      await exigerValeurs(tx)
      const etat = await etatDesCorrections(tx)
      const faits = [
        etat.corrigees && `${etat.corrigees} ligne(s) corrigée(s)`, etat.retirees && `${etat.retirees} personne(s) retirée(s)`,
        etat.ajoutees && `${etat.ajoutees} personne(s) ajoutée(s)`, etat.creeesDansStudio && `${etat.creeesDansStudio} ligne(s) créée(s) dans Studio et reliée(s)`,
        etat.taches && `${etat.taches} tâche(s)`, etat.fil && `${etat.fil} commentaire(s) ou événement(s) du fil`, etat.documents && `${etat.documents} document(s)`,
      ].filter(Boolean)
      if (faits.length) {
        const e = new Error(`Retrait refusé : Studio a fait foi sur les lignes reprises (${faits.join(', ')}), le retrait les perdrait. Rien n'est retiré.`) as Error & { code: string }
        e.code = 'corrections_studio'
        throw e
      }
      const ids = (await tx<{ id: string }[]>`select distinct cible_id as id from reprise.correspondances where table_cible = 'clients'`).map((l) => l.id)
      const ops = (await tx<{ id: string }[]>`select distinct cible_id as id from reprise.correspondances where table_cible = 'operations'`).map((l) => l.id)
      const compte = (await tx<{ contacts: number; villes: number }[]>`
        select (select count(*) from public.contacts where client_id = any(${ids}::uuid[]))::int as contacts,
               (select count(*) from public.client_villes where client_id = any(${ids}::uuid[]))::int as villes`)[0]
      // Événements repris (opérations et interactions), intervenants et opérations, puis les clients
      const evenements = await tx`
        delete from public.activites where evenement = 'import_notion'
           and (operation_id = any(${ops}::uuid[]) or (operation_id is null and client_id = any(${ids}::uuid[])))`
      await tx`delete from public.operation_membres where operation_id = any(${ops}::uuid[])`
      const operations = await tx`delete from public.operations where id = any(${ops}::uuid[])`
      const clients = await tx`delete from public.clients where id = any(${ids}::uuid[])`
      const corresp = await tx`delete from reprise.correspondances where table_cible in ('clients', 'contacts', 'operations', 'activites')`
      await tx`delete from reprise.anomalies where donnees->>'etape' = any(${ETAPES_REMPLACEES})`
      resultat = { clients: clients.count, contacts: compte.contacts, villes: compte.villes, operations: operations.count, evenements: evenements.count, correspondances: corresp.count, applique: false }
      if (!appliquer) throw new Annulation()
      resultat.applique = true
    })
  } catch (e) {
    if (!(e instanceof Annulation)) throw erreurDeBase(e)
  } finally {
    await sql.end({ timeout: 5 })
  }
  return resultat
}

// ─── Rapports ─────────────────────────────────────────────────────────────────────────────────────────────────

const SANS_CHARGE: Record<NonNullable<ClientPrevu['sansCharge']>, string> = {
  attribution_vide: 'Attribution vide dans Notion',
  ancien_collaborateur: 'ancien collaborateur dans Notion',
  pas_de_charge_actif: 'personne de Notion sans compte de chargé actif',
  client_a_completer: 'client « à compléter »',
}
const GRAVITE: Record<AnomaliePrevue['gravite'], string> = { bloquante: 'Bloquantes', a_verifier: 'À vérifier', info: 'Pour information' }
const cellule = (t: string) => t.replace(/\|/g, '\\|').replace(/\n/g, ' ')

export function rapportImport(b: BilanImport, { cible, lecture, decisions }: { cible: string; lecture: string; decisions: string | null }): string {
  const l: string[] = []
  const etat = b.applique ? 'écrit dans la base' : b.arrete ? 'arrêté, rien n\'est écrit' : 'simulation, rien n\'est écrit'
  l.push(`# Import de Notion${b.planOperations ? ' (clients et opérations)' : ' (clients)'}, ${etat}`, '')
  l.push(`Base « ${cible} », lecture de Notion du ${lecture}, ${decisions ? `décisions : ${decisions}` : 'sans decisions.csv (choix par défaut)'}.`, '')
  l.push('La recette fait foi : une colonne corrigée dans Studio garde la correction, les autres suivent Notion (corrections.md donne le détail).', '')
  l.push('## Bilan', '', '| | Créés | Modifiés | Inchangés | Reliés à Studio | Avec des corrections de Studio | Changés des deux côtés |', '|---|---|---|---|---|---|---|')
  const ligne = (nom: string, c: Compteurs) => `| ${nom} | ${c.crees} | ${c.modifies} | ${c.inchanges} | ${c.relies} | ${c.corriges} | ${c.conflits} |`
  l.push(ligne('Clients', b.clients), ligne('Personnes', b.contacts))
  if (b.planOperations) l.push(ligne('Opérations', b.operations))
  l.push('', `Villes recherchées : ${b.villes.ajoutees} ajoutées, ${b.villes.retirees} retirées. Correspondances écrites : ${b.correspondances}.`)
  if (b.planOperations) {
    l.push(`Intervenants : ${b.intervenants.ajoutes} ajoutés ou changés de rôle, ${b.intervenants.retires} retirés (le référent est ajouté par la base). Événements « Repris de Notion » : ${b.evenements.crees} créés, ${b.evenements.modifies} mis à jour, ${b.evenements.retires} retirés.`)
  }
  const h = b.horsNotion
  l.push(`Pages qui ne sont plus dans Notion : ${h.clientsRetires} client(s) et ${h.operationsRetirees} opération(s) retirés (intacts dans Studio), ${h.clientsGardes} client(s) et ${h.operationsGardees} opération(s) gardés (modifiés dans Studio, à vérifier).`)
  if (b.depart.studio || b.depart.lecture || b.depart.introuvables) {
    l.push(`Valeurs de départ (correspondances d'avant la fusion à trois) : ${b.depart.studio} prises dans Studio (ligne inchangée depuis l'import), ${b.depart.lecture} dans une lecture précédente, ${b.depart.introuvables} introuvables (Studio gardé pour toute colonne différente de Notion).`)
  }
  const lignesCorrigees = new Set(b.corrections.map((c) => `${c.table}:${c.id}`)).size
  l.push(`Corrections de Studio gardées : ${b.corrections.length} colonne(s) sur ${lignesCorrigees} ligne(s), dont ${b.corrections.filter((c) => c.issue === 'les_deux').length} changée(s) des deux côtés.`)
  l.push('')
  if (b.controles.length) {
    l.push('## Contrôles', '', '| Contrôle | Attendu | Trouvé | |', '|---|---|---|---|')
    for (const c of b.controles) l.push(`| ${c.nom} | ${c.attendu} | ${c.trouve} | ${c.ok ? 'ok' : '**écart**'} |`)
    l.push('')
  }
  const clients = b.plan?.clients ?? []
  if (clients.length) {
    const statuts = ['libre', 'sous_proposition', 'standby', 'off', 'termine'].map((s) => `${s} ${clients.filter((c) => c.client.statut === s).length}`)
    l.push('## Clients', '', `${clients.length} clients dans Notion, dont ${clients.filter((c) => c.client.a_completer).length} « à compléter ». Statuts dans Notion : ${statuts.join(', ')}.`, '')
    const sans = clients.filter((c) => c.sansCharge)
    l.push(`### Sans chargé dans Notion (liste « à attribuer ») : ${sans.length}`, '')
    for (const [motif, libelle] of Object.entries(SANS_CHARGE)) {
      const liste = sans.filter((c) => c.sansCharge === motif)
      if (liste.length) l.push(`- ${libelle} (${liste.length}) : ${liste.map((c) => c.client.nom).join(', ')}`)
    }
    l.push('', `### Clients « à compléter » dans Notion : ${clients.filter((c) => c.client.a_completer).length}`, '')
    for (const c of clients.filter((x) => x.client.a_completer)) l.push(`- ${c.client.nom} (${c.pages.length} opération${c.pages.length > 1 ? 's' : ''})`)
    l.push('')
  }
  const po = b.planOperations
  if (po) {
    const enCours = po.operations.filter((o) => o.operation.statut === 'en_cours' || o.operation.statut === 'standby').length
    l.push('## Opérations', '', `${po.operations.length} opérations dans Notion, dont ${enCours} en cours ou en standby. Interactions client reprises : ${po.interactions.length}.`, '')
    l.push('| Étape / statut (Notion) | Opérations |', '|---|---|')
    for (const [k, n] of Object.entries(po.croise).sort()) l.push(`| ${k.replace('/', ' / ')} | ${n} |`)
    l.push('')
    const parDefaut = b.anomalies.filter((a) => a.code === 'referent_par_defaut').length
    if (parDefaut) l.push(`Référent par défaut (direction, à réattribuer) : ${parDefaut} opération${parDefaut > 1 ? 's' : ''}.`)
    l.push(`Fichiers listés dans ces pages : ${po.fichiersNonRepris}, repris à part (fichiers.ts).`)
    if (po.interactionsEcartees.length) {
      l.push(`Interactions non reprises : ${po.interactionsEcartees.map((i) => `${i.titre || i.page_id} (${i.motif === 'sans_client' ? 'sans client' : 'client non repris'})`).join(', ')}.`)
    }
    l.push('')
  }
  l.push('## Anomalies', '')
  if (!b.anomalies.length) l.push('Aucune.')
  for (const g of ['bloquante', 'a_verifier', 'info'] as const) {
    const liste = b.anomalies.filter((a) => a.gravite === g)
    if (!liste.length) continue
    l.push(`### ${GRAVITE[g]} : ${liste.length}`, '', '| Code | Message |', '|---|---|')
    for (const a of liste) l.push(`| ${a.code} | ${cellule(a.message)} |`)
    l.push('')
  }
  return l.join('\n') + '\n'
}

const LIBELLES_COLONNES: Record<string, string> = {
  type_client: 'Type', nom: 'Nom', statut: 'Statut', charge_id: 'Chargé ou référent', date_signature_contrat: 'Signature du contrat',
  budget: 'Budget', exploitations_recherchees: 'Exploitations', ville_indifferente: 'Ville indifférente', villes_hors_catalogue: 'Villes hors catalogue',
  notes: 'Notes', origine: 'Origine', a_completer: 'À compléter', villes: 'Villes recherchées', prenom: 'Prénom', email: 'Mail',
  telephone: 'Téléphone', est_principal: 'Personne principale', client_id: 'Client', adresse: 'Adresse', ville_id: 'Ville', ville_autre: 'Ville (hors catalogue)',
  type_bien: 'Type de bien', nature: 'Nature', projet_supp: 'Projet supp.', etape: 'Étape', motif_abandon: 'Motif d\'abandon',
  date_offre_validee: 'Offre validée', date_compromis: 'Compromis', date_limite_pret: 'Limite de prêt', date_acte_prevue: 'Acte prévu', date_acte: 'Acte',
  prix_affiche: 'Prix affiché', prix_achat: 'Prix d\'achat', budget_travaux: 'Budget travaux', budget_decoration: 'Budget déco',
  honoraires_achat_factures: 'Honoraires achat', intervenants: 'Intervenants',
}
const ISSUES: Record<Correction['issue'], string> = {
  studio: 'corrigé dans Studio', les_deux: '**changé des deux côtés**', sans_base: 'valeur importée inconnue',
}

/** Rapport des corrections faites dans Studio (noms de clients : dossier de la lecture, ignoré par git). */
export function rapportCorrections(b: BilanImport, { cible, lecture }: { cible: string; lecture: string }): string {
  const { comptes, villes, clients } = b.libelles
  const valeur = (champ: string, v: unknown): string => {
    if (v === null || v === undefined || (Array.isArray(v) && !v.length) || v === '') return '(vide)'
    if (champ === 'charge_id') return comptes[String(v)] ?? String(v)
    if (champ === 'client_id') return clients[String(v)] ?? 'client créé par cet import'
    if (champ === 'ville_id') return villes[String(v)] ?? String(v)
    if (champ === 'villes') return (v as string[]).map((x) => villes[x] ?? x).join(', ')
    if (champ === 'intervenants') return (v as string[]).map((x) => { const [u, role] = x.split(':'); return `${comptes[u] ?? u} (${role})` }).join(', ')
    if (typeof v === 'boolean') return v ? 'oui' : 'non'
    if (Array.isArray(v)) return v.join(', ')
    return cellule(String(v)).slice(0, 200)
  }
  const l: string[] = [`# Corrections faites dans Studio (base « ${cible} », lecture de Notion du ${lecture})`, '']
  l.push('Colonnes où Studio garde une autre valeur que Notion. « Corrigé dans Studio » : Notion n\'a pas changé depuis le dernier import, la correction reste. « Changé des deux côtés » : Notion a aussi changé, Studio est gardé (à vérifier). « Valeur importée inconnue » : ligne d\'avant la fusion à trois dont on ne retrouve pas la valeur importée, ou ligne créée dans Studio et reliée à Notion ; Studio est gardé. Auteur : dernier connu par le fil, sinon dernière modification de la ligne (aucun pour les personnes).', '')
  if (!b.corrections.length) { l.push('Aucune.'); return l.join('\n') + '\n' }
  const titres: Record<Correction['table'], string> = { clients: 'Clients', contacts: 'Personnes', operations: 'Opérations' }
  for (const t of ['clients', 'contacts', 'operations'] as const) {
    const liste = b.corrections.filter((c) => c.table === t)
    if (!liste.length) continue
    l.push(`## ${titres[t]} : ${liste.length} colonne(s) sur ${new Set(liste.map((c) => c.id)).size} ligne(s)`, '', '| Ligne | Colonne | Studio (gardé) | Notion | Issue | Auteur |', '|---|---|---|---|---|---|')
    for (const c of [...liste].sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr') || a.champ.localeCompare(b.champ))) {
      l.push(`| ${cellule(c.libelle)}${c.creeDansStudio ? ' (créé dans Studio)' : ''} | ${LIBELLES_COLONNES[c.champ] ?? c.champ} | ${valeur(c.champ, c.studio)} | ${valeur(c.champ, c.notion)} | ${ISSUES[c.issue]} | ${c.auteur ?? ''} |`)
    }
    l.push('')
  }
  const parAuteur = new Map<string, number>()
  for (const c of b.corrections) parAuteur.set(c.auteur ?? 'inconnu', (parAuteur.get(c.auteur ?? 'inconnu') ?? 0) + 1)
  l.push('## Par auteur', '', '| Auteur | Colonnes |', '|---|---|')
  for (const [a, n] of [...parAuteur].sort((x, y) => y[1] - x[1])) l.push(`| ${a} | ${n} |`)
  return l.join('\n') + '\n'
}

// ─── Commande ─────────────────────────────────────────────────────────────────────────────────────────────────

async function principal() {
  const args = process.argv.slice(2)
  let dossier: string | null = null
  let fichierDecisions: string | null = null
  let sansDecisions = false
  let fichierMembres = join(DONNEES, 'membres.json')
  let cible: string | null = null
  let appliquer = false
  let clientsSeuls = false
  let chargeACompleter: OptionsPlan['chargeDesClientsACompleter'] = 'operation_recente'
  const precedentes: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--decisions') fichierDecisions = args[++i] ?? null
    else if (a === '--sans-decisions') sansDecisions = true
    else if (a === '--membres') fichierMembres = args[++i] ?? fichierMembres
    else if (a === '--cible') cible = args[++i] ?? null
    else if (a === '--appliquer') appliquer = true
    else if (a === '--clients-seuls') clientsSeuls = true
    else if (a === '--lectures-precedentes') precedentes.push(...(args[++i] ?? '').split(',').filter(Boolean))
    else if (a === '--charge-a-completer') {
      const v = args[++i]
      if (v !== 'operation_recente' && v !== 'aucun') { console.error('--charge-a-completer : operation_recente ou aucun'); process.exit(2) }
      chargeACompleter = v
    } else if (a.startsWith('--')) { console.error(`Option inconnue : ${a} (voir l'en-tête du script)`); process.exit(2) }
    else dossier = a
  }
  if (cible !== 'recette') {
    console.error(cible === 'production'
      ? 'Import en production refusé : la production est remplie par la copie de la recette (copier-vers-production.ts), jamais depuis Notion.'
      : 'Préciser la base visée : --cible recette')
    process.exit(2)
  }
  chargerEnv()
  const url = variable('DATABASE_URL', 'connexion Postgres de la base visée, dans .env.local')
  const souci = connexionSuspecte(url, PROJETS[cible])
  if (souci) { console.error(`DATABASE_URL (« ${cible} ») : ${souci}. Import refusé.`); process.exit(2) }
  dossier ??= derniereLecture()
  if (!dossier || !existsSync(join(dossier, 'pages.jsonl'))) { console.error('Aucune lecture : donner le dossier d\'une lecture enregistrée.'); process.exit(2) }
  if (sansDecisions) fichierDecisions = null
  else {
    const trouvees = fichierDecisions ? { fichier: fichierDecisions, autreLecture: null } : trouverDecisions(dossier)
    if (!trouvees) {
      console.error('Aucun decisions.csv, ni dans cette lecture ni dans une autre : l\'import oublierait ce que Lucas et Alvin ont tranché. Le reprendre de SharePoint (--decisions <fichier>), ou --sans-decisions pour une toute première lecture.')
      process.exit(2)
    }
    if (trouvees.autreLecture) console.log(`Décisions reprises de la lecture ${trouvees.autreLecture}.`)
    fichierDecisions = trouvees.fichier
    // La lecture garde les décisions qui l'ont planifiée : elle peut alors servir de lecture précédente
    const sien = join(dossier, 'decisions.csv')
    if (!existsSync(sien)) copyFileSync(fichierDecisions, sien)
  }
  if (!existsSync(fichierMembres)) { console.error(`membres.json introuvable : ${fichierMembres} (voir l'en-tête de membres.ts)`); process.exit(2) }
  const lecturesPrecedentes: LecturePrecedente[] = []
  for (const d of precedentes) {
    if (!existsSync(join(d, 'pages.jsonl'))) { console.error(`Lecture précédente introuvable : ${d}`); process.exit(2) }
    const fd = join(d, 'decisions.csv')
    lecturesPrecedentes.push({ nom: relative(RACINE, d), pages: lireJsonl<PageLue>(join(d, 'pages.jsonl')), decisions: existsSync(fd) ? lireDecisions(readFileSync(fd, 'utf8')) : [] })
  }

  const pages = lireJsonl<PageLue>(join(dossier, 'pages.jsonl'))
  const lecture = lireJson<{ debut: string }>(join(dossier, 'lecture.json')).debut.slice(0, 10)
  const decisions = fichierDecisions ? lireDecisions(readFileSync(fichierDecisions, 'utf8')) : []
  const r = rapprocher(pages, decisions)
  const membres = lireMembres(readFileSync(fichierMembres, 'utf8'))
  const b = await importerClients(url, {
    pages, rapprochement: r, membres, cible, options: { chargeDesClientsACompleter: chargeACompleter }, appliquer, decisions, avecOperations: !clientsSeuls,
    lecturesPrecedentes,
  })

  const nomDecisions = fichierDecisions ? relative(dossier, fichierDecisions) || fichierDecisions : null
  writeFileSync(join(dossier, 'import.md'), rapportImport(b, { cible, lecture, decisions: nomDecisions }), 'utf8')
  writeFileSync(join(dossier, 'corrections.md'), rapportCorrections(b, { cible, lecture }), 'utf8')
  ecrireJson(join(dossier, 'import.json'), {
    ...b,
    plan: b.plan?.clients.map((c) => ({ dossier: c.dossier, client: b.clientsDesDossiers[c.dossier] ?? null, pages: c.pages })) ?? null,
    planOperations: b.planOperations ? { croise: b.planOperations.croise, sommes: b.planOperations.sommes, operations: b.planOperations.operations.map((o) => ({ page_id: o.page_id, dossier: o.dossier })) } : null,
  })

  const etat = b.applique ? 'Import écrit dans la base' : b.arrete ? 'Import arrêté, rien n\'est écrit' : 'Simulation, rien n\'est écrit'
  const compte = (c: Compteurs) => `${c.crees} créés, ${c.modifies} modifiés, ${c.inchanges} inchangés, ${c.relies} reliés à Studio ; ${c.corriges} avec des corrections de Studio, dont ${c.conflits} changés des deux côtés`
  console.log(`${etat} (« ${cible} », lecture du ${lecture}, ${decisions.length} décision(s), ${lecturesPrecedentes.length} lecture(s) précédente(s)).`)
  console.log(`Clients : ${compte(b.clients)}`)
  console.log(`Personnes : ${compte(b.contacts)}`)
  console.log(`Villes recherchées : ${b.villes.ajoutees} ajoutées, ${b.villes.retirees} retirées ; correspondances écrites : ${b.correspondances}`)
  if (b.planOperations) {
    console.log(`Opérations : ${compte(b.operations)}`)
    console.log(`Intervenants : ${b.intervenants.ajoutes} ajoutés ou changés, ${b.intervenants.retires} retirés ; événements « Repris de Notion » : ${b.evenements.crees} créés, ${b.evenements.modifies} mis à jour, ${b.evenements.retires} retirés`)
  }
  const h = b.horsNotion
  console.log(`Plus dans Notion : ${h.clientsRetires} client(s) et ${h.operationsRetirees} opération(s) retirés, ${h.clientsGardes} client(s) et ${h.operationsGardees} opération(s) gardés`)
  console.log(`Valeurs de départ : ${b.depart.studio} depuis Studio, ${b.depart.lecture} depuis une lecture précédente, ${b.depart.introuvables} introuvables`)
  console.log(`Corrections de Studio gardées : ${b.corrections.length} colonne(s), dont ${b.corrections.filter((c) => c.issue === 'les_deux').length} changée(s) des deux côtés`)
  const parGravite = (g: AnomaliePrevue['gravite']) => b.anomalies.filter((a) => a.gravite === g).length
  console.log(`Anomalies : ${parGravite('bloquante')} bloquantes, ${parGravite('a_verifier')} à vérifier, ${parGravite('info')} pour information`)
  for (const c of b.controles) if (!c.ok) console.log(`Contrôle en écart : ${c.nom} (attendu ${c.attendu}, trouvé ${c.trouve})`)
  for (const a of b.anomalies.filter((x) => x.gravite === 'bloquante').slice(0, 10)) console.log(`Bloquante : ${a.code}`)
  console.log(`Rapports : ${relative(RACINE, join(dossier, 'import.md'))}, ${relative(RACINE, join(dossier, 'corrections.md'))}`)
  if (b.arrete) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
