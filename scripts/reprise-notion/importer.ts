// Import des clients dans Studio, reprise à blanc n°1 (spécification v2, section 10) : clients, personnes (contacts)
// et villes recherchées, depuis une lecture de Notion enregistrée dans reprise.notion_brut, le rapprochement et
// ses décisions. Rien d'autre : ni opération (reprise à blanc n°2), ni fichier (répétition générale), ni événement,
// tâche, notification ou mail (mode reprise, contrôlé).
//
//   npx tsx scripts/reprise-notion/importer.ts --cible recette                    simulation, dernière lecture
//   npx tsx scripts/reprise-notion/importer.ts <dossier de lecture> --cible recette
//   npx tsx scripts/reprise-notion/importer.ts ... --appliquer                    écrit pour de vrai
//   options : --decisions <decisions.csv>  (défaut : decisions.csv du dossier de la lecture)
//             --membres <membres.json>     (défaut : scripts/reprise-notion/donnees/membres.json)
//             --charge-a-completer operation_recente | aucun   (défaut : operation_recente)
//
// Une seule transaction : un contrôle qui échoue annule tout. Sans --appliquer, tout est écrit puis annulé, et le
// rapport dit ce qui aurait été fait. Rejouable : chaque page pointe vers son client dans reprise.correspondances,
// avec l'empreinte des colonnes écrites ; un second passage sur les mêmes données ne change rien, et une ligne
// modifiée dans Studio depuis le passage précédent n'est jamais écrasée (anomalie « conflit »).
// Rapport dans le dossier de la lecture (ignoré par git : noms de clients) : import-clients.md et .json.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import postgres from 'postgres'
import { BASES, type CodeBase } from './bases'
import { canonique, chargerEnv, derniereLecture, DONNEES, ecrireJson, lireJson, lireJsonl, RACINE, sha256, variable } from './commun'
import { planifierClients, type AnomaliePrevue, type ClientPrevu, type LigneClient, type LigneContact, type OptionsPlan, type PlanClients } from './import-clients'
import { lireMembres, resoudreMembres, type Membres } from './membres'
import type { PageLue } from './pages'
import { BASES_RAPPROCHEES, lireDecisions, rapprocher, type Rapprochement } from './rapprochement'
import type { CompteStudio, VilleCatalogue } from './regles'

/** Projets Supabase : la base visée doit correspondre à --cible. */
export const PROJETS: Record<string, string> = { recette: 'buxmelcpkbtecpautiwp', production: 'atgedsxwrbatrntupuwe' }

/** Étiquette des anomalies écrites par cet import (reprise.anomalies.donnees.etape), remplacées à chaque passage. */
export const ETAPE = 'import_clients'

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
}): Promise<BilanImport> {
  const { pages, rapprochement: r, membres, cible, options, appliquer } = entree
  const bilan: BilanImport = {
    applique: false, arrete: false,
    clients: { crees: 0, modifies: 0, inchanges: 0, conflits: 0 },
    contacts: { crees: 0, modifies: 0, inchanges: 0, conflits: 0 },
    villes: { ajoutees: 0, retirees: 0 }, correspondances: 0, controles: [], anomalies: [], plan: null, clientsDesDossiers: {},
  }
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-import' } })
  const bloquer = () => bilan.anomalies.some((a) => a.gravite === 'bloquante')
  try {
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`   // coupe événements, tâches, notifications et mails
      await tx`set local lock_timeout = '5s'`
      await tx`set local statement_timeout = '120s'`

      // 1. Comptes et catalogue de la base visée, puis le plan
      const comptes = await tx<CompteStudio[]>`select id::text, email, actif, coalesce(fonctions, '{}') as fonctions from public.users`
      const catalogue = await tx<VilleCatalogue[]>`select id::text, slug, nom from public.villes`
      const { personnes, problemes } = resoudreMembres(membres, cible, comptes)
      for (const p of problemes) bilan.anomalies.push({ base: null, page_id: null, gravite: 'bloquante', code: p.code, message: p.message, donnees: { personne: p.notionId } })
      const plan = planifierClients(r, pages, personnes, catalogue, options)
      bilan.plan = plan
      bilan.anomalies.push(...plan.anomalies)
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

      const avant = (await tx<{ activites: number; taches: number; notifications: number; emails: number }[]>`
        select (select count(*) from public.activites)::int as activites, (select count(*) from public.taches)::int as taches,
               (select count(*) from public.notifications)::int as notifications, (select count(*) from public.emails)::int as emails`)[0]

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
      const apres = (await tx<typeof avant[]>`
        select (select count(*) from public.activites)::int as activites, (select count(*) from public.taches)::int as taches,
               (select count(*) from public.notifications)::int as notifications, (select count(*) from public.emails)::int as emails`)[0]
      controle('Événements créés', 0, apres.activites - avant.activites)
      controle('Tâches créées', 0, apres.taches - avant.taches)
      controle('Notifications créées', 0, apres.notifications - avant.notifications)
      controle('Mails créés', 0, apres.emails - avant.emails)
      if (bilan.controles.some((c) => !c.ok)) throw new Annulation()

      // 8. Anomalies de cet import, à la place de celles du passage précédent
      await tx`delete from reprise.anomalies where donnees->>'etape' = ${ETAPE}`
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
export async function retirerImport(url: string, { appliquer }: { appliquer: boolean }): Promise<{ clients: number; contacts: number; villes: number; correspondances: number; applique: boolean }> {
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion-retrait' } })
  let resultat = { clients: 0, contacts: 0, villes: 0, correspondances: 0, applique: false }
  try {
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`set local lock_timeout = '5s'`
      const ids = (await tx<{ id: string }[]>`select distinct cible_id as id from reprise.correspondances where table_cible = 'clients'`).map((l) => l.id)
      const compte = (await tx<{ contacts: number; villes: number }[]>`
        select (select count(*) from public.contacts where client_id = any(${ids}::uuid[]))::int as contacts,
               (select count(*) from public.client_villes where client_id = any(${ids}::uuid[]))::int as villes`)[0]
      const clients = await tx`delete from public.clients where id = any(${ids}::uuid[])`
      const corresp = await tx`delete from reprise.correspondances where table_cible in ('clients', 'contacts')`
      await tx`delete from reprise.anomalies where donnees->>'etape' = ${ETAPE}`
      resultat = { clients: clients.count, contacts: compte.contacts, villes: compte.villes, correspondances: corresp.count, applique: false }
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
  l.push(`# Import des clients, ${etat}`, '')
  l.push(`Base « ${cible} », lecture de Notion du ${lecture}, ${decisions ? `décisions : ${decisions}` : 'sans decisions.csv (choix par défaut)'}.`, '')
  l.push('## Bilan', '', '| | Créés | Modifiés | Inchangés | Conflits |', '|---|---|---|---|---|')
  l.push(`| Clients | ${b.clients.crees} | ${b.clients.modifies} | ${b.clients.inchanges} | ${b.clients.conflits} |`)
  l.push(`| Personnes | ${b.contacts.crees} | ${b.contacts.modifies} | ${b.contacts.inchanges} | ${b.contacts.conflits} |`, '')
  l.push(`Villes recherchées : ${b.villes.ajoutees} ajoutées, ${b.villes.retirees} retirées. Correspondances écrites : ${b.correspondances}.`, '')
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
  let chargeACompleter: OptionsPlan['chargeDesClientsACompleter'] = 'operation_recente'
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--decisions') fichierDecisions = args[++i] ?? null
    else if (a === '--membres') fichierMembres = args[++i] ?? fichierMembres
    else if (a === '--cible') cible = args[++i] ?? null
    else if (a === '--appliquer') appliquer = true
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
  const b = await importerClients(url, { pages, rapprochement: r, membres, cible, options: { chargeDesClientsACompleter: chargeACompleter }, appliquer })

  const nomDecisions = fichierDecisions ? relative(dossier, fichierDecisions) || fichierDecisions : null
  writeFileSync(join(dossier, 'import-clients.md'), rapportImport(b, { cible, lecture, decisions: nomDecisions }), 'utf8')
  ecrireJson(join(dossier, 'import-clients.json'), { ...b, plan: b.plan?.clients.map((c) => ({ dossier: c.dossier, client: b.clientsDesDossiers[c.dossier] ?? null, pages: c.pages })) ?? null })

  const etat = b.applique ? 'Import écrit dans la base' : b.arrete ? 'Import arrêté, rien n\'est écrit' : 'Simulation, rien n\'est écrit'
  console.log(`${etat} (« ${cible} », lecture du ${lecture}, ${decisions.length} décision(s)).`)
  console.log(`Clients : ${b.clients.crees} créés, ${b.clients.modifies} modifiés, ${b.clients.inchanges} inchangés, ${b.clients.conflits} en conflit`)
  console.log(`Personnes : ${b.contacts.crees} créées, ${b.contacts.modifies} modifiées, ${b.contacts.inchanges} inchangées, ${b.contacts.conflits} en conflit`)
  console.log(`Villes recherchées : ${b.villes.ajoutees} ajoutées, ${b.villes.retirees} retirées ; correspondances écrites : ${b.correspondances}`)
  const parGravite = (g: AnomaliePrevue['gravite']) => b.anomalies.filter((a) => a.gravite === g).length
  console.log(`Anomalies : ${parGravite('bloquante')} bloquantes, ${parGravite('a_verifier')} à vérifier, ${parGravite('info')} pour information`)
  for (const c of b.controles) if (!c.ok) console.log(`Contrôle en écart : ${c.nom} (attendu ${c.attendu}, trouvé ${c.trouve})`)
  for (const a of b.anomalies.filter((x) => x.gravite === 'bloquante').slice(0, 10)) console.log(`Bloquante : ${a.code}`)
  console.log(`Rapport : ${relative(RACINE, join(dossier, 'import-clients.md'))}`)
  if (b.arrete) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
