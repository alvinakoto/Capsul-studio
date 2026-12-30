import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { ecritureVerifiee, EcritureRefusee } from '@/lib/supabase/ecriture'
import type { Compte } from '@/lib/supabase/charge'
import { adresseNue, erreurAdresse } from '@/lib/data/mails'
import {
  LIBELLES_STATUT_CLIENT, estClientActif, type Exploitation, type Origine, type OrigineSaisie, type StatutClient, type TypeClient,
} from '@/lib/data/suivi'
import { PAYS_PAR_DEFAUT, exempleTelephone, paysTelephone, telephoneE164, telephonePourSaisie } from '@/lib/utils/telephone'
import { aujourdhuiParis } from '@/lib/utils/dates'

// ============================================================
// Clients, personnes et villes recherchées (v2, sprint 1)
// ============================================================
// Point unique de lecture, d'écriture et de conversion (ligne snake_case → types
// de l'app), sur le modèle de lib/supabase/villes.ts. Schéma :
// supabase/migrations/*_v2_squelette.sql ; droits (option 2) et gardes :
// *_v2_droits_clients.sql ; creer_client et clients_similaires : *_v2_rpc_clients.sql.
//
// Droits (option 2) : tout membre actif lit tout ; modifient un client son
// chargé, les intervenants de ses opérations et les admins, ou tout membre actif
// tant que le client n'a pas de chargé actif. La base fait foi (RLS, triggers) :
// l'écran ne fait que prévoir ses refus pour afficher les champs en lecture.
// Toute modification passe par ecritureVerifiee : une écriture refusée par la
// RLS (0 ligne, sans erreur) affiche « Échec », jamais « Enregistré ».
// Les fonctions lèvent les erreurs telles quelles ; messageErreurClient() les
// traduit pour l'écran.

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Personne {
  id: string
  clientId: string
  prenom: string | null
  nom: string | null
  email: string | null
  /** Format E.164 (« +33612345678 ») : lib/utils/telephone.ts pour l'afficher. */
  telephone: string | null
  principale: boolean
  creeLe: string
}

export interface Client {
  id: string
  typeClient: TypeClient
  /** Nom affiché tel quel (« Martin et Alexis T. »). */
  nom: string
  /** Statut saisi. Sous offre et Sous projet, déduits des opérations, arrivent au sprint 2. */
  statut: StatutClient
  /** Vide ou compte inactif : client « à attribuer ». */
  chargeId: string | null
  dateSignature: string | null
  budget: number | null
  exploitations: Exploitation[]
  villeIndifferente: boolean
  villesHorsCatalogue: string[]
  notes: string | null
  /** « inconnue » seulement pour un client repris de Notion. */
  origine: Origine
  apporteurPartenaireId: string | null
  parrainClientId: string | null
  originePrecision: string | null
  aCompleter: boolean
  creeLe: string
  modifieLe: string
  /** La personne principale d'abord, puis par date d'ajout. */
  personnes: Personne[]
  /** Villes du catalogue recherchées (client_villes). */
  villeIds: string[]
}

/** Limites des contraintes de la base (et de l'écran pour les villes hors catalogue). */
export const LIMITES_CLIENT = {
  nomMin: 2,
  nom: 120,
  notes: 5000,
  originePrecision: 200,
  prenom: 60,
  nomPersonne: 80,
  villeHorsCatalogue: 80,
  villesHorsCatalogue: 20,
  /** numeric(12,2) */
  budgetMax: 9_999_999_999.99,
} as const

// ─── Conversion des lignes ────────────────────────────────────────────────────

interface LigneContact {
  id: string
  client_id: string
  prenom: string | null
  nom: string | null
  email: string | null
  telephone: string | null
  est_principal: boolean
  created_at: string
}

interface LigneClient {
  id: string
  type_client: string
  nom: string
  statut: string
  charge_id: string | null
  date_signature_contrat: string | null
  budget: number | string | null
  exploitations_recherchees: string[] | null
  ville_indifferente: boolean
  villes_hors_catalogue: string[] | null
  notes: string | null
  origine: string
  apporteur_partenaire_id: string | null
  parrain_client_id: string | null
  origine_precision: string | null
  a_completer: boolean
  created_at: string
  updated_at: string
  contacts?: LigneContact[] | null
  client_villes?: { ville_id: string }[] | null
}

// Listes de colonnes explicites : jamais import_notion (ligne brute de la reprise), ni les colonnes d'audit
const COLONNES_PERSONNE = 'id, client_id, prenom, nom, email, telephone, est_principal, created_at'
const COLONNES_CLIENT =
  'id, type_client, nom, statut, charge_id, date_signature_contrat, budget, exploitations_recherchees, ' +
  'ville_indifferente, villes_hors_catalogue, notes, origine, apporteur_partenaire_id, parrain_client_id, ' +
  'origine_precision, a_completer, created_at, updated_at'
const SELECTION_CLIENT = `${COLONNES_CLIENT}, contacts(${COLONNES_PERSONNE}), client_villes(ville_id)`

export function ligneVersContact(l: LigneContact): Personne {
  return {
    id: l.id,
    clientId: l.client_id,
    prenom: l.prenom,
    nom: l.nom,
    email: l.email,
    telephone: l.telephone,
    principale: l.est_principal,
    creeLe: l.created_at,
  }
}

const parPrincipaleEtDate = (a: Personne, b: Personne) =>
  Number(b.principale) - Number(a.principale) || a.creeLe.localeCompare(b.creeLe)

export function ligneVersClient(l: LigneClient): Client {
  return {
    id: l.id,
    typeClient: l.type_client as TypeClient,
    nom: l.nom,
    statut: l.statut as StatutClient,
    chargeId: l.charge_id,
    dateSignature: l.date_signature_contrat,
    budget: l.budget === null || l.budget === '' ? null : Number(l.budget),
    exploitations: (l.exploitations_recherchees ?? []) as Exploitation[],
    villeIndifferente: l.ville_indifferente,
    villesHorsCatalogue: l.villes_hors_catalogue ?? [],
    notes: l.notes,
    origine: l.origine as Origine,
    apporteurPartenaireId: l.apporteur_partenaire_id,
    parrainClientId: l.parrain_client_id,
    originePrecision: l.origine_precision,
    aCompleter: l.a_completer,
    creeLe: l.created_at,
    modifieLe: l.updated_at,
    personnes: (l.contacts ?? []).map(ligneVersContact).sort(parPrincipaleEtDate),
    villeIds: (l.client_villes ?? []).map((v) => v.ville_id),
  }
}

const parNom = (a: { nom: string }, b: { nom: string }) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })

/** Nom d'une personne pour l'écran : « Hugo MARTIN ». */
export function nomPersonne(p: { prenom: string | null; nom: string | null }): string {
  return [p.prenom, p.nom].filter((t) => t && t.trim()).join(' ')
}

// ─── Saisie : personnes ───────────────────────────────────────────────────────

export interface SaisiePersonne {
  prenom: string
  nom: string
  telephone: string
  /** Pays du numéro (code ISO, « FR » par défaut) : compte pour un numéro écrit sans son indicatif. */
  pays: string
  email: string
}

export const PERSONNE_VIDE: SaisiePersonne = { prenom: '', nom: '', telephone: '', pays: PAYS_PAR_DEFAUT, email: '' }

/** Même règle que la contrainte de contacts.email. Une saisie passe par erreurAdresse, plus stricte : celle d'un envoi. */
export const EMAIL_VALIDE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Adresse saisie ou collée → telle que la base l'attend (minuscules, sans rien autour), null si vide. */
export function normaliserEmail(saisie: string | null | undefined): string | null {
  return adresseNue(saisie ?? '') || null
}

/** Personne enregistrée → saisie : le pays du numéro et le numéro écrit comme dans ce pays (« 06 12 34 56 78 »). */
export function saisieDepuisPersonne(p: Personne): SaisiePersonne {
  return { prenom: p.prenom ?? '', nom: p.nom ?? '', ...telephonePourSaisie(p.telephone), email: p.email ?? '' }
}

export function personneVide(p: SaisiePersonne): boolean {
  return !p.prenom.trim() && !p.nom.trim() && !p.telephone.trim() && !p.email.trim()
}

/** Erreurs d'une personne saisie, par champ (objet vide : enregistrable). */
export function erreursPersonne(p: SaisiePersonne): Partial<Record<keyof SaisiePersonne, string>> {
  const erreurs: Partial<Record<keyof SaisiePersonne, string>> = {}
  if (!p.prenom.trim() && !p.nom.trim()) erreurs.prenom = 'Indiquez au moins un prénom ou un nom.'
  else if (p.prenom.trim().length > LIMITES_CLIENT.prenom) erreurs.prenom = `${LIMITES_CLIENT.prenom} caractères au plus.`
  if (p.nom.trim().length > LIMITES_CLIENT.nomPersonne) erreurs.nom = `${LIMITES_CLIENT.nomPersonne} caractères au plus.`
  if (p.telephone.trim() && !telephoneE164(p.telephone, p.pays)) {
    const pays = paysTelephone(p.pays)
    erreurs.telephone = pays.code === PAYS_PAR_DEFAUT
      ? 'Numéro non reconnu : 06 12 34 56 78. À l’étranger, choisissez d’abord le pays.'
      : `Numéro non reconnu (${pays.nom}, +${pays.indicatif}). Exemple : ${exempleTelephone(pays.code)}.`
  }
  const mail = normaliserEmail(p.email) ? erreurAdresse(p.email) : null
  if (mail) erreurs.email = mail
  return erreurs
}

/** Saisie refusée avant tout envoi à la base (message déjà rédigé pour l'écran). */
export class SaisieInvalide extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SaisieInvalide'
  }
}

/** Personne saisie → colonnes de contacts. Lève SaisieInvalide si la saisie n'est pas enregistrable. */
export function personneVersColonnes(p: SaisiePersonne) {
  const erreurs = Object.values(erreursPersonne(p))
  if (erreurs.length > 0) throw new SaisieInvalide(erreurs[0])
  return {
    prenom: p.prenom.trim() || null,
    nom: p.nom.trim() || null,
    email: normaliserEmail(p.email),
    telephone: p.telephone.trim() ? telephoneE164(p.telephone, p.pays) : null,
  }
}

/** « Hugo et Katelyne MARTIN », « Hugo MARTIN et Katelyne DUPONT » : nom affiché proposé d'après les personnes. */
export function nomClientSuggere(personnes: SaisiePersonne[]): string {
  const remplies = personnes
    .map((p) => ({ prenom: p.prenom.trim(), nom: p.nom.trim() }))
    .filter((p) => p.prenom || p.nom)
  if (remplies.length === 0) return ''
  const enumerer = (mots: string[]) =>
    mots.length < 2 ? mots.join('') : `${mots.slice(0, -1).join(', ')} et ${mots[mots.length - 1]}`
  const famille = remplies[0].nom
  const memeFamille = !!famille && remplies.every((p) => p.nom.localeCompare(famille, 'fr', { sensitivity: 'base' }) === 0)
  if (remplies.length > 1 && memeFamille) {
    return `${enumerer(remplies.map((p) => p.prenom).filter(Boolean))} ${famille}`.trim()
  }
  return enumerer(remplies.map((p) => `${p.prenom} ${p.nom}`.trim()))
}

// ─── Saisie : critères, origine ───────────────────────────────────────────────

export interface SaisieCriteres {
  budget: number | ''
  exploitations: Exploitation[]
  /** Villes du catalogue, triées. */
  villeIds: string[]
  villeIndifferente: boolean
  villesHorsCatalogue: string[]
}

export const CRITERES_VIDES: SaisieCriteres = {
  budget: '', exploitations: [], villeIds: [], villeIndifferente: false, villesHorsCatalogue: [],
}

export function criteresDepuisClient(c: Client): SaisieCriteres {
  return {
    budget: c.budget ?? '',
    exploitations: c.exploitations,
    villeIds: [...c.villeIds].sort(),
    villeIndifferente: c.villeIndifferente,
    villesHorsCatalogue: c.villesHorsCatalogue,
  }
}

export function erreurBudget(budget: number | ''): string | null {
  if (budget === '') return null
  if (!Number.isFinite(budget) || budget < 0) return 'Le budget ne peut pas être négatif.'
  if (budget > LIMITES_CLIENT.budgetMax) return 'Montant trop élevé.'
  return null
}

// ─── Saisie : nom affiché, date de signature ──────────────────────────────────
// Partagés par le bloc Dossier de la fiche et la modification rapide des listes.

/** Nom affiché d'un client (contrainte clients_nom). */
export function erreurNomClient(nom: string): string | null {
  const n = nom.trim().length
  return n < LIMITES_CLIENT.nomMin || n > LIMITES_CLIENT.nom ? `De ${LIMITES_CLIENT.nomMin} à ${LIMITES_CLIENT.nom} caractères.` : null
}

/**
 * Date de signature du contrat (« 2026-12-04 » ou vide), contrôlée seulement si elle change : un client
 * repris de Notion peut ne pas en avoir. Obligatoire sauf pour un client interne, jamais dans le futur.
 */
export function erreurDateSignature(
  saisie: string, initiale: string, typeClient: TypeClient, aujourdhui: string = aujourdhuiParis(),
): string | null {
  if (saisie === initiale) return null
  if (!saisie) return typeClient === 'interne' ? null : 'Obligatoire, sauf pour un client interne.'
  return saisie > aujourdhui ? 'Pas dans le futur.' : null
}

export interface SaisieOrigine {
  /** null tant qu'aucune origine n'est choisie ; « inconnue » seulement pour un client repris. */
  origine: Origine | null
  apporteurPartenaireId: string
  parrainClientId: string
  originePrecision: string
}

export const ORIGINE_VIDE: SaisieOrigine = { origine: null, apporteurPartenaireId: '', parrainClientId: '', originePrecision: '' }

export function origineDepuisClient(c: Client): SaisieOrigine {
  return {
    origine: c.origine,
    apporteurPartenaireId: c.apporteurPartenaireId ?? '',
    parrainClientId: c.parrainClientId ?? '',
    originePrecision: c.originePrecision ?? '',
  }
}

export function erreursOrigine(o: SaisieOrigine): Partial<Record<'origine' | 'apporteur' | 'originePrecision', string>> {
  const erreurs: Partial<Record<'origine' | 'apporteur' | 'originePrecision', string>> = {}
  if (!o.origine) erreurs.origine = 'Choisissez l’origine du client.'
  if (o.origine === 'partenaire' && !o.apporteurPartenaireId) erreurs.apporteur = 'Choisissez le partenaire apporteur.'
  if (o.originePrecision.trim().length > LIMITES_CLIENT.originePrecision) {
    erreurs.originePrecision = `${LIMITES_CLIENT.originePrecision} caractères au plus.`
  }
  return erreurs
}

// ─── Modification d'un client ─────────────────────────────────────────────────

export interface ModificationClient {
  nom?: string
  typeClient?: TypeClient
  statut?: StatutClient
  dateSignature?: string | null
  budget?: number | null
  exploitations?: Exploitation[]
  villeIndifferente?: boolean
  villesHorsCatalogue?: string[]
  notes?: string | null
  origine?: OrigineSaisie
  apporteurPartenaireId?: string | null
  parrainClientId?: string | null
  originePrecision?: string | null
  chargeId?: string | null
  aCompleter?: boolean
}

// Colonnes de clients : ce sont aussi les clés que creer_client accepte (sauf a_completer, qu'elle refuse)
const COLONNE: { [K in keyof Required<ModificationClient>]: string } = {
  nom: 'nom',
  typeClient: 'type_client',
  statut: 'statut',
  dateSignature: 'date_signature_contrat',
  budget: 'budget',
  exploitations: 'exploitations_recherchees',
  villeIndifferente: 'ville_indifferente',
  villesHorsCatalogue: 'villes_hors_catalogue',
  notes: 'notes',
  origine: 'origine',
  apporteurPartenaireId: 'apporteur_partenaire_id',
  parrainClientId: 'parrain_client_id',
  originePrecision: 'origine_precision',
  chargeId: 'charge_id',
  aCompleter: 'a_completer',
}

function versColonnes(m: ModificationClient): Record<string, unknown> {
  const colonnes: Record<string, unknown> = {}
  for (const [cle, valeur] of Object.entries(m) as [keyof ModificationClient, unknown][]) {
    if (valeur !== undefined) colonnes[COLONNE[cle]] = valeur
  }
  return colonnes
}

/** Critères saisis → colonnes de clients (les villes du catalogue passent par modifierVillesClient). */
export function criteresVersModification(c: SaisieCriteres): ModificationClient {
  return {
    budget: c.budget === '' ? null : Math.round(c.budget * 100) / 100,
    exploitations: c.exploitations,
    villeIndifferente: c.villeIndifferente,
    villesHorsCatalogue: c.villesHorsCatalogue,
  }
}

/**
 * Origine saisie → colonnes. L'apporteur ne vaut que pour l'origine
 * « partenaire », le parrain que pour une recommandation. null si l'origine
 * n'est pas encore choisie, ou reste « inconnue » (réservée à la reprise).
 */
export function origineVersModification(o: SaisieOrigine): ModificationClient | null {
  if (!o.origine || o.origine === 'inconnue') return null
  return {
    origine: o.origine,
    apporteurPartenaireId: o.origine === 'partenaire' ? o.apporteurPartenaireId || null : null,
    parrainClientId: o.origine === 'recommandation_client' ? o.parrainClientId || null : null,
    originePrecision: o.originePrecision.trim() || null,
  }
}

// ─── Droits, tels que la base les applique (option 2) ─────────────────────────

/** Chargé absent ou compte inactif : le client est « à attribuer ». */
export function sansChargeActif(chargeId: string | null, comptes: Compte[]): boolean {
  return !chargeId || !comptes.some((c) => c.id === chargeId && c.actif)
}

/**
 * Prévision de private.peut_modifier_client : compte actif, et admin, chargé du
 * client, intervenant de l'une de ses opérations (`intervient`, lu par
 * intervientSurClient ou clientsOuJInterviens, lib/supabase/operations.ts), ou
 * client sans chargé actif.
 */
export function peutModifierClient(chargeId: string | null, moi: Compte | null, comptes: Compte[], intervient = false): boolean {
  return !!moi && moi.actif && (moi.admin || chargeId === moi.id || intervient || sansChargeActif(chargeId, comptes))
}

/**
 * Prévision de b_clients_avant (reattribution_reservee) : un chargé actif ne
 * change que par lui-même ou par un admin ; sans chargé actif, tout membre actif
 * attribue le client. Un intervenant peut modifier le client, pas le réattribuer.
 */
export function peutReattribuerClient(chargeId: string | null, moi: Compte | null, comptes: Compte[]): boolean {
  return !!moi && moi.actif && (moi.admin || chargeId === moi.id || sansChargeActif(chargeId, comptes))
}

// ─── Lecture ──────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Tous les clients (stade « client » : les prospects de la Phase 2 n'y sont pas), triés par nom. */
export async function listerClients(): Promise<Client[]> {
  const { data, error } = await createClient().from('clients').select(SELECTION_CLIENT).eq('stade', 'client')
  if (error) throw error
  return (data as unknown as LigneClient[]).map(ligneVersClient).sort(parNom)
}

/** Un client avec ses personnes et ses villes ; null s'il n'existe pas (ou identifiant mal formé). */
export async function chargerClient(id: string): Promise<Client | null> {
  if (!UUID.test(id)) return null
  const { data, error } = await createClient().from('clients').select(SELECTION_CLIENT).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? ligneVersClient(data as unknown as LigneClient) : null
}

/**
 * Statut affiché de chaque client (vue clients_liste, sprint 2) : Sous projet, Sous
 * offre ou Standby déduits de ses opérations, sinon le statut saisi. Jamais écrit.
 */
export async function statutsAffiches(): Promise<Map<string, string>> {
  const { data, error } = await createClient().from('clients_liste').select('id, statut_affiche')
  if (error) throw error
  return new Map((data as { id: string; statut_affiche: string }[]).map((l) => [l.id, l.statut_affiche]))
}

/** Statut affiché d'un client (sa fiche, relu après chaque changement) ; null s'il est introuvable. */
export async function statutAfficheDe(id: string): Promise<string | null> {
  if (!UUID.test(id)) return null
  const { data, error } = await createClient().from('clients_liste').select('statut_affiche').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as { statut_affiche: string } | null)?.statut_affiche ?? null
}

/**
 * Clients actifs sans chargé (absent, ou compte désactivé) et clients actifs à compléter : les mêmes que les filtres
 * « Sans chargé » et « À compléter » de l'écran Clients.
 */
export async function compterClientsATraiter(supabase: SupabaseClient = createClient()): Promise<{ sansCharge: number; aCompleter: number }> {
  const actifs = Object.keys(LIBELLES_STATUT_CLIENT).filter(estClientActif)
  const compter = (colonne: 'a_attribuer' | 'a_completer') =>
    supabase.from('clients_liste').select('id', { count: 'exact', head: true }).eq('stade', 'client').in('statut_affiche', actifs).eq(colonne, true)
  const [sansCharge, aCompleter] = await Promise.all([compter('a_attribuer'), compter('a_completer')])
  if (sansCharge.error) throw sansCharge.error
  if (aCompleter.error) throw aCompleter.error
  return { sansCharge: sansCharge.count ?? 0, aCompleter: aCompleter.count ?? 0 }
}

/** Chargé de chaque client : les droits d'une opération en dépendent (peutModifierOperation). */
export async function chargesDesClients(): Promise<Map<string, string | null>> {
  const { data, error } = await createClient().from('clients').select('id, charge_id')
  if (error) throw error
  return new Map((data as { id: string; charge_id: string | null }[]).map((l) => [l.id, l.charge_id]))
}

/** Noms des clients, pour choisir un parrain. */
export async function listerNomsClients(): Promise<{ id: string; nom: string }[]> {
  const { data, error } = await createClient().from('clients').select('id, nom').eq('stade', 'client')
  if (error) throw error
  return (data as { id: string; nom: string }[]).sort(parNom)
}

// ─── Création (creer_client) et doublons (clients_similaires) ─────────────────

export interface NouveauClient {
  nom: string
  dateSignature: string | null
  /** null : client sans chargé, à attribuer. */
  chargeId: string | null
  origine: SaisieOrigine
  criteres: SaisieCriteres
  /** La première est la personne principale ; une personne entièrement vide est ignorée. */
  personnes: SaisiePersonne[]
}

/**
 * Crée le client, ses personnes et ses villes recherchées en une transaction
 * (public.creer_client, avec les droits de l'appelant), le chargé posé en
 * dernier : on peut créer un client pour un collègue. Rend son identifiant.
 */
export async function creerClient(saisie: NouveauClient): Promise<string> {
  const origine = origineVersModification(saisie.origine)
  if (!origine) throw new SaisieInvalide(ERREURS_NOMMEES.origine_obligatoire)
  const p_client = versColonnes({
    nom: saisie.nom.trim(),
    dateSignature: saisie.dateSignature,
    chargeId: saisie.chargeId,
    ...origine,
    ...criteresVersModification(saisie.criteres),
  })
  const p_contacts = saisie.personnes
    .filter((p) => !personneVide(p))
    .map((p, i) => ({ ...personneVersColonnes(p), est_principal: i === 0 }))
  const { data, error } = await createClient().rpc('creer_client', {
    p_client,
    p_contacts,
    p_villes: saisie.criteres.villeIds,
  })
  if (error) throw error
  return data as string
}

export interface ClientSimilaire {
  id: string
  nom: string
  chargeNom: string | null
  motif: 'email' | 'telephone' | 'nom'
  score: number
}

/**
 * Au plus 5 clients proches (même mail, même téléphone, ou nom voisin sans
 * accents ni casse, dans n'importe quel ordre). Les mails et téléphones non
 * valides sont ignorés ; rien n'est demandé sans critère exploitable.
 */
export async function clientsSimilaires(nom: string, emails: string[], telephones: string[]): Promise<ClientSimilaire[]> {
  const p_nom = nom.trim()
  const p_emails = [...new Set(emails.map(normaliserEmail).filter((e): e is string => !!e && EMAIL_VALIDE.test(e)))]
  const p_telephones = [...new Set(telephones.map((t) => telephoneE164(t)).filter((t): t is string => !!t))]
  if (p_nom.length < 2 && p_emails.length === 0 && p_telephones.length === 0) return []
  const { data, error } = await createClient().rpc('clients_similaires', { p_nom, p_emails, p_telephones })
  if (error) throw error
  return ((data ?? []) as { id: string; nom: string; charge_nom: string | null; motif: string; score: number }[])
    .map((l) => ({ id: l.id, nom: l.nom, chargeNom: l.charge_nom, motif: l.motif as ClientSimilaire['motif'], score: l.score }))
}

// ─── Écriture ─────────────────────────────────────────────────────────────────

const REFUS_CLIENT =
  'Modification refusée : seuls le chargé du client, les intervenants de ses opérations et les admins peuvent le modifier. Rechargez la page pour voir sa dernière version.'
const REFUS_PERSONNE =
  'Modification refusée : vous n’avez pas le droit de modifier ce client, ou cette personne a été retirée entre-temps. Rechargez la page.'

export async function modifierClient(id: string, modification: ModificationClient): Promise<void> {
  const colonnes = versColonnes(modification)
  if (Object.keys(colonnes).length === 0) return
  await ecritureVerifiee(createClient().from('clients').update(colonnes).eq('id', id).select('id'), REFUS_CLIENT)
}

/**
 * Indique ce partenaire comme apporteur de ces clients (origine « Partenaire »), en une seule écriture
 * (écran Partenaires, docs/v2/partenaires/README.md). Le client parrain est retiré, la précision de l'origine
 * gardée. Rend les clients modifiés : la base ignore, sans erreur, ceux que la personne ne peut pas modifier.
 */
export async function indiquerApporteur(clientIds: string[], partenaireId: string): Promise<string[]> {
  const ids = [...new Set(clientIds)]
  if (ids.length === 0) return []
  const { data, error } = await createClient()
    .from('clients')
    .update(versColonnes({ origine: 'partenaire', apporteurPartenaireId: partenaireId, parrainClientId: null }))
    .in('id', ids)
    .select('id')
  if (error) throw error
  return (data as { id: string }[]).map((c) => c.id)
}

export async function ajouterPersonne(clientId: string, saisie: SaisiePersonne, principale: boolean): Promise<Personne> {
  const [ligne] = await ecritureVerifiee(
    createClient()
      .from('contacts')
      .insert({ client_id: clientId, ...personneVersColonnes(saisie), est_principal: principale })
      .select(COLONNES_PERSONNE),
    REFUS_PERSONNE,
  )
  return ligneVersContact(ligne as unknown as LigneContact)
}

export async function modifierPersonne(id: string, saisie: SaisiePersonne): Promise<void> {
  await ecritureVerifiee(
    createClient().from('contacts').update(personneVersColonnes(saisie)).eq('id', id).select('id'),
    REFUS_PERSONNE,
  )
}

/** Pose l'adresse mail d'une personne, et rien d'autre : ce qu'un collègue vient de corriger sur elle reste. */
export async function poserMail(id: string, email: string): Promise<void> {
  await ecritureVerifiee(createClient().from('contacts').update({ email }).eq('id', id).select('id'), REFUS_PERSONNE)
}

export async function retirerPersonne(id: string): Promise<void> {
  await ecritureVerifiee(createClient().from('contacts').delete().eq('id', id).select('id'), REFUS_PERSONNE)
}

/**
 * Change la personne principale : l'ancienne d'abord (une seule principale par
 * client, index unique de la base), puis la nouvelle. Si la seconde écriture
 * échoue, l'ancienne redevient principale.
 */
export async function changerPersonnePrincipale(nouvelleId: string, ancienneId: string | null): Promise<void> {
  const supabase = createClient()
  const marquer = (id: string, principale: boolean) =>
    ecritureVerifiee(supabase.from('contacts').update({ est_principal: principale }).eq('id', id).select('id'), REFUS_PERSONNE)
  if (ancienneId) await marquer(ancienneId, false)
  try {
    await marquer(nouvelleId, true)
  } catch (err) {
    if (ancienneId) await marquer(ancienneId, true).catch(() => undefined)
    throw err
  }
}

/** Villes du catalogue recherchées : retire puis ajoute (clé primaire client + ville). */
export async function modifierVillesClient(clientId: string, ajouts: string[], retraits: string[]): Promise<void> {
  const supabase = createClient()
  if (retraits.length > 0) {
    await ecritureVerifiee(
      supabase.from('client_villes').delete().eq('client_id', clientId).in('ville_id', retraits).select('ville_id'),
      REFUS_CLIENT,
    )
  }
  if (ajouts.length > 0) {
    await ecritureVerifiee(
      supabase.from('client_villes').insert(ajouts.map((ville_id) => ({ client_id: clientId, ville_id }))).select('ville_id'),
      REFUS_CLIENT,
    )
  }
}

// ─── Traduction des erreurs ───────────────────────────────────────────────────
// Les fonctions et triggers de la base lèvent des erreurs nommées (raise
// exception 'acces_refuse'…) ; les contraintes, des codes PostgreSQL dont le
// message nomme la contrainte. Un message non reconnu est montré entre
// parenthèses plutôt que masqué.

const ERREURS_NOMMEES: Record<string, string> = {
  acces_refuse: 'Votre compte n’est pas activé : demandez à Alvin ou à Lucas de l’activer.',
  compte_inactif: 'Ce chargé n’a plus de compte actif : choisissez quelqu’un d’autre.',
  reattribution_reservee: 'Seuls le chargé en place et les admins peuvent confier ce client à quelqu’un d’autre.',
  client_invalide: 'Les informations du client sont mal formées. Rechargez la page, puis réessayez.',
  personnes_invalides: 'Les personnes du client sont mal formées. Rechargez la page, puis réessayez.',
  nom_obligatoire: 'Le nom du client est obligatoire.',
  ecriture_refusee: 'Le chargé n’a pas pu être attribué : le client n’a pas été créé. Réessayez.',
  origine_obligatoire: 'Choisissez l’origine du client : « inconnue » est réservée à la reprise de Notion.',
  identifiant_fige: 'Cet identifiant ne se modifie pas.',
}

// Doublons (23505), par contrainte ou index unique
const DOUBLONS: [string, string][] = [
  ['contacts_un_principal', 'Ce client a déjà une personne principale.'],
  ['contacts_email_client', 'Cette adresse mail est déjà celle d’une autre personne de ce client.'],
  ['contacts_hubspot_id', 'Cette personne est déjà rattachée à un autre contact HubSpot.'],
  ['client_villes', 'Cette ville est déjà dans les critères du client.'],
  ['partenaires_nom', 'Ce partenaire existe déjà (peut-être désactivé) : choisissez-le dans la liste.'],
]

// Valeurs refusées (23514), par contrainte CHECK
const VALEURS_REFUSEES: [string, string][] = [
  ['contacts_email', 'Adresse mail invalide : vérifiez-la (exemple : prenom.nom@exemple.fr).'],
  ['contacts_telephone', 'Numéro de téléphone invalide : vérifiez-le (exemple : 06 12 34 56 78).'],
  ['contacts_prenom_ou_nom', 'Chaque personne a au moins un prénom ou un nom.'],
  ['contacts_prenom', `Prénom : ${LIMITES_CLIENT.prenom} caractères au plus.`],
  ['contacts_nom', `Nom d’une personne : ${LIMITES_CLIENT.nomPersonne} caractères au plus.`],
  ['clients_signature_ou_reprise', 'La date de signature du contrat est obligatoire (sauf pour un client interne).'],
  ['clients_origine_partenaire', 'Choisissez le partenaire apporteur.'],
  ['clients_parrain', 'Un client ne peut pas être son propre parrain.'],
  ['clients_nom', `Le nom du client fait de ${LIMITES_CLIENT.nomMin} à ${LIMITES_CLIENT.nom} caractères.`],
  ['clients_budget', 'Le budget ne peut pas être négatif.'],
  ['clients_notes', `Notes : ${LIMITES_CLIENT.notes.toLocaleString('fr-FR')} caractères au plus.`],
  ['clients_origine_precision', `Précision de l’origine : ${LIMITES_CLIENT.originePrecision} caractères au plus.`],
  ['partenaires_nom', 'Le nom du partenaire fait de 2 à 120 caractères.'],
]

// Élément choisi qui n'existe plus (23503), par clé étrangère
const ELEMENTS_DISPARUS: [string, string][] = [
  ['client_villes_ville_id', 'Une ville choisie n’est plus au catalogue. Rechargez la page.'],
  ['clients_apporteur_partenaire_id', 'Le partenaire choisi n’existe plus. Rechargez la page.'],
  ['clients_parrain_client_id', 'Le client parrain n’existe plus. Rechargez la page.'],
  ['clients_charge_id', 'Le chargé choisi n’existe pas. Rechargez la page.'],
]

/** Code, message et détail d'une erreur de la base (ou d'une chaîne). Partagé avec lib/supabase/operations.ts. */
export function lireErreur(err: unknown): { code: string; message: string; details: string } {
  if (err && typeof err === 'object') {
    const e = err as { code?: unknown; message?: unknown; details?: unknown }
    return {
      code: typeof e.code === 'string' ? e.code : '',
      message: typeof e.message === 'string' ? e.message : '',
      details: typeof e.details === 'string' ? e.details : '',
    }
  }
  return { code: '', message: typeof err === 'string' ? err : '', details: '' }
}

/** Message de la première contrainte de `table` dont le nom commence le nom cité par l'erreur. */
export function parContrainte(table: [string, string][], message: string, defaut: string): string {
  const contrainte = message.match(/constraint "([^"]+)"/)?.[1] ?? ''
  return table.find(([prefixe]) => contrainte.startsWith(prefixe))?.[1] ?? defaut
}

/** Erreur levée par ce module (ou par la base) → message en français pour l'écran. */
export function messageErreurClient(err: unknown): string {
  if (err instanceof EcritureRefusee || err instanceof SaisieInvalide) return err.message
  const { code, message, details } = lireErreur(err)

  const nom = message.trim()
  if (nom === 'champ_non_autorise') {
    return `Champ refusé par la base (${details || 'inconnu'}). Rechargez la page ; si l’erreur revient, prévenez Alvin.`
  }
  if (ERREURS_NOMMEES[nom]) return ERREURS_NOMMEES[nom]

  switch (code) {
    case '23505': return parContrainte(DOUBLONS, message, 'Cette valeur existe déjà.')
    case '23514': return parContrainte(VALEURS_REFUSEES, message, 'Une valeur saisie est refusée par la base : vérifiez les champs.')
    case '23503': return parContrainte(ELEMENTS_DISPARUS, message, 'Un élément choisi n’existe plus. Rechargez la page.')
    case '42501': return 'Vous n’avez pas le droit de modifier ce client : son chargé, les intervenants de ses opérations et les admins le peuvent.'
    case '22P02': return 'Valeur mal formée. Rechargez la page, puis réessayez.'
    case '22003': return 'Montant trop élevé.'
    case '22007':
    case '22008': return 'Date invalide.'
    case '57014': return 'La base a mis trop de temps à répondre. Réessayez.'
    case 'PGRST301':
    case 'PGRST303': return 'Votre session a expiré : reconnectez-vous.'
  }
  if (/fetch|network|load failed/i.test(message)) return 'Connexion impossible : vérifiez le réseau, puis réessayez.'
  if (/jwt/i.test(message)) return 'Votre session a expiré : reconnectez-vous.'
  return `Enregistrement impossible${message ? ` (${message})` : ''}.`
}
