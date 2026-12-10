// Import des clients, reprise à blanc n°1 (spécification v2, section 10) : des dossiers du rapprochement aux lignes
// à écrire dans clients, contacts et client_villes. Aucune base ici : l'écriture est dans importer.ts.
//
// Un dossier donne un client. Sa page principale (Clients Recherche, sinon Clients Capsul, sinon le texte de
// l'opération pour un client « à compléter ») fait foi ; les autres pages clients du dossier complètent les champs
// vides, et une valeur différente passe dans les notes. Rien n'est inventé : ni date, ni nom de famille, ni chargé.
import { telephoneE164 } from '../../lib/utils/telephone'
import type { CodeBase } from './bases'
import type { PersonneNotion } from './membres'
import { texte, type PageLue } from './pages'
import { nomDeLaPage, type Dossier, type PageDuDossier, type Rapprochement } from './rapprochement'
import {
  adressesDuChamp, cleDeNom, exploitation, personnesDuNom, premierChargeActif, prenomEtNom, repartirAdresses,
  societeDetectee, statutClient, statutOperation, villeDuCatalogue, villeIndifferente,
  type CompteStudio, type StatutClient, type VilleCatalogue,
} from './regles'

export interface LigneClient {
  type_client: 'particulier' | 'societe'
  nom: string
  statut: StatutClient
  charge_id: string | null
  /** AAAA-MM-JJ */
  date_signature_contrat: string | null
  budget: number | null
  exploitations_recherchees: ('lld' | 'lcd' | 'rp')[]
  ville_indifferente: boolean
  villes_hors_catalogue: string[]
  notes: string | null
  origine: 'inconnue'
  a_completer: boolean
  notion_id: string | null
  import_notion: Record<string, unknown>
  /** Création de la page dans Notion (la base le garde en mode reprise). */
  created_at: string
}

export interface LigneContact {
  prenom: string | null
  nom: string | null
  email: string | null
  telephone: string | null
  est_principal: boolean
}

export interface AnomaliePrevue {
  base: CodeBase | null
  page_id: string | null
  gravite: 'bloquante' | 'a_verifier' | 'info'
  code: string
  message: string
  donnees?: Record<string, unknown>
}

export interface PageImportee { base: CodeBase; page_id: string; role: PageDuDossier['role'] }

export interface ClientPrevu {
  /** Identifiant du dossier du rapprochement. */
  dossier: string
  /** Page qui porte les correspondances des personnes (rang = place de la personne). */
  principale: PageImportee
  /** Toutes les pages du dossier : chacune pointe vers le client dans reprise.correspondances. */
  pages: PageImportee[]
  client: LigneClient
  contacts: LigneContact[]
  /** Villes du catalogue (identifiants triés). */
  villes: string[]
  /** Pourquoi le client n'a pas de chargé (liste « à attribuer »), sinon null. */
  sansCharge: 'attribution_vide' | 'ancien_collaborateur' | 'pas_de_charge_actif' | 'client_a_completer' | null
}

export interface PlanClients { clients: ClientPrevu[]; anomalies: AnomaliePrevue[] }

export interface OptionsPlan {
  /** Chargé d'un client « à compléter » : celui de son opération la plus récente, ou aucun. */
  chargeDesClientsACompleter: 'operation_recente' | 'aucun'
}

const LIBELLE: Record<CodeBase, string> = {
  clients_recherche: 'Clients Recherche',
  clients_capsul: 'ancienne base Clients Capsul',
  suivi_projets: 'Suivi Projets',
  interactions: 'Interactions client',
  campagne_partenaires_2025: 'campagne partenaires',
}

const ORDRE_EXPLOITATIONS = ['lld', 'lcd', 'rp'] as const

// Lecture des propriétés telles que l'API les rend
interface ValeurNotion {
  type?: string
  status?: { name: string } | null
  people?: { id: string; name?: string }[]
  date?: { start?: string | null } | null
  number?: number | null
  rich_text?: unknown
  multi_select?: { name: string }[]
  select?: { name: string } | null
  email?: string | null
  phone_number?: string | null
}
type Proprietes = Record<string, ValeurNotion | undefined>
const prop = (page: PageLue, nom: string) => (page.proprietes as Proprietes)[nom]
const statusDe = (page: PageLue, nom: string): string | null => prop(page, nom)?.status?.name ?? null
const personnesDe = (page: PageLue, nom: string): string[] => (prop(page, nom)?.people ?? []).map((u) => u.id)
const dateDe = (page: PageLue, nom: string): string | null => prop(page, nom)?.date?.start?.slice(0, 10) ?? null
const nombreDe = (page: PageLue, nom: string): number | null => {
  const n = prop(page, nom)?.number
  return typeof n === 'number' ? n : null
}
const texteDe = (page: PageLue, nom: string): string => texte(prop(page, nom)?.rich_text).trim()
const optionsDe = (page: PageLue, nom: string): string[] => {
  const p = prop(page, nom)
  if (p?.type === 'multi_select') return (p.multi_select ?? []).map((o) => o.name)
  if (p?.type === 'select') return p.select ? [p.select.name] : []
  return []
}

interface ContactEnCours extends LigneContact { cle: string; prenomCle: string }

/** Prénom comparable (premier mot, sans accents ni casse), pour reconnaître une personne d'une page à l'autre. */
const prenomComparable = (personne: string) => cleDeNom(personne.split(/\s+/)[0] ?? '').cle

export function planifierClients(
  r: Rapprochement,
  pages: PageLue[],
  personnes: Map<string, PersonneNotion>,
  catalogue: VilleCatalogue[],
  options: OptionsPlan,
): PlanClients {
  const lues = new Map(pages.map((p) => [`${p.base}:${p.page_id}`, p]))
  const anomalies: AnomaliePrevue[] = r.anomalies.map((a) => ({ ...a }))
  const signaler = (page: PageImportee | { base: CodeBase; page_id: string } | null, gravite: AnomaliePrevue['gravite'], code: string, message: string, donnees?: Record<string, unknown>) =>
    anomalies.push({ base: page?.base ?? null, page_id: page?.page_id ?? null, gravite, code, message, ...(donnees ? { donnees } : {}) })
  const compteDe = (id: string): CompteStudio | null => personnes.get(id)?.compte ?? null

  // Personnes Notion absentes de membres.json : on ne devine jamais un compte
  const inconnues = new Set<string>()
  for (const d of r.dossiers) {
    for (const p of d.pages) {
      const lue = lues.get(`${p.base}:${p.page_id}`)
      for (const v of Object.values((lue?.proprietes ?? {}) as Proprietes)) {
        if (v?.type !== 'people') continue
        for (const u of v.people ?? []) {
          if (personnes.has(u.id) || inconnues.has(u.id)) continue
          inconnues.add(u.id)
          signaler({ base: p.base, page_id: p.page_id }, 'bloquante', 'personne_notion_inconnue', `Personne Notion absente de membres.json : ${u.name ?? u.id}`, { personne: u.id })
        }
      }
    }
  }

  const clients: ClientPrevu[] = []
  for (const d of r.dossiers) {
    const plan = planifierDossier(d)
    if (plan) clients.push(plan)
  }

  // Même mail sur deux clients (à vérifier, non bloquant)
  const parMail = new Map<string, ClientPrevu[]>()
  for (const c of clients) for (const k of c.contacts) if (k.email) (parMail.get(k.email) ?? parMail.set(k.email, []).get(k.email)!).push(c)
  for (const [mail, liste] of parMail) {
    if (liste.length > 1) signaler(liste[0].principale, 'a_verifier', 'mail_sur_deux_clients', `Même mail sur ${liste.length} clients : ${mail}`, { clients: liste.map((c) => c.client.nom) })
  }
  return { clients, anomalies }

  function planifierDossier(d: Dossier): ClientPrevu | null {
    const pagesDuDossier = d.pages.map((p) => ({ ...p, lue: lues.get(`${p.base}:${p.page_id}`) }))
    const manquantes = pagesDuDossier.filter((p) => !p.lue)
    for (const p of manquantes) signaler(p, 'bloquante', 'page_absente_de_la_lecture', `Page du rapprochement absente de la lecture : ${p.nom}`)
    if (manquantes.length) return null
    type PageLueDuDossier = PageDuDossier & { lue: PageLue }
    const toutes = pagesDuDossier as PageLueDuDossier[]
    const fiches = toutes.filter((p) => p.role === 'principale' || p.role === 'complement')
    const operations = toutes.filter((p) => p.role === 'operation')
    const campagne = toutes.filter((p) => p.role === 'campagne')
    const principale = fiches[0] ?? operations[0]
    const ref: PageImportee = { base: principale.base, page_id: principale.page_id, role: principale.role }
    const nom = d.nom
    if (nom.trim().length < 2 || nom.length > 120) signaler(ref, 'bloquante', 'nom_invalide', `Nom de client vide ou trop long : « ${nom} »`)
    const societe = societeDetectee(nom)
    if (societe) signaler(ref, 'a_verifier', 'societe_detectee', `Société détectée dans le nom : ${nom}`)

    // Personnes, mails et téléphones. Les pages complémentaires ne font qu'ajouter ce qui manque aux personnes de
    // la page principale (même nom, ou même prénom) ; le reste passe dans les notes, sans créer de personne.
    const contacts: ContactEnCours[] = []
    const notesTechniques: string[] = []
    const sources = fiches.length ? fiches : [principale]
    sources.forEach((f, n) => {
      const nomPage = nomDeLaPage(f.lue)
      const morceaux = societe ? [nomPage] : personnesDuNom(nomPage)
      const estFiche = f.base !== 'suivi_projets'
      const champ = estFiche ? prop(f.lue, 'E-mail')?.email ?? null : null
      const { adresses } = adressesDuChamp(champ)
      const repartition = repartirAdresses(morceaux, adresses)
      if (adresses.length > 1) signaler(f, 'a_verifier', 'mails_repartis', `${adresses.length} adresses réparties entre les personnes de « ${nomPage} »`)
      const telBrut = estFiche ? prop(f.lue, 'Téléphone')?.phone_number ?? null : null
      const tel = telephoneE164(telBrut)
      if (telBrut && !tel) {
        notesTechniques.push(`Téléphone non reconnu dans Notion : ${telBrut}`)
        signaler(f, 'a_verifier', 'telephone_illisible', `Téléphone impossible à normaliser, gardé dans les notes : ${telBrut}`)
      }
      morceaux.forEach((m, i) => {
        const cle = cleDeNom(m).cle || m.toLowerCase()
        const email = repartition.parPersonne[i]
        const telephone = i === 0 ? tel : null
        let existant = contacts.find((c) => c.cle === cle)
        if (!existant && n > 0 && !societe) {
          const memePrenom = contacts.filter((c) => c.prenomCle && c.prenomCle === prenomComparable(m))
          if (memePrenom.length === 1) existant = memePrenom[0]
        }
        if (!existant) {
          if (n === 0) {
            const { prenom, nom: nomFamille } = societe ? { prenom: null, nom: m } : prenomEtNom(m)
            contacts.push({ cle, prenomCle: societe ? '' : prenomComparable(m), prenom, nom: nomFamille, email, telephone, est_principal: false })
          } else {
            notesTechniques.push(`Personne citée dans Notion (${LIBELLE[f.base]}) : ${m}${email ? `, ${email}` : ''}${telephone ? `, ${telBrut}` : ''}`)
            signaler(f, 'a_verifier', 'personne_en_plus', `Personne de « ${nomPage} » absente de la page principale, gardée dans les notes : ${m}`)
          }
          return
        }
        if (email && existant.email !== email) {
          if (!existant.email) existant.email = email
          else {
            notesTechniques.push(`Autre adresse dans Notion (${LIBELLE[f.base]}) : ${email}`)
            signaler(f, 'a_verifier', 'mail_different', `Adresse différente de celle de la page principale, gardée dans les notes : ${email}`)
          }
        }
        if (telephone && existant.telephone !== telephone) {
          if (!existant.telephone) existant.telephone = telephone
          else notesTechniques.push(`Autre téléphone dans Notion (${LIBELLE[f.base]}) : ${telBrut}`)
        }
      })
      for (const a of repartition.enTrop) {
        notesTechniques.push(`Adresse en trop dans Notion : ${a}`)
        signaler(f, 'a_verifier', 'mail_en_trop', `Plus d'adresses que de personnes, gardée dans les notes : ${a}`)
      }
    })
    // Une adresse par personne d'un même client (index contacts_email_client)
    const vues = new Set<string>()
    for (const c of contacts) {
      if (!c.email) continue
      if (vues.has(c.email)) { notesTechniques.push(`Adresse partagée dans Notion : ${c.email}`); c.email = null } else vues.add(c.email)
    }
    if (contacts.length) contacts[0].est_principal = true
    for (const c of contacts) {
      if (!c.nom && !societe) signaler(ref, 'a_verifier', 'nom_de_famille_absent', `Personne sans nom de famille : ${c.prenom} (dans « ${nom} »)`)
      if ((c.prenom?.length ?? 0) > 60 || (c.nom?.length ?? 0) > 80) signaler(ref, 'bloquante', 'personne_trop_longue', `Prénom ou nom trop long : ${c.prenom ?? ''} ${c.nom ?? ''}`)
    }

    // Statut
    const statutsOperations = operations.map((o) => statutOperation(statusDe(o.lue, 'État'), statusDe(o.lue, 'Etape')))
    let statut: StatutClient
    if (d.origine === 'clients_recherche') {
      const etat = statusDe(principale.lue, 'État client')
      const s = statutClient(etat)
      if (!s) {
        signaler(ref, 'bloquante', 'etat_client_inconnu', `État client inconnu de la table de reprise : « ${etat} »`)
        statut = 'libre'
      } else {
        statut = s.statut
        if (s.parLesOperations && !statutsOperations.some((x) => x === 'en_cours' || x === 'standby')) {
          signaler(ref, 'a_verifier', 'statut_sans_operation_active', `« ${etat} » dans Notion, sans opération en cours ni en standby`)
        }
      }
    } else {
      // Ancienne base et clients « à compléter » : Terminé si toutes ses opérations sont terminées, sinon Libre
      statut = statutsOperations.length && statutsOperations.every((x) => x === 'terminee') ? 'termine' : 'libre'
    }

    // Chargé
    let charge: CompteStudio | null = null
    let sansCharge: ClientPrevu['sansCharge'] = null
    if (d.origine !== 'operation') {
      // Attribution de la page principale ; vide : celle d'une page complémentaire (l'ancienne base complète)
      const source = fiches.find((f) => personnesDe(f.lue, 'Attribution').length)
      if (!source) sansCharge = 'attribution_vide'
      else {
        const ids = personnesDe(source.lue, 'Attribution')
        charge = premierChargeActif(ids.map(compteDe))
        if (!charge) sansCharge = ids.some((id) => personnes.get(id)?.ancien) ? 'ancien_collaborateur' : 'pas_de_charge_actif'
      }
    } else if (options.chargeDesClientsACompleter === 'operation_recente') {
      const recente = [...operations].sort((a, b) => (a.lue.cree_le < b.lue.cree_le ? 1 : a.lue.cree_le > b.lue.cree_le ? -1 : 0))[0]
      const ids = personnesDe(recente.lue, 'Personne assignées')
      charge = premierChargeActif(ids.map(compteDe), { directionEnDernier: true })
      if (!charge) sansCharge = ids.length ? (ids.some((id) => personnes.get(id)?.ancien) ? 'ancien_collaborateur' : 'pas_de_charge_actif') : 'attribution_vide'
    } else sansCharge = 'client_a_completer'

    // Date d'entrée, budget, exploitations et villes : page principale, sinon la première page qui en a
    const premier = <T>(valeurs: (T | null)[]) => valeurs.find((v) => v !== null && v !== undefined) ?? null
    const date = d.origine === 'operation' ? null : premier(fiches.map((f) => dateDe(f.lue, 'Date d\'entrée')))
    const budget = premier(fiches.map((f) => nombreDe(f.lue, 'Budget')))
    if (budget !== null && (budget < 0 || budget >= 1e10)) signaler(ref, 'bloquante', 'budget_invalide', `Budget hors limites : ${budget}`)

    const optionsExploitation = fiches.map((f) => optionsDe(f.lue, 'Exploitation')).find((o) => o.length) ?? []
    const exploitations = new Set<'lld' | 'lcd' | 'rp'>()
    for (const o of optionsExploitation) {
      const e = exploitation(o)
      if (e) exploitations.add(e)
      else signaler(ref, 'bloquante', 'exploitation_inconnue', `Exploitation inconnue de la table de reprise : « ${o} »`)
    }
    if (exploitations.size === 1 && exploitations.has('rp')) signaler(ref, 'a_verifier', 'exploitation_rp_seule', 'Seule exploitation recherchée : résidence principale (nature à vérifier)')

    const nomsVilles = fiches.map((f) => optionsDe(f.lue, 'Villes')).find((v) => v.length) ?? []
    let indifferente = false
    const villes = new Set<string>()
    const horsCatalogue = new Set<string>()
    for (const v of nomsVilles) {
      if (villeIndifferente(v)) { indifferente = true; continue }
      const trouvee = villeDuCatalogue(v, catalogue)
      if (trouvee) villes.add(trouvee.id)
      else {
        horsCatalogue.add(v)
        signaler(ref, 'info', 'ville_hors_catalogue', `Ville hors catalogue, gardée en texte : ${v}`)
      }
    }

    // Notes : Informations de la page principale, celles des autres pages si elles diffèrent, puis ce que la
    // reprise n'a pas pu ranger ailleurs
    const informations: string[] = []
    fiches.forEach((f, i) => {
      const t = texteDe(f.lue, 'Informations')
      if (!t || informations.some((x) => x === t || x.endsWith(` : ${t}`))) return
      informations.push(i === 0 ? t : `Notion (${LIBELLE[f.base]}) : ${t}`)
    })
    const notes = [...informations, ...notesTechniques].join('\n\n') || null
    if (notes && notes.length > 5000) signaler(ref, 'bloquante', 'notes_trop_longues', `Notes de ${notes.length} caractères (5 000 au plus)`)

    // Campagne partenaires d'octobre 2025 : statuts rangés sur le client
    const statutsCampagne = campagne.map((c) => ({
      assurance_emprunteur: statusDe(c.lue, 'Assurance prêt'),
      expert_comptable: statusDe(c.lue, 'Fiscalité'),
      statut: statusDe(c.lue, 'État'),
    }))
    if (new Set(statutsCampagne.map((s) => JSON.stringify(s))).size > 1) {
      signaler(ref, 'a_verifier', 'campagne_plusieurs_lignes', `${statutsCampagne.length} lignes de la campagne partenaires aux statuts différents : la première est gardée`)
    }

    const importNotion: Record<string, unknown> = {
      pages: toutes.map((p) => p.role === 'operation'
        ? { base: p.base, page_id: p.page_id, role: p.role, cree_le: p.lue.cree_le, client: nomDeLaPage(p.lue) }
        : { base: p.base, page_id: p.page_id, role: p.role, cree_le: p.lue.cree_le, proprietes: p.lue.proprietes }),
      ...(statutsCampagne.length ? { campagne_partenaires_2025: statutsCampagne[0] } : {}),
    }
    const creeLe = d.origine === 'operation'
      ? operations.map((o) => o.lue.cree_le).sort()[0]
      : principale.lue.cree_le

    return {
      dossier: d.id,
      principale: ref,
      pages: toutes.map((p) => ({ base: p.base, page_id: p.page_id, role: p.role })),
      client: {
        type_client: societe ? 'societe' : 'particulier',
        nom,
        statut,
        charge_id: charge?.id ?? null,
        date_signature_contrat: date,
        budget,
        exploitations_recherchees: ORDRE_EXPLOITATIONS.filter((e) => exploitations.has(e)),
        ville_indifferente: indifferente,
        villes_hors_catalogue: [...horsCatalogue].sort(),
        notes,
        origine: 'inconnue',
        a_completer: d.aCompleter,
        notion_id: d.origine === 'operation' ? null : principale.page_id,
        import_notion: importNotion,
        created_at: creeLe,
      },
      contacts: contacts.map((c) => ({ prenom: c.prenom, nom: c.nom, email: c.email, telephone: c.telephone, est_principal: c.est_principal })),
      villes: [...villes].sort(),
      sansCharge,
    }
  }
}
