// Import de Notion dans Studio (spécification v2, section 10), depuis une lecture enregistrée dans
// reprise.notion_brut, le rapprochement et ses décisions :
//   - reprise à blanc n°1 : clients, personnes (contacts) et villes recherchées ;
//   - reprise à blanc n°2 : opérations, intervenants, et un événement « Repris de Notion » par opération et par
//     interaction client dans le fil.
// Rien d'autre : ni fichier (répétition générale), ni tâche, notification ou mail (mode reprise, contrôlé).
//
//   npx tsx scripts/reprise-notion/importer.ts --cible recette                    simulation, dernière lecture
//   npx tsx scripts/reprise-notion/importer.ts <dossier de lecture> --cible recette
//   npx tsx scripts/reprise-notion/importer.ts ... --appliquer                    écrit pour de vrai
//   options : --decisions <decisions.csv>  (défaut : decisions.csv du dossier de la lecture)
//             --membres <membres.json>     (défaut : scripts/reprise-notion/donnees/membres.json)
//             --charge-a-completer operation_recente | aucun   (défaut : operation_recente)
//             --clients-seuls              (sans les opérations : reprise à blanc n°1)
//
// Une seule transaction : un contrôle qui échoue annule tout. Sans --appliquer, tout est écrit puis annulé, et le
// rapport dit ce qui aurait été fait. Rejouable : chaque page pointe vers son client dans reprise.correspondances,
// avec l'empreinte des colonnes écrites ; un second passage sur les mêmes données ne change rien, et une ligne
// modifiée dans Studio depuis le passage précédent n'est jamais écrasée (anomalie « conflit »).
// Rapport dans le dossier de la lecture (ignoré par git : noms de clients) : import.md et import.json.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import postgres from 'postgres'
import { BASES, type CodeBase } from './bases'
import { canonique, chargerEnv, derniereLecture, DONNEES, ecrireJson, lireJson, lireJsonl, RACINE, sha256, variable } from './commun'
import { planifierClients, type AnomaliePrevue, type ClientPrevu, type LigneClient, type LigneContact, type OptionsPlan, type PlanClients } from './import-clients'
import { COLONNES_SOMMEES, planifierOperations, type LigneOperation, type OperationPrevue, type PlanOperations } from './import-operations'
import { lireMembres, resoudreMembres, type Membres } from './membres'
import type { PageLue } from './pages'
import { BASES_RAPPROCHEES, lireDecisions, rapprocher, type Decision, type Rapprochement } from './rapprochement'
import type { CompteStudio, VilleCatalogue } from './regles'

/** Projets Supabase : la base visée doit correspondre à --cible. */
export const PROJETS: Record<string, string> = { recette: 'buxmelcpkbtecpautiwp', production: 'atgedsxwrbatrntupuwe' }

/** Étiquette des anomalies écrites par cet import (reprise.anomalies.donnees.etape), remplacées à chaque passage. */
export const ETAPE = 'import'
/** Étiquettes des passages précédents, remplacées elles aussi. */
const ETAPES_REMPLACEES = [ETAPE, 'import_clients']

export interface Compteurs { crees: number; modifies: number; inchanges: number; conflits: number }
export interface ControleImport { nom: string; attendu: number; trouve: number; ok: boolean }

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
  /** Client Studio de chaque dossier (créé, modifié, inchangé ou en conflit). */
  clientsDesDossiers: Record<string, string>
  operations: Compteurs
  intervenants: { ajoutes: number; retires: number }
  evenements: { crees: number; modifies: number }
  planOperations: PlanOperations | null
}

// ─── Empreintes : une seule normalisation, pour les valeurs prévues comme pour celles relues en base ─────────────

type ColonnesClient = Omit<LigneClient, 'created_at'>
const deux = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v).toFixed(2))

export function empreinteClient(c: ColonnesClient, villes: string[]): string {
  return sha256(canonique({
    type_client: c.type_client, nom: c.nom, statut: c.statut, charge_id: c.charge_id ?? null,
    date_signature_contrat: c.date_signature_contrat ?? null, budget: deux(c.budget),
    exploitations_recherchees: [...(c.exploitations_recherchees ?? [])].sort(), ville_indifferente: c.ville_indifferente,
    villes_hors_catalogue: [...(c.villes_hors_catalogue ?? [])].sort(), notes: c.notes ?? null, origine: c.origine,
    a_completer: c.a_completer, notion_id: c.notion_id ?? null, import_notion: c.import_notion ?? null,
    villes: [...villes].sort(),
  }))
}

export function empreinteContact(k: LigneContact): string {
  return sha256(canonique({ prenom: k.prenom ?? null, nom: k.nom ?? null, email: k.email ?? null, telephone: k.telephone ?? null, est_principal: k.est_principal }))
}

type Montant = number | string | null
type ColonnesOperation = Omit<LigneOperation, 'created_at' | 'prix_affiche' | 'prix_achat' | 'budget_travaux' | 'budget_decoration' | 'honoraires_achat_factures'> & {
  prix_affiche: Montant; prix_achat: Montant; budget_travaux: Montant; budget_decoration: Montant; honoraires_achat_factures: Montant
}

/** Empreinte d'une opération : colonnes écrites, client et intervenants (« user:role », référent exclu). */
export function empreinteOperation(o: ColonnesOperation, clientId: string, intervenants: string[]): string {
  return sha256(canonique({
    client_id: clientId, adresse: o.adresse, ville_id: o.ville_id ?? null, ville_autre: o.ville_autre ?? null, type_bien: o.type_bien ?? null,
    nature: o.nature, projet_supp: o.projet_supp, etape: o.etape, statut: o.statut, motif_abandon: o.motif_abandon ?? null,
    charge_id: o.charge_id ?? null, charge_historique: o.charge_historique ?? null, intervenants_historiques: [...(o.intervenants_historiques ?? [])],
    date_offre_validee: o.date_offre_validee ?? null, date_compromis: o.date_compromis ?? null, date_limite_pret: o.date_limite_pret ?? null,
    date_acte_prevue: o.date_acte_prevue ?? null, date_acte: o.date_acte ?? null,
    prix_affiche: deux(o.prix_affiche), prix_achat: deux(o.prix_achat), budget_travaux: deux(o.budget_travaux),
    budget_decoration: deux(o.budget_decoration), honoraires_achat_factures: deux(o.honoraires_achat_factures),
    notion_id: o.notion_id, import_notion: o.import_notion ?? null, intervenants: [...intervenants].sort(),
  }))
}
const intervenantsDuPlan = (o: OperationPrevue) => o.intervenants.map((i) => `${i.user_id}:${i.role}`)

interface OperationEnBase extends ColonnesOperation { id: string; client_id: string; intervenants: string[] }

const colonnesOperation = (tx: postgres.TransactionSql, ids: string[]) => tx<OperationEnBase[]>`
  select o.id::text, o.client_id::text, o.adresse, o.ville_id::text, o.ville_autre, o.type_bien, o.nature, o.projet_supp, o.etape,
         o.statut, o.motif_abandon, o.charge_id::text, o.charge_historique, o.intervenants_historiques,
         o.date_offre_validee::text, o.date_compromis::text, o.date_limite_pret::text, o.date_acte_prevue::text, o.date_acte::text,
         o.prix_affiche::text as prix_affiche, o.prix_achat::text as prix_achat, o.budget_travaux::text as budget_travaux,
         o.budget_decoration::text as budget_decoration, o.honoraires_achat_factures::text as honoraires_achat_factures,
         o.notion_id, o.import_notion,
         coalesce((select pg_catalog.array_agg(m.user_id::text || ':' || m.role order by m.user_id::text)
                     from public.operation_membres m where m.operation_id = o.id and m.role <> 'charge'), '{}') as intervenants
    from public.operations o where o.id = any(${ids}::uuid[])`

/** Jour de Paris (AAAA-MM-JJ). */
export const jourDeParis = (date = new Date()) =>
  new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

interface ClientEnBase extends ColonnesClient { id: string; villes: string[] }
interface ContactEnBase extends LigneContact { id: string; client_id: string }

const colonnesClient = (tx: postgres.TransactionSql, ids: string[]) => tx<ClientEnBase[]>`
  select c.id::text, c.type_client, c.nom, c.statut, c.charge_id::text, c.date_signature_contrat::text,
         c.budget::text as budget, c.exploitations_recherchees, c.ville_indifferente, c.villes_hors_catalogue, c.notes,
         c.origine, c.a_completer, c.notion_id, c.import_notion,
         coalesce((select pg_catalog.array_agg(cv.ville_id::text order by cv.ville_id::text)
                     from public.client_villes cv where cv.client_id = c.id), '{}') as villes
    from public.clients c where c.id = any(${ids}::uuid[])`

const colonnesContact = (tx: postgres.TransactionSql, ids: string[]) => tx<ContactEnBase[]>`
  select id::text, client_id::text, prenom, nom, email, telephone, est_principal
    from public.contacts where id = any(${ids}::uuid[])`

class Annulation extends Error {}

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
}): Promise<BilanImport> {
  const { pages, rapprochement: r, membres, cible, options, appliquer } = entree
  const bilan: BilanImport = {
    applique: false, arrete: false,
    clients: { crees: 0, modifies: 0, inchanges: 0, conflits: 0 },
    contacts: { crees: 0, modifies: 0, inchanges: 0, conflits: 0 },
    villes: { ajoutees: 0, retirees: 0 }, correspondances: 0, controles: [], anomalies: [], plan: null, clientsDesDossiers: {},
    operations: { crees: 0, modifies: 0, inchanges: 0, conflits: 0 }, intervenants: { ajoutes: 0, retires: 0 },
    evenements: { crees: 0, modifies: 0 }, planOperations: null,
  }
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-import' } })
  const bloquer = () => bilan.anomalies.some((a) => a.gravite === 'bloquante')
  try {
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`   // coupe événements, tâches, notifications et mails
      await tx`set local lock_timeout = '5s'`
      await tx`set local statement_timeout = '120s'`

      // 1. Comptes et catalogue de la base visée, puis le plan
      const comptes = await tx<CompteStudio[]>`select id::text, email, actif, coalesce(fonctions, '{}') as fonctions, full_name as nom from public.users`
      const catalogue = await tx<VilleCatalogue[]>`select id::text, slug, nom from public.villes`
      const { personnes, problemes } = resoudreMembres(membres, cible, comptes)
      for (const p of problemes) bilan.anomalies.push({ base: null, page_id: null, gravite: 'bloquante', code: p.code, message: p.message, donnees: { personne: p.notionId } })
      const plan = planifierClients(r, pages, personnes, catalogue, options)
      bilan.plan = plan
      bilan.anomalies.push(...plan.anomalies)
      const planOps = entree.avecOperations
        ? planifierOperations(r, pages, personnes, catalogue, entree.decisions ?? [], {
          jour: entree.jour ?? jourDeParis(),
          exploitationsDuDossier: new Map(plan.clients.map((c) => [c.dossier, c.client.exploitations_recherchees])),
        })
        : null
      bilan.planOperations = planOps
      if (planOps) bilan.anomalies.push(...planOps.anomalies)
      for (const c of r.controles) {
        if (c.ecart !== 0) bilan.anomalies.push({ base: null, page_id: null, gravite: 'bloquante', code: 'rapprochement_incomplet', message: `${c.base} : ${c.pages} pages, ${c.rattachees} rattachées, ${c.ecartees} écartées` })
      }

      // 2. La lecture doit être celle que la base garde (reprise.notion_brut), page par page
      const lecture = new Map(pages.map((p) => [`${p.base}:${p.page_id}`, p.empreinte]))
      const enBase = new Map((await tx<{ base: string; page_id: string; empreinte: string }[]>`
        select base, page_id::text, empreinte from reprise.notion_brut`).map((l) => [`${l.base}:${l.page_id}`, l.empreinte]))
      for (const c of plan.clients) {
        for (const p of c.pages) {
          const k = `${p.base}:${p.page_id}`
          if (!enBase.has(k)) bilan.anomalies.push({ ...p, gravite: 'bloquante', code: 'page_non_enregistree', message: 'Page absente de reprise.notion_brut : enregistrer la lecture (lire.ts) avant l\'import' })
          else if (enBase.get(k) !== lecture.get(k)) bilan.anomalies.push({ ...p, gravite: 'bloquante', code: 'lecture_differente', message: 'La base garde une autre version de cette page : importer depuis la lecture enregistrée' })
        }
      }
      for (const i of planOps?.interactions ?? []) {
        const k = `interactions:${i.page_id}`
        if (enBase.get(k) !== lecture.get(k)) bilan.anomalies.push({ base: 'interactions', page_id: i.page_id, gravite: 'bloquante', code: enBase.has(k) ? 'lecture_differente' : 'page_non_enregistree', message: 'Interaction absente de reprise.notion_brut ou dans une autre version : importer depuis la lecture enregistrée' })
      }
      if (bloquer()) throw new Annulation()

      // 3. Correspondances existantes : un dossier → un client au plus, un client → un dossier au plus
      const corresp = await tx<{ base: string; page_id: string; rang: number; table_cible: string; cible_id: string; empreinte: string }[]>`
        select base, page_id::text, rang, table_cible, cible_id, empreinte from reprise.correspondances
         where table_cible in ('clients', 'contacts')`
      const clientDeLaPage = new Map(corresp.filter((c) => c.table_cible === 'clients').map((c) => [`${c.base}:${c.page_id}`, c]))
      const pagesDuPlan = new Set(plan.clients.flatMap((c) => c.pages.map((p) => `${p.base}:${p.page_id}`)))
      const dossiersDuClient = new Map<string, string[]>()
      const existantDuDossier = new Map<string, string>()
      for (const c of plan.clients) {
        const ids = [...new Set(c.pages.map((p) => clientDeLaPage.get(`${p.base}:${p.page_id}`)?.cible_id).filter((x): x is string => !!x))]
        if (ids.length > 1) bilan.anomalies.push({ ...c.principale, gravite: 'bloquante', code: 'dossier_sur_plusieurs_clients', message: `Les pages de « ${c.client.nom} » pointent vers ${ids.length} clients déjà importés (fusion décidée après un import) : retirer l'import puis le relancer` })
        if (ids.length === 1) {
          existantDuDossier.set(c.dossier, ids[0])
          dossiersDuClient.set(ids[0], [...(dossiersDuClient.get(ids[0]) ?? []), c.client.nom])
        }
      }
      for (const [id, noms] of dossiersDuClient) {
        if (noms.length > 1) bilan.anomalies.push({ base: null, page_id: null, gravite: 'bloquante', code: 'client_sur_plusieurs_dossiers', message: `Un client importé correspond maintenant à ${noms.length} dossiers (${noms.join(', ')}) : retirer l'import puis le relancer`, donnees: { client: id } })
      }
      for (const c of plan.clients) {
        const id = existantDuDossier.get(c.dossier)
        if (id && clientDeLaPage.get(`${c.principale.base}:${c.principale.page_id}`)?.cible_id !== id) {
          bilan.anomalies.push({ ...c.principale, gravite: 'bloquante', code: 'page_principale_changee', message: `La page principale de « ${c.client.nom} » a changé depuis l'import (ses personnes y sont rattachées) : retirer l'import puis le relancer` })
        }
      }
      for (const [k, c] of clientDeLaPage) {
        if (!pagesDuPlan.has(k)) bilan.anomalies.push({ base: c.base as CodeBase, page_id: c.page_id, gravite: 'bloquante', code: 'page_importee_hors_dossier', message: 'Page déjà importée, écartée ou rattachée ailleurs depuis : retirer l\'import puis le relancer', donnees: { client: c.cible_id } })
      }
      if (bloquer()) throw new Annulation()

      // 4. Clients : créés, modifiés, inchangés, ou en conflit (modifiés dans Studio depuis le dernier import)
      const existants = new Map((await colonnesClient(tx, [...existantDuDossier.values()])).map((l) => [l.id, l]))
      const nouveaux: ClientPrevu[] = []
      const aModifier: ClientPrevu[] = []
      const enConflit = new Map<string, string>()   // dossier → empreinte de référence, gardée telle quelle
      const idDuDossier = new Map<string, string>()
      for (const c of plan.clients) {
        const id = existantDuDossier.get(c.dossier)
        if (!id) { idDuDossier.set(c.dossier, randomUUID()); nouveaux.push(c); continue }
        idDuDossier.set(c.dossier, id)
        const ligne = existants.get(id)
        if (!ligne) { bilan.anomalies.push({ ...c.principale, gravite: 'bloquante', code: 'client_disparu', message: `Client importé introuvable dans la base : ${c.client.nom}` }); continue }
        const reference = c.pages.map((p) => clientDeLaPage.get(`${p.base}:${p.page_id}`)).find((x) => x)!.empreinte
        if (empreinteClient(ligne, ligne.villes) !== reference) {
          enConflit.set(c.dossier, reference)
          bilan.clients.conflits++
          bilan.anomalies.push({ ...c.principale, gravite: 'a_verifier', code: 'conflit', message: `Client modifié dans Studio depuis le dernier import, laissé tel quel : ${c.client.nom}`, donnees: { client: id } })
          continue
        }
        if (empreinteClient(c.client, c.villes) === reference) bilan.clients.inchanges++
        else { aModifier.push(c); bilan.clients.modifies++ }
      }
      if (bloquer()) throw new Annulation()
      bilan.clients.crees = nouveaux.length
      for (const [d, id] of idDuDossier) bilan.clientsDesDossiers[d] = id

      const compterEffets = async () => (await tx<{ activites: number; taches: number; notifications: number; emails: number }[]>`
        select (select count(*) from public.activites where evenement is distinct from 'import_notion')::int as activites,
               (select count(*) from public.taches)::int as taches,
               (select count(*) from public.notifications)::int as notifications, (select count(*) from public.emails)::int as emails`)[0]
      const avant = await compterEffets()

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
      for (const c of aModifier) {
        const l = c.client
        await tx`
          update public.clients set type_client = ${l.type_client}, nom = ${l.nom}, statut = ${l.statut},
                 charge_id = ${l.charge_id}::uuid, date_signature_contrat = ${l.date_signature_contrat}::date,
                 budget = ${l.budget}::numeric, exploitations_recherchees = ${l.exploitations_recherchees}::text[],
                 ville_indifferente = ${l.ville_indifferente}, villes_hors_catalogue = ${l.villes_hors_catalogue}::text[],
                 notes = ${l.notes}, origine = ${l.origine}, a_completer = ${l.a_completer}, notion_id = ${l.notion_id},
                 import_notion = ${tx.json(l.import_notion as postgres.JSONValue)}::jsonb
           where id = ${idDuDossier.get(c.dossier)!}::uuid`
      }

      // Villes recherchées : celles du plan, ni plus ni moins (clients créés ou modifiés)
      const villesVoulues = [...nouveaux, ...aModifier].flatMap((c) => c.villes.map((v) => ({ client_id: idDuDossier.get(c.dossier)!, ville_id: v })))
      const modifies = aModifier.map((c) => idDuDossier.get(c.dossier)!)
      if (modifies.length) {
        const retirees = await tx`
          delete from public.client_villes cv where cv.client_id = any(${modifies}::uuid[])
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

      // 5. Personnes : une correspondance par personne (page principale, rang = place de la personne)
      const actifs = plan.clients.filter((c) => !enConflit.has(c.dossier))
      const contactDe = new Map(corresp.filter((c) => c.table_cible === 'contacts').map((c) => [`${c.base}:${c.page_id}:${c.rang}`, c]))
      const contactsExistants = new Map((await colonnesContact(tx, [...contactDe.values()].map((c) => c.cible_id))).map((l) => [l.id, l]))
      const contactsCrees: (LigneContact & { id: string; client_id: string; created_at: string })[] = []
      const contactsModifies: (LigneContact & { id: string })[] = []
      const idDuContact = new Map<string, string>()   // dossier:rang → contact
      const contactsEnConflit = new Set<string>()
      for (const c of actifs) {
        const clientId = idDuDossier.get(c.dossier)!
        c.contacts.forEach((k, rang) => {
          const cle = `${c.principale.base}:${c.principale.page_id}:${rang}`
          const existante = contactDe.get(cle)
          if (!existante) {
            const id = randomUUID()
            idDuContact.set(`${c.dossier}:${rang}`, id)
            contactsCrees.push({ ...k, id, client_id: clientId, created_at: c.client.created_at })
            return
          }
          idDuContact.set(`${c.dossier}:${rang}`, existante.cible_id)
          const ligne = contactsExistants.get(existante.cible_id)
          if (!ligne || ligne.client_id !== clientId) {
            bilan.anomalies.push({ ...c.principale, gravite: 'bloquante', code: 'contact_disparu', message: `Personne importée introuvable ou rattachée à un autre client : ${k.prenom ?? ''} ${k.nom ?? ''} (${c.client.nom})` })
            return
          }
          if (empreinteContact(ligne) !== existante.empreinte) {
            contactsEnConflit.add(`${c.dossier}:${rang}`)
            bilan.contacts.conflits++
            bilan.anomalies.push({ ...c.principale, gravite: 'a_verifier', code: 'conflit', message: `Personne modifiée dans Studio depuis le dernier import, laissée telle quelle : ${k.prenom ?? ''} ${k.nom ?? ''} (${c.client.nom})` })
            return
          }
          if (empreinteContact(k) === existante.empreinte) bilan.contacts.inchanges++
          else { contactsModifies.push({ ...k, id: existante.cible_id }); bilan.contacts.modifies++ }
        })
        for (const [cle, existante] of contactDe) {
          const [base, page, rang] = cle.split(':')
          if (base === c.principale.base && page === c.principale.page_id && Number(rang) >= c.contacts.length) {
            bilan.anomalies.push({ ...c.principale, gravite: 'a_verifier', code: 'personne_retiree', message: `Personne importée qui n'est plus dans Notion, laissée dans Studio (${c.client.nom})`, donnees: { contact: existante.cible_id } })
          }
        }
      }
      if (bloquer()) throw new Annulation()
      bilan.contacts.crees = contactsCrees.length
      // Une seule personne principale par client à tout moment : les principales en dernier
      for (const k of [...contactsModifies].sort((a, b) => Number(a.est_principal) - Number(b.est_principal))) {
        await tx`update public.contacts set prenom = ${k.prenom}, nom = ${k.nom}, email = ${k.email}, telephone = ${k.telephone},
                   est_principal = ${k.est_principal} where id = ${k.id}::uuid`
      }
      if (contactsCrees.length) {
        await tx`
          insert into public.contacts (id, client_id, prenom, nom, email, telephone, est_principal, created_at)
          select x.id, x.client_id, x.prenom, x.nom, x.email, x.telephone, x.est_principal, x.created_at
            from pg_catalog.jsonb_to_recordset(${tx.json(contactsCrees as unknown as postgres.JSONValue)}::jsonb) as x(
              id uuid, client_id uuid, prenom text, nom text, email text, telephone text, est_principal boolean, created_at timestamptz)`
      }

      // 6. Correspondances, avec l'empreinte des lignes telles que la base les garde
      const relusClients = new Map((await colonnesClient(tx, actifs.map((c) => idDuDossier.get(c.dossier)!))).map((l) => [l.id, l]))
      const relusContacts = new Map((await colonnesContact(tx, [...idDuContact.values()])).map((l) => [l.id, l]))
      const aEcrire: { base: string; page_id: string; rang: number; table_cible: string; cible_id: string; empreinte: string }[] = []
      for (const c of actifs) {
        const id = idDuDossier.get(c.dossier)!
        const ligne = relusClients.get(id)!
        const empreinte = empreinteClient(ligne, ligne.villes)
        for (const p of c.pages) {
          const avantC = clientDeLaPage.get(`${p.base}:${p.page_id}`)
          if (!avantC || avantC.cible_id !== id || avantC.empreinte !== empreinte) aEcrire.push({ base: p.base, page_id: p.page_id, rang: 0, table_cible: 'clients', cible_id: id, empreinte })
        }
        c.contacts.forEach((_k, rang) => {
          if (contactsEnConflit.has(`${c.dossier}:${rang}`)) return
          const idContact = idDuContact.get(`${c.dossier}:${rang}`)!
          const empreinteK = empreinteContact(relusContacts.get(idContact)!)
          const avantK = contactDe.get(`${c.principale.base}:${c.principale.page_id}:${rang}`)
          if (!avantK || avantK.cible_id !== idContact || avantK.empreinte !== empreinteK) {
            aEcrire.push({ base: c.principale.base, page_id: c.principale.page_id, rang, table_cible: 'contacts', cible_id: idContact, empreinte: empreinteK })
          }
        })
      }
      // Client en conflit : rien n'est réécrit, mais une page qui l'a rejoint depuis y est reliée, avec l'empreinte
      // de référence (le conflit reste visible au passage suivant)
      for (const c of plan.clients.filter((x) => enConflit.has(x.dossier))) {
        const id = idDuDossier.get(c.dossier)!
        for (const p of c.pages) {
          if (!clientDeLaPage.has(`${p.base}:${p.page_id}`)) aEcrire.push({ base: p.base, page_id: p.page_id, rang: 0, table_cible: 'clients', cible_id: id, empreinte: enConflit.get(c.dossier)! })
        }
      }
      if (aEcrire.length) {
        await tx`
          insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte)
          select x.base, x.page_id, x.rang, x.table_cible, x.cible_id, x.empreinte
            from pg_catalog.jsonb_to_recordset(${tx.json(aEcrire as unknown as postgres.JSONValue)}::jsonb) as x(
              base text, page_id uuid, rang smallint, table_cible text, cible_id text, empreinte text)
          on conflict (base, page_id, rang, table_cible) do update set
            cible_id = excluded.cible_id, empreinte = excluded.empreinte, importe_le = pg_catalog.now()`
      }
      bilan.correspondances = aEcrire.length

      // 6 bis. Opérations, intervenants et fil (reprise à blanc n°2)
      const opsEnConflit = new Map<string, string>()   // page → empreinte de référence, gardée telle quelle
      const idDeLOperation = new Map<string, string>()
      if (planOps) {
        const corrOps = await tx<{ base: string; page_id: string; table_cible: string; cible_id: string; empreinte: string }[]>`
          select base, page_id::text, table_cible, cible_id, empreinte from reprise.correspondances
           where table_cible in ('operations', 'activites') and rang = 0`
        const opDeLaPage = new Map(corrOps.filter((c) => c.table_cible === 'operations').map((c) => [c.page_id, c]))
        const evDeLaPage = new Map(corrOps.filter((c) => c.table_cible === 'activites').map((c) => [`${c.base}:${c.page_id}`, c]))
        const pagesDuPlanOps = new Set(planOps.operations.map((o) => o.page_id))
        for (const [page, c] of opDeLaPage) {
          if (!pagesDuPlanOps.has(page)) bilan.anomalies.push({ base: 'suivi_projets', page_id: page, gravite: 'bloquante', code: 'operation_importee_hors_plan', message: 'Opération déjà importée, écartée depuis : retirer l\'import puis le relancer', donnees: { operation: c.cible_id } })
        }
        if (bloquer()) throw new Annulation()

        const existantes = new Map((await colonnesOperation(tx, [...opDeLaPage.values()].map((c) => c.cible_id))).map((l) => [l.id, l]))
        const nouvelles: OperationPrevue[] = []
        const aModifierOps: OperationPrevue[] = []
        for (const o of planOps.operations) {
          const clientId = idDuDossier.get(o.dossier)
          if (!clientId) { bilan.anomalies.push({ base: 'suivi_projets', page_id: o.page_id, gravite: 'bloquante', code: 'client_introuvable', message: 'Le client de cette opération n\'est pas dans l\'import' }); continue }
          const c = opDeLaPage.get(o.page_id)
          if (!c) { idDeLOperation.set(o.page_id, randomUUID()); nouvelles.push(o); continue }
          idDeLOperation.set(o.page_id, c.cible_id)
          const ligne = existantes.get(c.cible_id)
          if (!ligne) { bilan.anomalies.push({ base: 'suivi_projets', page_id: o.page_id, gravite: 'bloquante', code: 'operation_disparue', message: `Opération importée introuvable dans la base : ${o.operation.adresse}` }); continue }
          if (empreinteOperation(ligne, ligne.client_id, ligne.intervenants) !== c.empreinte) {
            opsEnConflit.set(o.page_id, c.empreinte)
            bilan.operations.conflits++
            bilan.anomalies.push({ base: 'suivi_projets', page_id: o.page_id, gravite: 'a_verifier', code: 'conflit', message: `Opération modifiée dans Studio depuis le dernier import, laissée telle quelle : ${o.operation.adresse}`, donnees: { operation: c.cible_id } })
            continue
          }
          if (empreinteOperation(o.operation, clientId, intervenantsDuPlan(o)) === c.empreinte) bilan.operations.inchanges++
          else { aModifierOps.push(o); bilan.operations.modifies++ }
        }
        if (bloquer()) throw new Annulation()
        bilan.operations.crees = nouvelles.length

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
        for (const o of aModifierOps) {
          const l = o.operation
          await tx`
            update public.operations set client_id = ${idDuDossier.get(o.dossier)!}::uuid, adresse = ${l.adresse}, ville_id = ${l.ville_id}::uuid,
                   ville_autre = ${l.ville_autre}, type_bien = ${l.type_bien}, nature = ${l.nature}, projet_supp = ${l.projet_supp},
                   etape = ${l.etape}, statut = ${l.statut}, motif_abandon = ${l.motif_abandon}, charge_id = ${l.charge_id}::uuid,
                   charge_historique = ${l.charge_historique}, intervenants_historiques = ${l.intervenants_historiques}::text[],
                   date_offre_validee = ${l.date_offre_validee}::date, date_compromis = ${l.date_compromis}::date,
                   date_limite_pret = ${l.date_limite_pret}::date, date_acte_prevue = ${l.date_acte_prevue}::date, date_acte = ${l.date_acte}::date,
                   prix_affiche = ${l.prix_affiche}::numeric, prix_achat = ${l.prix_achat}::numeric, budget_travaux = ${l.budget_travaux}::numeric,
                   budget_decoration = ${l.budget_decoration}::numeric, honoraires_achat_factures = ${l.honoraires_achat_factures}::numeric,
                   notion_id = ${l.notion_id}, import_notion = ${tx.json(l.import_notion as postgres.JSONValue)}::jsonb
             where id = ${idDeLOperation.get(o.page_id)!}::uuid`
        }

        // Intervenants : ceux de la colonne Notion, référent exclu (le trigger c_operations_apres l'ajoute en « charge »)
        const voulus = [...nouvelles, ...aModifierOps].flatMap((o) => o.intervenants.map((i) => ({ operation_id: idDeLOperation.get(o.page_id)!, user_id: i.user_id, role: i.role })))
        const modifiees = aModifierOps.map((o) => idDeLOperation.get(o.page_id)!)
        if (modifiees.length) {
          const retires = await tx`
            delete from public.operation_membres m where m.operation_id = any(${modifiees}::uuid[]) and m.role <> 'charge'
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

        // Fil : un événement « Repris de Notion » par opération (daté de sa création) et par interaction client
        const evenements = [
          ...planOps.operations.filter((o) => !opsEnConflit.has(o.page_id) && idDeLOperation.has(o.page_id)).map((o) => ({
            client_id: idDuDossier.get(o.dossier)!, operation_id: idDeLOperation.get(o.page_id)! as string | null, contenu: null as string | null,
            donnees: { notion_ref: o.notion_ref, base: 'suivi_projets', page_id: o.page_id } as Record<string, unknown>, created_at: o.operation.created_at,
          })),
          ...planOps.interactions.filter((i) => idDuDossier.has(i.dossier)).map((i) => ({
            client_id: idDuDossier.get(i.dossier)!, operation_id: null as string | null, contenu: i.contenu, donnees: i.donnees, created_at: i.created_at,
          })),
        ]
        if (evenements.length) {
          const crees = await tx`
            insert into public.activites (client_id, operation_id, type, evenement, contenu, donnees, created_at)
            select x.client_id, x.operation_id, 'evenement', 'import_notion', x.contenu, x.donnees, x.created_at
              from pg_catalog.jsonb_to_recordset(${tx.json(evenements as unknown as postgres.JSONValue)}::jsonb) as x(
                client_id uuid, operation_id uuid, contenu text, donnees jsonb, created_at timestamptz)
            on conflict ((donnees->>'notion_ref')) where evenement = 'import_notion' do nothing`
          bilan.evenements.crees = crees.count
          // Interaction dont le client ou le texte a changé depuis l'import précédent
          const interactions = evenements.filter((e) => e.operation_id === null)
          if (interactions.length) {
            const majs = await tx`
              update public.activites a set client_id = x.client_id, contenu = x.contenu, donnees = x.donnees
                from pg_catalog.jsonb_to_recordset(${tx.json(interactions as unknown as postgres.JSONValue)}::jsonb) as x(client_id uuid, contenu text, donnees jsonb)
               where a.evenement = 'import_notion' and a.operation_id is null and a.donnees->>'notion_ref' = x.donnees->>'notion_ref'
                 and (a.client_id is distinct from x.client_id or a.contenu is distinct from x.contenu or a.donnees is distinct from x.donnees)`
            bilan.evenements.modifies = majs.count
          }
        }

        // Correspondances des opérations et de leurs événements, avec l'empreinte des lignes relues
        const relues = new Map((await colonnesOperation(tx, planOps.operations.filter((o) => !opsEnConflit.has(o.page_id) && idDeLOperation.has(o.page_id)).map((o) => idDeLOperation.get(o.page_id)!))).map((l) => [l.id, l]))
        const refs = evenements.map((e) => e.donnees.notion_ref as string)
        const evRelus = new Map((await tx<{ id: string; ref: string; client_id: string; contenu: string | null; donnees: Record<string, unknown> }[]>`
          select id::text, donnees->>'notion_ref' as ref, client_id::text, contenu, donnees from public.activites
           where evenement = 'import_notion' and donnees->>'notion_ref' = any(${refs})`).map((l) => [l.ref, l]))
        const aEcrireOps: typeof aEcrire = []
        const relierEvenement = (base: string, pageId: string, ref: string) => {
          const ev = evRelus.get(ref)
          if (!ev) return
          const e = sha256(canonique({ client_id: ev.client_id, contenu: ev.contenu, donnees: ev.donnees }))
          const avantE = evDeLaPage.get(`${base}:${pageId}`)
          if (!avantE || avantE.cible_id !== ev.id || avantE.empreinte !== e) aEcrireOps.push({ base, page_id: pageId, rang: 0, table_cible: 'activites', cible_id: ev.id, empreinte: e })
        }
        for (const o of planOps.operations) {
          const id = idDeLOperation.get(o.page_id)
          if (!id || opsEnConflit.has(o.page_id)) continue
          const l = relues.get(id)!
          const e = empreinteOperation(l, l.client_id, l.intervenants)
          const avantO = opDeLaPage.get(o.page_id)
          if (!avantO || avantO.cible_id !== id || avantO.empreinte !== e) aEcrireOps.push({ base: 'suivi_projets', page_id: o.page_id, rang: 0, table_cible: 'operations', cible_id: id, empreinte: e })
          relierEvenement('suivi_projets', o.page_id, o.notion_ref)
        }
        for (const i of planOps.interactions) relierEvenement('interactions', i.page_id, i.notion_ref)
        if (aEcrireOps.length) {
          await tx`
            insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte)
            select x.base, x.page_id, x.rang, x.table_cible, x.cible_id, x.empreinte
              from pg_catalog.jsonb_to_recordset(${tx.json(aEcrireOps as unknown as postgres.JSONValue)}::jsonb) as x(
                base text, page_id uuid, rang smallint, table_cible text, cible_id text, empreinte text)
            on conflict (base, page_id, rang, table_cible) do update set
              cible_id = excluded.cible_id, empreinte = excluded.empreinte, importe_le = pg_catalog.now()`
        }
        bilan.correspondances += aEcrireOps.length
      }

      // 7. Contrôles chiffrés : un écart annule tout
      const controle = (nom: string, attendu: number, trouve: number) => bilan.controles.push({ nom, attendu, trouve, ok: attendu === trouve })
      const parBase = new Map((await tx<{ base: string; n: number }[]>`
        select base, count(*)::int as n from reprise.correspondances where table_cible = 'clients' group by base`).map((l) => [l.base, l.n]))
      for (const c of r.controles) {
        if (BASES_RAPPROCHEES.includes(c.base)) controle(`Pages de « ${BASES.find((b) => b.code === c.base)!.nom} » reliées à un client`, c.rattachees, parBase.get(c.base) ?? 0)
      }
      const etat = (await tx<{ clients: number; sans_principale: number }[]>`
        with importes as (select distinct cible_id::uuid as id from reprise.correspondances where table_cible = 'clients')
        select (select count(*) from importes)::int as clients,
               (select count(*) from importes i
                 where (select count(*) from public.contacts k where k.client_id = i.id and k.est_principal) <> 1)::int as sans_principale`)[0]
      controle('Clients importés', plan.clients.length, etat.clients)
      controle('Clients sans exactement une personne principale', 0, etat.sans_principale)
      if (planOps) {
        const suivi = r.controles.find((c) => c.base === 'suivi_projets')
        const enBaseOps = await tx<{ id: string; client_id: string; etape: string; statut: string; referent_actif: boolean | null; cree_le: string; proprietes: Record<string, { number?: number | null }>; montants: Record<string, string | null> }[]>`
          with importees as (select distinct cible_id::uuid as id from reprise.correspondances where table_cible = 'operations')
          select o.id::text, o.client_id::text, o.etape, o.statut, u.actif as referent_actif, o.import_notion->>'cree_le' as cree_le,
                 o.import_notion->'proprietes' as proprietes,
                 pg_catalog.jsonb_build_object('prix_affiche', o.prix_affiche::text, 'prix_achat', o.prix_achat::text,
                   'budget_travaux', o.budget_travaux::text, 'budget_decoration', o.budget_decoration::text,
                   'honoraires_achat_factures', o.honoraires_achat_factures::text) as montants
            from public.operations o join importees i on i.id = o.id left join public.users u on u.id = o.charge_id`
        controle('Opérations importées', planOps.operations.length, enBaseOps.length)
        controle('Pages de « Suivi Projets Client - Capsul » reliées à une opération', suivi?.rattachees ?? 0, enBaseOps.length)
        // Étape × statut et sommes : sur les opérations écrites par cet import (une opération en conflit garde ses valeurs)
        const enConflit = new Set([...opsEnConflit.keys()].map((p) => idDeLOperation.get(p)))
        const prevues = planOps.operations.filter((o) => !opsEnConflit.has(o.page_id))
        const ecrites = enBaseOps.filter((o) => !enConflit.has(o.id))
        const compter = (cles: string[]) => cles.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())
        const croiseAttendu = compter(prevues.map((o) => `${o.operation.etape} / ${o.operation.statut}`))
        const croiseTrouve = compter(ecrites.map((o) => `${o.etape} / ${o.statut}`))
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
        const trouvees = sommer(ecrites.map((o) => ({
          annee: (o.cree_le ?? '').slice(0, 4),
          valeurs: {
            ...Object.fromEntries(colonnes.map((c) => [c, o.montants[c] === null || o.montants[c] === undefined ? null : Number(o.montants[c])])),
            ...Object.fromEntries(colonnesNotion.map((n) => [`notion:${n}`, brut(o.proprietes, n)])),
          },
        })))
        const ecarts = [...new Set([...attendues.keys(), ...trouvees.keys()])].filter((k) => Math.round(attendues.get(k) ?? 0) !== Math.round(trouvees.get(k) ?? 0))
        controle('Sommes par année et par colonne différentes de Notion (à l\'euro près)', 0, ecarts.length)
        for (const c of colonnes) {
          const total = (m: Map<string, number>) => Math.round([...m].filter(([k]) => k.endsWith(` ${c}`)).reduce((n, [, v]) => n + v, 0))
          controle(`Somme de ${c}`, total(attendues), total(trouvees))
        }
        controle('Opérations en cours ou en standby sans référent actif', 0, enBaseOps.filter((o) => (o.statut === 'en_cours' || o.statut === 'standby') && !o.referent_actif).length)
        const clientAttendu = new Map(planOps.operations.filter((o) => idDeLOperation.has(o.page_id)).map((o) => [idDeLOperation.get(o.page_id)!, idDuDossier.get(o.dossier)]))
        controle('Opérations portées par un autre client que celui de leur dossier', 0, enBaseOps.filter((o) => clientAttendu.get(o.id) !== o.client_id).length)
        const permis = new Map(prevues.filter((o) => idDeLOperation.has(o.page_id)).map((o) => [idDeLOperation.get(o.page_id)!, new Set([...(o.operation.charge_id ? [o.operation.charge_id] : []), ...o.intervenants.map((i) => i.user_id)])]))
        const membres = await tx<{ operation_id: string; user_id: string }[]>`
          select operation_id::text, user_id::text from public.operation_membres where operation_id = any(${[...permis.keys()]}::uuid[])`
        controle('Intervenants absents de la colonne « Personne assignées »', 0, membres.filter((m) => !permis.get(m.operation_id)?.has(m.user_id)).length)
        const refsDuPlan = [...planOps.operations.map((o) => o.notion_ref), ...planOps.interactions.map((i) => i.notion_ref)]
        const reprises = (await tx<{ n: number }[]>`
          select count(*)::int as n from public.activites where evenement = 'import_notion' and donnees->>'notion_ref' = any(${refsDuPlan})`)[0].n
        controle('Événements « Repris de Notion »', refsDuPlan.length, reprises)
      }
      const apres = await compterEffets()
      controle('Événements créés, hors « Repris de Notion »', 0, apres.activites - avant.activites)
      controle('Tâches créées', 0, apres.taches - avant.taches)
      controle('Notifications créées', 0, apres.notifications - avant.notifications)
      controle('Mails créés', 0, apres.emails - avant.emails)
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
    if (!(e instanceof Annulation)) throw e
  } finally {
    await sql.end({ timeout: 5 })
  }
  bilan.arrete = bloquer() || bilan.controles.some((c) => !c.ok)
  return bilan
}

/**
 * Retire l'import des clients : les clients pointés par reprise.correspondances (personnes et villes recherchées
 * partent avec eux), ces correspondances et les anomalies de l'import. Rien d'autre : un client créé dans Studio n'a
 * pas de correspondance. Refusé si un client importé est déjà relié ailleurs (opération, fiche, parrainage) : la
 * base refuse la suppression et rien n'est retiré.
 */
export async function retirerImport(url: string, { appliquer }: { appliquer: boolean }): Promise<{ clients: number; contacts: number; villes: number; operations: number; evenements: number; correspondances: number; applique: boolean }> {
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-retrait' } })
  let resultat = { clients: 0, contacts: 0, villes: 0, operations: 0, evenements: 0, correspondances: 0, applique: false }
  try {
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`set local lock_timeout = '5s'`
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
    if (!(e instanceof Annulation)) throw e
  } finally {
    await sql.end({ timeout: 5 })
  }
  return resultat
}

// ─── Rapport ──────────────────────────────────────────────────────────────────────────────────────────────────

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
  l.push('## Bilan', '', '| | Créés | Modifiés | Inchangés | Conflits |', '|---|---|---|---|---|')
  l.push(`| Clients | ${b.clients.crees} | ${b.clients.modifies} | ${b.clients.inchanges} | ${b.clients.conflits} |`)
  l.push(`| Personnes | ${b.contacts.crees} | ${b.contacts.modifies} | ${b.contacts.inchanges} | ${b.contacts.conflits} |`)
  if (b.planOperations) l.push(`| Opérations | ${b.operations.crees} | ${b.operations.modifies} | ${b.operations.inchanges} | ${b.operations.conflits} |`)
  l.push('', `Villes recherchées : ${b.villes.ajoutees} ajoutées, ${b.villes.retirees} retirées. Correspondances écrites : ${b.correspondances}.`)
  if (b.planOperations) {
    l.push(`Intervenants : ${b.intervenants.ajoutes} ajoutés ou changés de rôle, ${b.intervenants.retires} retirés (le référent est ajouté par la base). Événements « Repris de Notion » : ${b.evenements.crees} créés, ${b.evenements.modifies} mis à jour.`)
  }
  l.push('')
  if (b.controles.length) {
    l.push('## Contrôles', '', '| Contrôle | Attendu | Trouvé | |', '|---|---|---|---|')
    for (const c of b.controles) l.push(`| ${c.nom} | ${c.attendu} | ${c.trouve} | ${c.ok ? 'ok' : '**écart**'} |`)
    l.push('')
  }
  const clients = b.plan?.clients ?? []
  if (clients.length) {
    const statuts = ['libre', 'sous_proposition', 'standby', 'off', 'termine'].map((s) => `${s} ${clients.filter((c) => c.client.statut === s).length}`)
    l.push('## Clients', '', `${clients.length} clients, dont ${clients.filter((c) => c.client.a_completer).length} « à compléter ». Statuts : ${statuts.join(', ')}.`, '')
    const sans = clients.filter((c) => c.sansCharge)
    l.push(`### Sans chargé (liste « à attribuer ») : ${sans.length}`, '')
    for (const [motif, libelle] of Object.entries(SANS_CHARGE)) {
      const liste = sans.filter((c) => c.sansCharge === motif)
      if (liste.length) l.push(`- ${libelle} (${liste.length}) : ${liste.map((c) => c.client.nom).join(', ')}`)
    }
    l.push('', `### Clients « à compléter » : ${clients.filter((c) => c.client.a_completer).length}`, '')
    for (const c of clients.filter((x) => x.client.a_completer)) l.push(`- ${c.client.nom} (${c.pages.length} opération${c.pages.length > 1 ? 's' : ''})`)
    l.push('')
  }
  const po = b.planOperations
  if (po) {
    const enCours = po.operations.filter((o) => o.operation.statut === 'en_cours' || o.operation.statut === 'standby').length
    l.push('## Opérations', '', `${po.operations.length} opérations, dont ${enCours} en cours ou en standby. Interactions client reprises : ${po.interactions.length}.`, '')
    l.push('| Étape / statut | Opérations |', '|---|---|')
    for (const [k, n] of Object.entries(po.croise).sort()) l.push(`| ${k.replace('/', ' / ')} | ${n} |`)
    l.push('')
    const parDefaut = b.anomalies.filter((a) => a.code === 'referent_par_defaut').length
    if (parDefaut) l.push(`Référent par défaut (direction, à réattribuer) : ${parDefaut} opération${parDefaut > 1 ? 's' : ''}.`)
    l.push(`Fichiers listés dans Notion, laissés à la répétition générale (stockage privé) : ${po.fichiersNonRepris}.`)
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

// ─── Commande ─────────────────────────────────────────────────────────────────────────────────────────────────

async function principal() {
  const args = process.argv.slice(2)
  let dossier: string | null = null
  let fichierDecisions: string | null = null
  let fichierMembres = join(DONNEES, 'membres.json')
  let cible: string | null = null
  let appliquer = false
  let clientsSeuls = false
  let chargeACompleter: OptionsPlan['chargeDesClientsACompleter'] = 'operation_recente'
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--decisions') fichierDecisions = args[++i] ?? null
    else if (a === '--membres') fichierMembres = args[++i] ?? fichierMembres
    else if (a === '--cible') cible = args[++i] ?? null
    else if (a === '--appliquer') appliquer = true
    else if (a === '--clients-seuls') clientsSeuls = true
    else if (a === '--charge-a-completer') {
      const v = args[++i]
      if (v !== 'operation_recente' && v !== 'aucun') { console.error('--charge-a-completer : operation_recente ou aucun'); process.exit(2) }
      chargeACompleter = v
    } else if (a.startsWith('--')) { console.error(`Option inconnue : ${a} (voir l'en-tête du script)`); process.exit(2) }
    else dossier = a
  }
  if (cible !== 'recette') {
    console.error(cible === 'production'
      ? 'Import en production refusé : la reprise en production se fera à la bascule (J0), avec son propre déroulé.'
      : 'Préciser la base visée : --cible recette')
    process.exit(2)
  }
  chargerEnv()
  const url = variable('DATABASE_URL', 'connexion Postgres de la base visée, dans .env.local')
  if (!url.includes(PROJETS[cible])) { console.error(`DATABASE_URL ne vise pas la base « ${cible} » (projet ${PROJETS[cible]}) : import refusé.`); process.exit(2) }
  dossier ??= derniereLecture()
  if (!dossier || !existsSync(join(dossier, 'pages.jsonl'))) { console.error('Aucune lecture : donner le dossier d\'une lecture enregistrée.'); process.exit(2) }
  fichierDecisions ??= existsSync(join(dossier, 'decisions.csv')) ? join(dossier, 'decisions.csv') : null
  if (!existsSync(fichierMembres)) { console.error(`membres.json introuvable : ${fichierMembres} (voir l'en-tête de membres.ts)`); process.exit(2) }

  const pages = lireJsonl<PageLue>(join(dossier, 'pages.jsonl'))
  const lecture = lireJson<{ debut: string }>(join(dossier, 'lecture.json')).debut.slice(0, 10)
  const decisions = fichierDecisions ? lireDecisions(readFileSync(fichierDecisions, 'utf8')) : []
  const r = rapprocher(pages, decisions)
  const membres = lireMembres(readFileSync(fichierMembres, 'utf8'))
  const b = await importerClients(url, {
    pages, rapprochement: r, membres, cible, options: { chargeDesClientsACompleter: chargeACompleter }, appliquer, decisions, avecOperations: !clientsSeuls,
  })

  const nomDecisions = fichierDecisions ? relative(dossier, fichierDecisions) || fichierDecisions : null
  writeFileSync(join(dossier, 'import.md'), rapportImport(b, { cible, lecture, decisions: nomDecisions }), 'utf8')
  ecrireJson(join(dossier, 'import.json'), {
    ...b,
    plan: b.plan?.clients.map((c) => ({ dossier: c.dossier, client: b.clientsDesDossiers[c.dossier] ?? null, pages: c.pages })) ?? null,
    planOperations: b.planOperations ? { croise: b.planOperations.croise, sommes: b.planOperations.sommes, operations: b.planOperations.operations.map((o) => ({ page_id: o.page_id, dossier: o.dossier })) } : null,
  })

  const etat = b.applique ? 'Import écrit dans la base' : b.arrete ? 'Import arrêté, rien n\'est écrit' : 'Simulation, rien n\'est écrit'
  console.log(`${etat} (« ${cible} », lecture du ${lecture}, ${decisions.length} décision(s)).`)
  console.log(`Clients : ${b.clients.crees} créés, ${b.clients.modifies} modifiés, ${b.clients.inchanges} inchangés, ${b.clients.conflits} en conflit`)
  console.log(`Personnes : ${b.contacts.crees} créées, ${b.contacts.modifies} modifiées, ${b.contacts.inchanges} inchangées, ${b.contacts.conflits} en conflit`)
  console.log(`Villes recherchées : ${b.villes.ajoutees} ajoutées, ${b.villes.retirees} retirées ; correspondances écrites : ${b.correspondances}`)
  if (b.planOperations) {
    console.log(`Opérations : ${b.operations.crees} créées, ${b.operations.modifies} modifiées, ${b.operations.inchanges} inchangées, ${b.operations.conflits} en conflit`)
    console.log(`Intervenants : ${b.intervenants.ajoutes} ajoutés ou changés, ${b.intervenants.retires} retirés ; événements « Repris de Notion » : ${b.evenements.crees} créés, ${b.evenements.modifies} mis à jour`)
  }
  const parGravite = (g: AnomaliePrevue['gravite']) => b.anomalies.filter((a) => a.gravite === g).length
  console.log(`Anomalies : ${parGravite('bloquante')} bloquantes, ${parGravite('a_verifier')} à vérifier, ${parGravite('info')} pour information`)
  for (const c of b.controles) if (!c.ok) console.log(`Contrôle en écart : ${c.nom} (attendu ${c.attendu}, trouvé ${c.trouve})`)
  for (const a of b.anomalies.filter((x) => x.gravite === 'bloquante').slice(0, 10)) console.log(`Bloquante : ${a.code}`)
  console.log(`Rapport : ${relative(RACINE, join(dossier, 'import.md'))}`)
  if (b.arrete) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
