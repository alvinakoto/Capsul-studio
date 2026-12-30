import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { ecritureVerifiee, EcritureRefusee } from '@/lib/supabase/ecriture'
import type { Compte } from '@/lib/supabase/charge'
import { lireErreur, messageErreurClient, parContrainte, sansChargeActif } from '@/lib/supabase/clients'
import {
  DATES_OPERATION, MONTANTS_OPERATION, rangEtape,
  type DateOperation, type Etape, type ModeFinancement, type MontantOperation, type MotifAbandon, type NatureOperation,
  type RoleIntervenant, type RolePartenaireOperation, type StatutOperation,
} from '@/lib/data/suivi'
import { aujourdhuiParis } from '@/lib/utils/dates'
import { PAGE_FIL } from '@/lib/data/fil'
import { immeubleChiffre, lireImmeuble } from '@/lib/data/immeuble'
import { versionFiche } from '@/lib/data/mails'

// ============================================================
// Opérations, intervenants, partenaires d'opération et fil (v2, sprint 2)
// ============================================================
// Point unique de lecture, d'écriture et de conversion, sur le modèle de
// lib/supabase/clients.ts. Schéma : *_v2_squelette.sql ; droits (option 2),
// règles, événements et vues : *_v2_operations.sql.
//
// Droits (option 2) : tout membre actif lit tout ; modifient une opération le
// chargé du client, les intervenants de l'une de ses opérations et les admins,
// ou tout membre actif tant que le client n'a pas de chargé actif. « Rejoindre »
// (intervenant « suivi ») est ouvert à tous. La base fait foi : l'écran ne fait
// que prévoir ses refus. Les événements du fil sont écrits par la base seule.

// ─── Types ────────────────────────────────────────────────────────────────────

export type Dates = Record<DateOperation, string | null>
export type Montants = Record<MontantOperation, number | null>
export type ExploitationOperation = 'lld' | 'lcd'

export interface Operation {
  id: string
  clientId: string
  /** Fiche retenue, du même client. */
  ficheId: string | null
  adresse: string
  villeId: string | null
  /** Ville hors catalogue (Albi) ; jamais avec villeId. */
  villeAutre: string | null
  typeBien: string | null
  nature: NatureOperation
  exploitations: ExploitationOperation[]
  projetSupp: boolean
  etape: Etape
  statut: StatutOperation
  motifAbandon: MotifAbandon | null
  /** Référent. */
  chargeId: string | null
  /** Reprise : premier nom de « Personne assignées » dans Notion. */
  chargeHistorique: string | null
  intervenantsHistoriques: string[]
  dates: Dates
  /** Posée par la base au passage en terminée ou abandonnée. */
  dateCloture: string | null
  montants: Montants
  financementMode: ModeFinancement | null
  lienWhatsapp: string | null
  lienCanva: string | null
  lien3d: string | null
  /** Opération reprise de Notion. */
  repriseNotion: boolean
  creeLe: string
  modifieLe: string
}

export interface Intervenant {
  operationId: string
  userId: string
  role: RoleIntervenant
  ajoutePar: string | null
  ajouteLe: string
}

export interface PartenaireOperation {
  operationId: string
  partenaireId: string
  role: RolePartenaireOperation
  creeLe: string
}

/** Une ligne de la vue operations_tableau : l'opération et ce qu'en montre une carte. */
export interface LigneTableau {
  id: string
  clientId: string
  clientNom: string
  adresse: string
  villeId: string | null
  villeNom: string | null
  typeBien: string | null
  nature: NatureOperation
  exploitations: ExploitationOperation[]
  projetSupp: boolean
  etape: Etape
  statut: StatutOperation
  motifAbandon: MotifAbandon | null
  chargeId: string | null
  dateOffreValidee: string | null
  dateCompromis: string | null
  /** Compromis prévu, en Offre validée. */
  dateCompromisPrevue: string | null
  dateLimitePret: string | null
  dateAccordPret: string | null
  dateActePrevue: string | null
  dateActe: string | null
  dateFinTravauxPrevue: string | null
  dateLivraisonPrevue: string | null
  dateCloture: string | null
  /** Hors de la vue : lus à part pour les opérations ouvertes (listerTableau) ; absents : inconnus. */
  dateDebutTravaux?: string | null
  comptant?: boolean
  /** Hors de la vue : lu à part pour la fiche d'un client (listerOperationsClient) ; absent : inconnu. */
  prixAchat?: number | null
  repriseNotion: boolean
  /** Tâches à faire, toutes étapes. */
  tachesOuvertes: number
  /** L'étape en cours a une liste de tâches que personne n'a encore préparée (dossier ouvert avant les tâches). */
  tachesAPreparer: boolean
  derniereActivite: string | null
  creeLe: string
  modifieLe: string
}

/** Un événement du fil (activites de type « evenement » ; les commentaires arrivent au sprint 3). */
export interface Evenement {
  id: number
  clientId: string
  operationId: string | null
  type: 'commentaire' | 'evenement'
  evenement: string | null
  auteurId: string | null
  contenu: string | null
  donnees: Record<string, unknown>
  creeLe: string
  /** Commentaires : comptes mentionnés (relevés par la base), « modifié » et « message supprimé ». */
  mentions: string[]
  modifieLe: string | null
  supprimeLe: string | null
}

/** Fiche d'analyse (projects) vue depuis un client ou une opération. */
export interface FicheResume {
  id: string
  nom: string
  adresse: string | null
  ville: string | null
  typeBien: string | null
  prixAchat: number | null
  chargeId: string
  clientId: string | null
  creeLe: string
  /** Son simulateur a un résultat : sa page propose l'envoi. Sinon, la fiche commerciale aurait des montants vides. */
  simulee: boolean
  archivee: boolean
}

/** Une fiche qu'on peut joindre à un mail ; `version` : ce qui change son PDF (versionFiche, lib/data/mails.ts). */
export type FicheAEnvoyer = FicheResume & { version: string }

export const LIMITES_OPERATION = {
  adresseMin: 3,
  adresse: 200,
  villeAutreMin: 2,
  villeAutre: 80,
  /** numeric(12,2) */
  montantMax: 9_999_999_999.99,
} as const

/** Adresse d'une opération (contrainte operations_adresse). Partagé par la fiche et la modification rapide. */
export function erreurAdresseOperation(adresse: string): string | null {
  const n = adresse.trim().length
  return n < LIMITES_OPERATION.adresseMin || n > LIMITES_OPERATION.adresse
    ? `L’adresse fait de ${LIMITES_OPERATION.adresseMin} à ${LIMITES_OPERATION.adresse} caractères.` : null
}

/** Ville hors catalogue d'une opération (contrainte operations_ville_autre). */
export function erreurVilleAutre(ville: string): string | null {
  const n = ville.trim().length
  return n < LIMITES_OPERATION.villeAutreMin || n > LIMITES_OPERATION.villeAutre
    ? `La ville fait de ${LIMITES_OPERATION.villeAutreMin} à ${LIMITES_OPERATION.villeAutre} caractères.` : null
}

// ─── Conversion des lignes ────────────────────────────────────────────────────

const nombre = (v: number | string | null | undefined): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v)

interface LigneOperation {
  id: string
  client_id: string
  fiche_id: string | null
  adresse: string
  ville_id: string | null
  ville_autre: string | null
  type_bien: string | null
  nature: string
  exploitations: string[] | null
  projet_supp: boolean
  etape: string
  statut: string
  motif_abandon: string | null
  charge_id: string | null
  charge_historique: string | null
  intervenants_historiques: string[] | null
  date_cloture: string | null
  financement_mode: string | null
  lien_whatsapp: string | null
  lien_canva: string | null
  lien_3d: string | null
  notion_id: string | null
  created_at: string
  updated_at: string
  operation_membres?: LigneIntervenant[] | null
  operation_partenaires?: LignePartenaireOperation[] | null
  [colonne: string]: unknown
}

interface LigneIntervenant {
  operation_id: string
  user_id: string
  role: string
  ajoute_par: string | null
  ajoute_le: string
}

interface LignePartenaireOperation {
  operation_id: string
  partenaire_id: string
  role: string
  created_at: string
}

// Listes de colonnes explicites : jamais import_notion (ligne brute de la reprise), ni les colonnes d'audit
const COLONNES_OPERATION = [
  'id', 'client_id', 'fiche_id', 'adresse', 'ville_id', 'ville_autre', 'type_bien', 'nature', 'exploitations',
  'projet_supp', 'etape', 'statut', 'motif_abandon', 'charge_id', 'charge_historique', 'intervenants_historiques',
  ...DATES_OPERATION, 'date_cloture', ...MONTANTS_OPERATION, 'financement_mode', 'lien_whatsapp', 'lien_canva', 'lien_3d',
  'notion_id', 'created_at', 'updated_at',
].join(', ')
const COLONNES_INTERVENANT = 'operation_id, user_id, role, ajoute_par, ajoute_le'
const COLONNES_PARTENAIRE = 'operation_id, partenaire_id, role, created_at'
export const COLONNES_EVENEMENT = 'id, client_id, operation_id, type, evenement, auteur_id, contenu, donnees, created_at, mentions, modifie_le, supprime_le'
// adresse : colonne écrite par le wizard ; address : ancienne colonne, lue en repli
const COLONNES_FICHE = 'id, name, adresse, address, city, type_bien, prix_achat, charge_id, client_id, created_at, status, loyer_cible, immeuble'

export function ligneVersOperation(l: LigneOperation): Operation {
  const dates = Object.fromEntries(DATES_OPERATION.map((d) => [d, (l[d] as string | null) ?? null])) as Dates
  const montants = Object.fromEntries(
    MONTANTS_OPERATION.map((m) => [m, nombre(l[m] as number | string | null)]),
  ) as Montants
  return {
    id: l.id,
    clientId: l.client_id,
    ficheId: l.fiche_id,
    adresse: l.adresse,
    villeId: l.ville_id,
    villeAutre: l.ville_autre,
    typeBien: l.type_bien,
    nature: l.nature as NatureOperation,
    exploitations: (l.exploitations ?? []) as ExploitationOperation[],
    projetSupp: l.projet_supp,
    etape: l.etape as Etape,
    statut: l.statut as StatutOperation,
    motifAbandon: l.motif_abandon as MotifAbandon | null,
    chargeId: l.charge_id,
    chargeHistorique: l.charge_historique,
    intervenantsHistoriques: l.intervenants_historiques ?? [],
    dates,
    dateCloture: l.date_cloture,
    montants,
    financementMode: l.financement_mode as ModeFinancement | null,
    lienWhatsapp: l.lien_whatsapp,
    lienCanva: l.lien_canva,
    lien3d: l.lien_3d,
    repriseNotion: !!l.notion_id,
    creeLe: l.created_at,
    modifieLe: l.updated_at,
  }
}

const ligneVersIntervenant = (l: LigneIntervenant): Intervenant => ({
  operationId: l.operation_id,
  userId: l.user_id,
  role: l.role as RoleIntervenant,
  ajoutePar: l.ajoute_par,
  ajouteLe: l.ajoute_le,
})

const ligneVersPartenaire = (l: LignePartenaireOperation): PartenaireOperation => ({
  operationId: l.operation_id,
  partenaireId: l.partenaire_id,
  role: l.role as RolePartenaireOperation,
  creeLe: l.created_at,
})

interface LigneVueTableau {
  id: string
  client_id: string
  client_nom: string
  adresse: string
  ville_id: string | null
  ville_nom: string | null
  type_bien: string | null
  nature: string
  exploitations: string[] | null
  projet_supp: boolean
  etape: string
  statut: string
  motif_abandon: string | null
  charge_id: string | null
  date_offre_validee: string | null
  date_compromis: string | null
  date_compromis_prevue: string | null
  date_limite_pret: string | null
  date_accord_pret: string | null
  date_acte_prevue: string | null
  date_acte: string | null
  date_fin_travaux_prevue: string | null
  date_livraison_prevue: string | null
  date_cloture: string | null
  reprise_notion: boolean
  taches_ouvertes: number | string | null
  taches_a_preparer?: boolean | null
  derniere_activite: string | null
  created_at: string
  updated_at: string
}

export function ligneVersTableau(l: LigneVueTableau): LigneTableau {
  return {
    id: l.id,
    clientId: l.client_id,
    clientNom: l.client_nom,
    adresse: l.adresse,
    villeId: l.ville_id,
    villeNom: l.ville_nom,
    typeBien: l.type_bien,
    nature: l.nature as NatureOperation,
    exploitations: (l.exploitations ?? []) as ExploitationOperation[],
    projetSupp: l.projet_supp,
    etape: l.etape as Etape,
    statut: l.statut as StatutOperation,
    motifAbandon: l.motif_abandon as MotifAbandon | null,
    chargeId: l.charge_id,
    dateOffreValidee: l.date_offre_validee,
    dateCompromis: l.date_compromis,
    dateCompromisPrevue: l.date_compromis_prevue ?? null,
    dateLimitePret: l.date_limite_pret,
    dateAccordPret: l.date_accord_pret,
    dateActePrevue: l.date_acte_prevue,
    dateActe: l.date_acte,
    dateFinTravauxPrevue: l.date_fin_travaux_prevue,
    dateLivraisonPrevue: l.date_livraison_prevue,
    dateCloture: l.date_cloture,
    repriseNotion: l.reprise_notion,
    tachesOuvertes: nombre(l.taches_ouvertes) ?? 0,
    tachesAPreparer: l.taches_a_preparer === true,
    derniereActivite: l.derniere_activite,
    creeLe: l.created_at,
    modifieLe: l.updated_at,
  }
}

export interface LigneEvenement {
  id: number
  client_id: string
  operation_id: string | null
  type: string
  evenement: string | null
  auteur_id: string | null
  contenu: string | null
  donnees: Record<string, unknown> | null
  created_at: string
  mentions?: string[] | null
  modifie_le?: string | null
  supprime_le?: string | null
}

/** Ligne de activites (lecture, Realtime) → événement ou commentaire du fil. */
export const ligneVersEvenement = (l: LigneEvenement): Evenement => ({
  id: l.id,
  clientId: l.client_id,
  operationId: l.operation_id,
  type: l.type as Evenement['type'],
  evenement: l.evenement,
  auteurId: l.auteur_id,
  contenu: l.contenu,
  donnees: l.donnees ?? {},
  creeLe: l.created_at,
  mentions: l.mentions ?? [],
  modifieLe: l.modifie_le ?? null,
  supprimeLe: l.supprime_le ?? null,
})

interface LigneFiche {
  id: string
  name: string | null
  adresse: string | null
  address: string | null
  city: string | null
  type_bien: string | null
  prix_achat: number | string | null
  charge_id: string
  client_id: string | null
  created_at: string
  status: string
  loyer_cible: number | string | null
  immeuble: unknown
}

/** Le simulateur de cette fiche a un résultat (app/projets/[id]) : un loyer, ou tous les lots d'un immeuble détaillé. */
const estSimulee = (l: Pick<LigneFiche, 'loyer_cible' | 'immeuble'>): boolean => {
  const immeuble = lireImmeuble(l.immeuble)
  return immeuble ? immeubleChiffre(immeuble) : Number(l.loyer_cible) > 0
}

const ligneVersFiche = (l: LigneFiche): FicheResume => ({
  id: l.id,
  nom: l.name?.trim() || l.adresse || l.address || 'Fiche sans adresse',
  adresse: l.adresse ?? l.address,
  ville: l.city,
  typeBien: l.type_bien,
  prixAchat: nombre(l.prix_achat),
  chargeId: l.charge_id,
  clientId: l.client_id,
  creeLe: l.created_at,
  simulee: estSimulee(l),
  archivee: l.status === 'archived',
})

// ─── Droits, tels que la base les applique (option 2) ─────────────────────────

/**
 * Prévision de private.peut_modifier_client, qui décide pour une opération :
 * compte actif, et admin, chargé du client, intervenant de l'une de ses
 * opérations, ou client sans chargé actif.
 */
export function peutModifierOperation(
  clientChargeId: string | null, moi: Compte | null, comptes: Compte[], intervientSurLeClient: boolean,
): boolean {
  return !!moi && moi.actif
    && (moi.admin || clientChargeId === moi.id || intervientSurLeClient || sansChargeActif(clientChargeId, comptes))
}

/**
 * Prévision de b_operations_avant (reattribution_reservee) : un référent actif
 * ne change que par lui-même ou par un admin ; sinon, quiconque peut modifier
 * l'opération en désigne un.
 */
export function peutChangerReferent(chargeId: string | null, moi: Compte | null, comptes: Compte[], peutModifier: boolean): boolean {
  if (!peutModifier || !moi) return false
  return moi.admin || chargeId === moi.id || sansChargeActif(chargeId, comptes)
}

// ─── Échéances et affichage ───────────────────────────────────────────────────

/** Jours entre deux dates « 2026-12-04 » (positif si `b` est après `a`). */
export function joursEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

export interface Echeance {
  /** « Compromis », « Prêt », « Acte », « Début des travaux », « Fin des travaux », « Livraison ». */
  libelle: string
  date: string
  /** Colonne de l'opération qui porte cette date (modification rapide). */
  cle: DateOperation
  /** Jours restants depuis aujourd'hui (négatif : dépassée). */
  jours: number
  /** En rouge : dépassée, ou limite de prêt à moins de 7 jours (spécification, section 9). */
  alerte: boolean
}

type DatesEcheance = Pick<
  LigneTableau,
  'etape' | 'statut' | 'dateLimitePret' | 'dateAccordPret' | 'dateActePrevue' | 'dateActe' | 'dateFinTravauxPrevue'
  | 'dateLivraisonPrevue'
> & Partial<Pick<LigneTableau, 'dateCompromisPrevue' | 'dateDebutTravaux'>>

/**
 * Prochaine échéance du dossier : la plus proche des dates prévues encore
 * utiles à l'étape en cours (compromis prévu en Offre validée, limite de prêt tant que le prêt n'est pas accordé,
 * acte prévu jusqu'à l'acte, début des travaux une fois l'acte signé, fin des travaux prévue pendant l'acte et
 * les travaux, livraison prévue pendant les travaux et la décoration). Rien pour une opération terminée ou
 * abandonnée. Les tâches n'y comptent pas (choix d'Alvin, décembre 2026) : en retard, elles se voient chez leur
 * responsable, pas sur le dossier.
 */
export function prochaineEcheance(o: DatesEcheance, aujourdhui: string = aujourdhuiParis()): Echeance | null {
  if (o.statut === 'terminee' || o.statut === 'abandonnee') return null
  const rang = rangEtape(o.etape)
  type Candidate = { libelle: string; date: string | null; cle: DateOperation; pret?: boolean }
  const candidates: Candidate[] = [
    { libelle: 'Compromis', cle: 'date_compromis_prevue', date: rang === rangEtape('offre_validee') ? o.dateCompromisPrevue ?? null : null },
    { libelle: 'Prêt', cle: 'date_limite_pret', date: rang <= rangEtape('compromis') && !o.dateAccordPret ? o.dateLimitePret : null, pret: true },
    { libelle: 'Acte', cle: 'date_acte_prevue', date: rang <= rangEtape('compromis') && !o.dateActe ? o.dateActePrevue : null },
    { libelle: 'Début des travaux', cle: 'date_debut_travaux', date: rang === rangEtape('acte_authentique') ? o.dateDebutTravaux ?? null : null },
    {
      libelle: 'Fin des travaux',
      cle: 'date_fin_travaux_prevue',
      date: rang >= rangEtape('acte_authentique') && rang <= rangEtape('travaux') ? o.dateFinTravauxPrevue : null,
    },
    {
      libelle: 'Livraison', cle: 'date_livraison_prevue',
      date: rang >= rangEtape('travaux') && rang <= rangEtape('decoration') ? o.dateLivraisonPrevue : null,
    },
  ]
  const retenue = candidates
    .filter((c): c is Candidate & { date: string } => !!c.date)
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  if (!retenue) return null
  const jours = joursEntre(aujourdhui, retenue.date)
  return { libelle: retenue.libelle, date: retenue.date, cle: retenue.cle, jours, alerte: jours < 0 || (!!retenue.pret && jours < 7) }
}

/** « Prêt dans 9 j », « Acte aujourd'hui », « Prêt dépassé de 3 j ». */
export function texteEcheance(e: Echeance): string {
  if (e.jours === 0) return `${e.libelle} aujourd’hui`
  if (e.jours === 1) return `${e.libelle} demain`
  if (e.jours > 0) return `${e.libelle} dans ${e.jours} j`
  return `${e.libelle} dépassé${e.libelle === 'Fin des travaux' || e.libelle === 'Livraison' ? 'e' : ''} de ${-e.jours} j`
}

/** « Dernière activité aujourd'hui », « il y a 3 j ». */
export function texteDerniereActivite(horodatage: string | null, aujourdhui: string = aujourdhuiParis()): string | null {
  if (!horodatage) return null
  const jour = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(horodatage))
  const n = joursEntre(jour, aujourdhui)
  if (n <= 0) return 'Dernière activité aujourd’hui'
  if (n === 1) return 'Dernière activité hier'
  return `Dernière activité il y a ${n} j`
}

/** Initiales d'un nom affiché (« Quentin DUPONT » → « QD »). */
export function initiales(nom: string | null | undefined): string {
  const mots = (nom ?? '').trim().split(/[\s-]+/).filter(Boolean)
  return (mots.length >= 2 ? mots[0][0] + mots[mots.length - 1][0] : (mots[0] ?? '?').slice(0, 2)).toUpperCase()
}

/** Ville affichée d'une opération : catalogue, sinon hors catalogue. */
export function villeOperation(o: { villeId: string | null; villeAutre: string | null }, villes: { id: string; nom: string }[]): string | null {
  return (o.villeId && villes.find((v) => v.id === o.villeId)?.nom) || o.villeAutre || null
}

/**
 * Bouton « Écrire » (spécification, section 8) : un lien mailto, qui ouvre
 * l'application de messagerie par défaut, et un lien vers la rédaction
 * d'Outlook sur le web, avec toutes les adresses et l'objet prérempli.
 */
export function liensEcrire(emails: string[], objet: string, suite: { copies?: string[]; corps?: string } = {}): { mailto: string; outlook: string } | null {
  const a = [...new Set(emails.map((e) => e.trim()).filter(Boolean))]
  if (a.length === 0) return null
  // Un lien mailto veut des retours à la ligne en CRLF (RFC 6068) : Outlook installé collerait les lignes
  const champs = (retour: string) => [['cc', suite.copies?.join(',')], ['subject', objet.trim()], ['body', suite.corps?.trim().replace(/\r?\n/g, retour)]]
    .flatMap(([nom, v]) => (v ? [`${nom}=${encodeURIComponent(v)}`] : []))
  const mailto = champs('\r\n')
  return {
    mailto: `mailto:${a.join(',')}${mailto.length ? `?${mailto.join('&')}` : ''}`,
    outlook: `https://outlook.office.com/mail/deeplink/compose?${[`to=${encodeURIComponent(a.join(','))}`, ...champs('\n')].join('&')}`,
  }
}

// ─── Report des colonnes écrites dans une ligne de la liste (modification rapide) ─

/** Dates prévues qu'une ligne de operations_tableau porte, et qu'une échéance peut désigner. */
const DATE_DE_LA_LIGNE: Partial<Record<DateOperation, keyof LigneTableau>> = {
  date_offre_validee: 'dateOffreValidee',
  date_compromis_prevue: 'dateCompromisPrevue',
  date_compromis: 'dateCompromis',
  date_limite_pret: 'dateLimitePret',
  date_accord_pret: 'dateAccordPret',
  date_acte_prevue: 'dateActePrevue',
  date_acte: 'dateActe',
  date_debut_travaux: 'dateDebutTravaux',
  date_fin_travaux_prevue: 'dateFinTravauxPrevue',
  date_livraison_prevue: 'dateLivraisonPrevue',
}

export function dateDeLaLigne(o: LigneTableau, cle: DateOperation): string | null {
  const champ = DATE_DE_LA_LIGNE[cle]
  return champ ? (o[champ] as string | null | undefined) ?? null : null
}

/** La ligne telle que la base la rendra après ces colonnes (en attendant la relecture de la liste). */
export function fusionnerColonnes(o: LigneTableau, c: ColonnesOperation, villes: { id: string; nom: string }[]): LigneTableau {
  const suite: LigneTableau = { ...o }
  if (c.adresse !== undefined) suite.adresse = c.adresse
  if (c.ville_id !== undefined || c.ville_autre !== undefined) {
    suite.villeId = c.ville_id ?? null
    suite.villeNom = (c.ville_id ? villes.find((v) => v.id === c.ville_id)?.nom : null) ?? c.ville_autre ?? null
  }
  if (c.type_bien !== undefined) suite.typeBien = c.type_bien
  if (c.projet_supp !== undefined) suite.projetSupp = c.projet_supp
  if (c.motif_abandon !== undefined) suite.motifAbandon = c.motif_abandon
  if (c.charge_id !== undefined) suite.chargeId = c.charge_id
  for (const [cle, champ] of Object.entries(DATE_DE_LA_LIGNE) as [DateOperation, keyof LigneTableau][]) {
    if (c[cle] !== undefined) (suite as unknown as Record<string, unknown>)[champ] = c[cle] ?? null
  }
  return suite
}

/** L'opération telle que la base la rendra après ces colonnes (fiche : l'info modifiée s'affiche sans relire la page). */
export function appliquerColonnes(o: Operation, c: ColonnesOperation): Operation {
  const suite: Operation = { ...o, dates: { ...o.dates }, montants: { ...o.montants } }
  if (c.adresse !== undefined) suite.adresse = c.adresse
  if (c.ville_id !== undefined) suite.villeId = c.ville_id
  if (c.ville_autre !== undefined) suite.villeAutre = c.ville_autre
  if (c.type_bien !== undefined) suite.typeBien = c.type_bien
  if (c.nature !== undefined) suite.nature = c.nature
  if (c.exploitations !== undefined) suite.exploitations = c.exploitations
  if (c.projet_supp !== undefined) suite.projetSupp = c.projet_supp
  if (c.motif_abandon !== undefined) suite.motifAbandon = c.motif_abandon
  if (c.charge_id !== undefined) suite.chargeId = c.charge_id
  if (c.fiche_id !== undefined) suite.ficheId = c.fiche_id
  if (c.financement_mode !== undefined) suite.financementMode = c.financement_mode
  if (c.lien_whatsapp !== undefined) suite.lienWhatsapp = c.lien_whatsapp
  if (c.lien_canva !== undefined) suite.lienCanva = c.lien_canva
  if (c.lien_3d !== undefined) suite.lien3d = c.lien_3d
  for (const d of DATES_OPERATION) if (c[d] !== undefined) suite.dates[d] = c[d] ?? null
  for (const m of MONTANTS_OPERATION) if (c[m] !== undefined) suite.montants[m] = c[m] ?? null
  return suite
}

/** L'opération complète vue comme une ligne de la liste : mêmes règles d'échéance et de dates à compléter partout. */
export function ligneDeLOperation(o: Operation, noms: { client: string; ville: string | null }): LigneTableau {
  return {
    id: o.id, clientId: o.clientId, clientNom: noms.client, adresse: o.adresse, villeId: o.villeId, villeNom: noms.ville,
    typeBien: o.typeBien, nature: o.nature, exploitations: o.exploitations, projetSupp: o.projetSupp, etape: o.etape,
    statut: o.statut, motifAbandon: o.motifAbandon, chargeId: o.chargeId,
    dateOffreValidee: o.dates.date_offre_validee, dateCompromis: o.dates.date_compromis,
    dateCompromisPrevue: o.dates.date_compromis_prevue, dateLimitePret: o.dates.date_limite_pret,
    dateAccordPret: o.dates.date_accord_pret, dateActePrevue: o.dates.date_acte_prevue, dateActe: o.dates.date_acte,
    dateFinTravauxPrevue: o.dates.date_fin_travaux_prevue, dateLivraisonPrevue: o.dates.date_livraison_prevue,
    dateCloture: o.dateCloture, dateDebutTravaux: o.dates.date_debut_travaux, comptant: o.financementMode === 'comptant',
    prixAchat: o.montants.prix_achat, repriseNotion: o.repriseNotion,
    // La fiche lit ses tâches à part (lib/supabase/taches.ts)
    tachesOuvertes: 0, tachesAPreparer: false, derniereActivite: null,
    creeLe: o.creeLe, modifieLe: o.modifieLe,
  }
}

// ─── Lecture ──────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface LigneComplement {
  id: string
  date_debut_travaux: string | null
  financement_mode: string | null
  prix_achat: number | string | null
}
const COLONNES_COMPLEMENT = 'id, date_debut_travaux, financement_mode, prix_achat'

/** Lignes de la vue, avec ce qu'elle ne porte pas (début des travaux, achat comptant, prix). */
function avecComplements(lignes: LigneVueTableau[], complements: LigneComplement[]): LigneTableau[] {
  const parId = new Map(complements.map((l) => [l.id, l]))
  return lignes.map((l) => {
    const c = parId.get(l.id)
    return c
      ? { ...ligneVersTableau(l), dateDebutTravaux: c.date_debut_travaux, comptant: c.financement_mode === 'comptant', prixAchat: nombre(c.prix_achat) }
      : ligneVersTableau(l)
  })
}

const OUVERTES = ['en_cours', 'standby']

/**
 * Toutes les opérations visibles, avec ce qu'en montrent les cartes (vue operations_tableau). Le début des
 * travaux et l'achat comptant ne sont pas dans la vue : lus à part pour les opérations ouvertes, ils servent aux
 * dates à compléter (lib/data/listeOperations.ts). Sans cette lecture, la liste s'affiche quand même.
 */
export const listerTableau = (): Promise<LigneTableau[]> => lireTableau(false)

/** Les opérations en cours et en standby seulement (« Aujourd'hui », pastille du menu). */
export const listerOperationsOuvertes = (supabase?: SupabaseClient): Promise<LigneTableau[]> => lireTableau(true, supabase)

async function lireTableau(ouvertes: boolean, supabase: SupabaseClient = createClient()): Promise<LigneTableau[]> {
  const lignes = supabase.from('operations_tableau').select('*').order('updated_at', { ascending: false })
  const [{ data, error }, complements] = await Promise.all([
    ouvertes ? lignes.in('statut', OUVERTES) : lignes,
    supabase.from('operations').select(COLONNES_COMPLEMENT).in('statut', OUVERTES),
  ])
  if (error) throw error
  if (complements.error) console.error('Dates complémentaires des opérations illisibles :', complements.error)
  return avecComplements(data as LigneVueTableau[], (complements.data ?? []) as LigneComplement[])
}

/** Opérations d'un client, avec leur prix d'achat. */
export async function listerOperationsClient(clientId: string): Promise<LigneTableau[]> {
  if (!UUID.test(clientId)) return []
  const supabase = createClient()
  const [{ data, error }, complements] = await Promise.all([
    supabase.from('operations_tableau').select('*').eq('client_id', clientId).order('created_at', { ascending: false }),
    supabase.from('operations').select(COLONNES_COMPLEMENT).eq('client_id', clientId),
  ])
  if (error) throw error
  if (complements.error) console.error('Dates et prix des opérations du client illisibles :', complements.error)
  return avecComplements(data as LigneVueTableau[], (complements.data ?? []) as LigneComplement[])
}

/** Clients qui ont déjà une opération, abandonnées exceptées : « Projet supp. » coché d'office pour la suivante. */
export async function clientsAvecOperation(): Promise<Set<string>> {
  const { data, error } = await createClient().from('operations').select('client_id').neq('statut', 'abandonnee')
  if (error) throw error
  return new Set((data as { client_id: string }[]).map((l) => l.client_id))
}

/**
 * Chargé compté pour les opérations reprises de Notion (onglet Terminées) : le
 * premier nom de « Personne assignées », ancien collaborateur compris.
 */
export async function chargesHistoriques(): Promise<Map<string, string>> {
  const { data, error } = await createClient().from('operations').select('id, charge_historique')
    .not('charge_historique', 'is', null)
  if (error) throw error
  return new Map((data as { id: string; charge_historique: string }[]).map((l) => [l.id, l.charge_historique]))
}

export interface OperationComplete {
  operation: Operation
  intervenants: Intervenant[]
  partenaires: PartenaireOperation[]
}

/** Une opération avec ses intervenants et ses partenaires ; null si elle n'existe pas ou reste invisible. */
export async function chargerOperation(id: string): Promise<OperationComplete | null> {
  if (!UUID.test(id)) return null
  const { data, error } = await createClient()
    .from('operations')
    .select(`${COLONNES_OPERATION}, operation_membres(${COLONNES_INTERVENANT}), operation_partenaires(${COLONNES_PARTENAIRE})`)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const ligne = data as unknown as LigneOperation
  return {
    operation: ligneVersOperation(ligne),
    intervenants: (ligne.operation_membres ?? []).map(ligneVersIntervenant),
    partenaires: (ligne.operation_partenaires ?? []).map(ligneVersPartenaire),
  }
}

/** Opérations où ce compte intervient (référent compris) : le filtre « Mes opérations ». */
export async function mesOperations(userId: string): Promise<Set<string>> {
  const { data, error } = await createClient().from('operation_membres').select('operation_id').eq('user_id', userId)
  if (error) throw error
  return new Set((data as { operation_id: string }[]).map((l) => l.operation_id))
}

/** Mon rôle sur chaque opération où j'interviens : ce qui me regarde dans « Aujourd'hui ». */
export async function mesRoles(userId: string): Promise<Map<string, RoleIntervenant>> {
  const { data, error } = await createClient().from('operation_membres').select('operation_id, role').eq('user_id', userId)
  if (error) throw error
  return new Map((data as { operation_id: string; role: RoleIntervenant }[]).map((l) => [l.operation_id, l.role]))
}

// ─── Vue Gantt (docs/v2/vue-gantt) ────────────────────────────────────────────

export interface LigneGantt {
  operation: Operation
  clientNom: string
  /** Chargé du client : sert aux droits (peutModifierOperation). */
  clientChargeId: string | null
  villeNom: string | null
}

type LigneOperationGantt = LigneOperation & { clients: { nom: string; charge_id: string | null } | null; villes: { nom: string } | null }

/**
 * Opérations en cours et en standby, avec leur client et leur ville : toutes
 * les dates (operations_tableau n'a ni le début, ni la fin des travaux, ni la
 * livraison), sous la RLS habituelle.
 */
export async function listerOperationsGantt(): Promise<LigneGantt[]> {
  const { data, error } = await createClient()
    .from('operations')
    .select(`${COLONNES_OPERATION}, clients!inner(nom, charge_id), villes(nom)`)
    .in('statut', ['en_cours', 'standby'])
  if (error) throw error
  return (data as unknown as LigneOperationGantt[]).map((l) => ({
    operation: ligneVersOperation(l),
    clientNom: l.clients?.nom ?? '',
    clientChargeId: l.clients?.charge_id ?? null,
    villeNom: l.villes?.nom ?? l.ville_autre ?? null,
  }))
}

/** Clients sur l'une des opérations desquels ce compte intervient : il peut modifier toutes leurs opérations (option 2). */
export async function clientsOuJInterviens(userId: string): Promise<Set<string>> {
  const { data, error } = await createClient().from('operation_membres').select('operations!inner(client_id)').eq('user_id', userId)
  if (error) throw error
  return new Set((data as unknown as { operations: { client_id: string } | null }[]).map((l) => l.operations?.client_id).filter((c): c is string => !!c))
}

/** Ville d'une opération, par son nom : du catalogue, ou écrite à la main. */
export async function lireVilleOperation(id: string): Promise<string | null> {
  const { data, error } = await createClient().from('operations').select('ville_autre, villes(nom)').eq('id', id).maybeSingle()
  if (error) throw error
  const l = data as unknown as { ville_autre: string | null; villes: { nom: string } | null } | null
  return l?.villes?.nom ?? l?.ville_autre ?? null
}

/**
 * Lignes « modification » du fil de ces opérations, de la plus ancienne à la
 * plus récente : la référence initiale du Gantt (première date prévue) s'en
 * déduit (referencesInitiales, lib/data/gantt.ts). Par paquets de 100
 * opérations et pages de 1 000 lignes.
 */
export async function modificationsDesOperations(operationIds: string[]): Promise<{ operationId: string; donnees: Record<string, unknown> }[]> {
  const lignes: { operationId: string; donnees: Record<string, unknown> }[] = []
  for (let i = 0; i < operationIds.length; i += 100) {
    const paquet = operationIds.slice(i, i + 100)
    for (let page = 0; ; page++) {
      const { data, error } = await createClient()
        .from('activites')
        .select('operation_id, donnees')
        .eq('evenement', 'modification')
        .in('operation_id', paquet)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(page * 1000, page * 1000 + 999)
      if (error) throw error
      const rangs = data as { operation_id: string; donnees: Record<string, unknown> | null }[]
      lignes.push(...rangs.map((l) => ({ operationId: l.operation_id, donnees: l.donnees ?? {} })))
      if (rangs.length < 1000) break
    }
  }
  return lignes
}

/** Vrai si ce compte intervient sur l'une des opérations du client (il peut alors modifier le client et ses opérations). */
export async function intervientSurClient(clientId: string, userId: string): Promise<boolean> {
  const { data, error } = await createClient()
    .from('operation_membres')
    .select('operation_id, operations!inner(client_id)')
    .eq('user_id', userId)
    .eq('operations.client_id', clientId)
    .limit(1)
  if (error) throw error
  return (data ?? []).length > 0
}

/** Taille d'une page du fil : lib/data/fil.ts. */
export { PAGE_FIL }

/**
 * Fil d'une opération ou d'un client, du plus récent au plus ancien, par pages de 30 (après l'élément `avant`,
 * dans cet ordre), tout, ou seulement les commentaires ou les événements. La suite se lit sur l'heure puis
 * l'identifiant : les événements repris de Notion ont l'heure de Notion, pas l'ordre de leur identifiant.
 */
export async function listerFil(
  filtre: { operationId: string } | { clientId: string },
  avant?: { creeLe: string; id: number },
  seulement?: 'commentaire' | 'evenement',
): Promise<Evenement[]> {
  let requete = createClient().from('activites').select(COLONNES_EVENEMENT)
  requete = 'operationId' in filtre ? requete.eq('operation_id', filtre.operationId) : requete.eq('client_id', filtre.clientId)
  if (seulement) requete = requete.eq('type', seulement)
  if (avant) {
    const heure = `"${avant.creeLe.replace(/"/g, '')}"`
    requete = requete.or(`created_at.lt.${heure},and(created_at.eq.${heure},id.lt.${Math.trunc(avant.id)})`)
  }
  const { data, error } = await requete.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE_FIL)
  if (error) throw error
  return (data as LigneEvenement[]).map(ligneVersEvenement)
}

/** Fiches rattachées à un client (celles de l'équipe : lisibles comme le client). */
export async function listerFichesClient(clientId: string): Promise<FicheResume[]> {
  if (!UUID.test(clientId)) return []
  const { data, error } = await createClient().from('projects').select(COLONNES_FICHE).eq('client_id', clientId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data as LigneFiche[]).map(ligneVersFiche)
}

/** Les mêmes, pour la fenêtre d'un mail. */
export async function listerFichesAEnvoyer(clientId: string): Promise<FicheAEnvoyer[]> {
  const { data, error } = await createClient().from('projects').select(`${COLONNES_FICHE}, updated_at, project_images(id)`).eq('client_id', clientId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data as unknown as (LigneFiche & { updated_at: string; project_images: { id: string }[] })[])
    .map((l) => ({ ...ligneVersFiche(l), version: versionFiche(l.updated_at, l.project_images.map((i) => i.id)) }))
}

/** Fiches retenues par une opération du client : elles ne se délient pas (clé operations_fiche_du_client). */
export async function fichesRetenues(clientId: string): Promise<Set<string>> {
  if (!UUID.test(clientId)) return new Set()
  const { data, error } = await createClient().from('operations').select('fiche_id').eq('client_id', clientId)
    .not('fiche_id', 'is', null)
  if (error) throw error
  return new Set((data as { fiche_id: string }[]).map((l) => l.fiche_id))
}

/** Mes fiches sans client, à lier à un client. */
export async function listerMesFichesLibres(userId: string): Promise<FicheResume[]> {
  const { data, error } = await createClient().from('projects').select(COLONNES_FICHE).eq('charge_id', userId)
    .is('client_id', null).order('created_at', { ascending: false })
  if (error) throw error
  return (data as LigneFiche[]).map(ligneVersFiche)
}

/** Une fiche, lisible si elle est à moi ou rattachée à un client ; null sinon. */
export async function chargerFicheResume(id: string): Promise<FicheResume | null> {
  if (!UUID.test(id)) return null
  const { data, error } = await createClient().from('projects').select(COLONNES_FICHE).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? ligneVersFiche(data as LigneFiche) : null
}

/**
 * Ligne de la fiche retenue, avec les colonnes que lit donneesProjet()
 * (lib/calculs/depuisProjet.ts) pour le « Barème actuel » des honoraires.
 */
export async function chargerFichePourBareme(ficheId: string): Promise<Record<string, unknown> | null> {
  if (!UUID.test(ficheId)) return null
  const { data, error } = await createClient().from('projects')
    .select('id, prix_achat, travaux, frais_agence, honoraires_override, honoraires_capsul, frais_notaire_pct, mobilier, autres_frais')
    .eq('id', ficheId).maybeSingle()
  if (error) throw error
  return data as Record<string, unknown> | null
}

// ─── Écriture ─────────────────────────────────────────────────────────────────

/** Colonnes modifiables d'une opération, telles que la base les nomme. */
export type ColonnesOperation = Partial<{
  client_id: string
  fiche_id: string | null
  adresse: string
  ville_id: string | null
  ville_autre: string | null
  type_bien: string | null
  nature: NatureOperation
  exploitations: ExploitationOperation[]
  projet_supp: boolean
  etape: Etape
  statut: StatutOperation
  motif_abandon: MotifAbandon | null
  charge_id: string | null
  financement_mode: ModeFinancement | null
  lien_whatsapp: string | null
  lien_canva: string | null
  lien_3d: string | null
}> & Partial<Record<DateOperation, string | null>> & Partial<Record<MontantOperation, number | null>>

const REFUS_OPERATION =
  'Modification refusée : seuls le chargé du client, les intervenants de ses opérations et les admins modifient cette opération. Rejoignez-la pour la modifier, ou rechargez la page.'
const REFUS_INTERVENANT =
  'Modification refusée : vous n’avez pas le droit de modifier les intervenants de cette opération, ou la liste a changé entre-temps. Rechargez la page.'
const REFUS_FICHE =
  'Modification refusée : seul le propriétaire d’une fiche la rattache à un client ou l’en retire. Rechargez la page.'

// La pastille du menu et « Aujourd'hui » se relisent après chaque écriture d'une opération, d'où qu'elle vienne
// (fiche, listes, Gantt) : toutes passent par les fonctions ci-dessous.
const abonnesOperations = new Set<() => void>()
const prevenirOperations = () => abonnesOperations.forEach((f) => f())

/** Appelle `f` après chaque écriture d'une opération ou de ses intervenants ; rend de quoi se désabonner. */
export function surOperationsModifiees(f: () => void): () => void {
  abonnesOperations.add(f)
  return () => { abonnesOperations.delete(f) }
}

export interface NouvelleOperation {
  clientId: string
  ficheId: string | null
  adresse: string
  villeId: string | null
  villeAutre: string | null
  typeBien: string | null
  nature: NatureOperation
  exploitations: ExploitationOperation[]
  projetSupp: boolean
  etape: Etape
  chargeId: string
  dates: Partial<Dates>
  montants: Partial<Montants>
  financementMode: ModeFinancement | null
}

/** Crée l'opération (le référent devient intervenant, la déco par défaut la rejoint) ; rend son identifiant. */
export async function creerOperation(saisie: NouvelleOperation): Promise<string> {
  const colonnes: ColonnesOperation = {
    client_id: saisie.clientId,
    fiche_id: saisie.ficheId,
    adresse: saisie.adresse.trim(),
    ville_id: saisie.villeId,
    ville_autre: saisie.villeId ? null : saisie.villeAutre?.trim() || null,
    type_bien: saisie.typeBien,
    nature: saisie.nature,
    exploitations: saisie.exploitations,
    projet_supp: saisie.projetSupp,
    etape: saisie.etape,
    charge_id: saisie.chargeId,
    financement_mode: saisie.financementMode,
    ...saisie.dates,
    ...saisie.montants,
  }
  const [ligne] = await ecritureVerifiee(createClient().from('operations').insert(colonnes).select('id'), REFUS_OPERATION)
  prevenirOperations()
  return (ligne as { id: string }).id
}

/** Modifie des colonnes de l'opération ; une écriture refusée par la RLS lève EcritureRefusee. */
export async function modifierOperation(id: string, colonnes: ColonnesOperation): Promise<void> {
  if (Object.keys(colonnes).length === 0) return
  await ecritureVerifiee(createClient().from('operations').update(colonnes).eq('id', id).select('id'), REFUS_OPERATION)
  prevenirOperations()
}

/**
 * Change d'étape avec ses dates, en une seule écriture : la base écrit
 * l'événement d'étape, puis une ligne « modification » pour les dates.
 */
export async function changerEtape(id: string, etape: Etape, complement: ColonnesOperation = {}): Promise<void> {
  await modifierOperation(id, { ...complement, etape })
}

export const mettreEnStandby = (id: string) => modifierOperation(id, { statut: 'standby' })
export const reprendre = (id: string) => modifierOperation(id, { statut: 'en_cours' })
export const abandonner = (id: string, motif: MotifAbandon) => modifierOperation(id, { statut: 'abandonnee', motif_abandon: motif })

/** « Financement obtenu » : date d'accord et, en option, montant du prêt. */
export async function financementObtenu(id: string, dateAccord: string, montantPret: number | null): Promise<void> {
  await modifierOperation(id, montantPret === null ? { date_accord_pret: dateAccord } : { date_accord_pret: dateAccord, montant_pret: montantPret })
}

export async function ajouterIntervenant(operationId: string, userId: string, role: Exclude<RoleIntervenant, 'charge'>): Promise<Intervenant> {
  const [ligne] = await ecritureVerifiee(
    createClient().from('operation_membres').insert({ operation_id: operationId, user_id: userId, role }).select(COLONNES_INTERVENANT),
    REFUS_INTERVENANT,
  )
  prevenirOperations()
  return ligneVersIntervenant(ligne as unknown as LigneIntervenant)
}

/** « Rejoindre » : intervenant « suivi », ouvert à tout membre actif qui voit l'opération. */
export const rejoindre = (operationId: string, userId: string) => ajouterIntervenant(operationId, userId, 'suivi')

export async function retirerIntervenant(operationId: string, userId: string): Promise<void> {
  await ecritureVerifiee(
    createClient().from('operation_membres').delete().eq('operation_id', operationId).eq('user_id', userId).select('user_id'),
    REFUS_INTERVENANT,
  )
  prevenirOperations()
}

export async function ajouterPartenaireOperation(
  operationId: string, partenaireId: string, role: RolePartenaireOperation,
): Promise<PartenaireOperation> {
  const [ligne] = await ecritureVerifiee(
    createClient().from('operation_partenaires').insert({ operation_id: operationId, partenaire_id: partenaireId, role })
      .select(COLONNES_PARTENAIRE),
    REFUS_OPERATION,
  )
  return ligneVersPartenaire(ligne as unknown as LignePartenaireOperation)
}

/** Vrai si l'opération a déjà un partenaire de ce rôle (une tâche cochée propose alors de le choisir, ou non). */
export async function partenaireDuRole(operationId: string, role: RolePartenaireOperation): Promise<boolean> {
  const { count, error } = await createClient().from('operation_partenaires').select('partenaire_id', { count: 'exact', head: true })
    .eq('operation_id', operationId).eq('role', role)
  if (error) throw error
  return (count ?? 0) > 0
}

export async function retirerPartenaireOperation(operationId: string, partenaireId: string, role: RolePartenaireOperation): Promise<void> {
  await ecritureVerifiee(
    createClient().from('operation_partenaires').delete()
      .eq('operation_id', operationId).eq('partenaire_id', partenaireId).eq('role', role).select('partenaire_id'),
    REFUS_OPERATION,
  )
}

/** Rattache une de mes fiches à un client (la base écrit « fiche liée » dans le fil du client). */
export async function lierFiche(ficheId: string, clientId: string): Promise<void> {
  await ecritureVerifiee(createClient().from('projects').update({ client_id: clientId }).eq('id', ficheId).select('id'), REFUS_FICHE)
}

/** Retire le rattachement ; refusé par la base si une opération retient la fiche. */
export async function delierFiche(ficheId: string): Promise<void> {
  await ecritureVerifiee(createClient().from('projects').update({ client_id: null }).eq('id', ficheId).select('id'), REFUS_FICHE)
}

// ─── Traduction des erreurs ───────────────────────────────────────────────────

const ERREURS_NOMMEES: Record<string, string> = {
  motif_reserve_reprise: 'Le motif « Archivé dans Notion » est réservé à la reprise : choisissez-en un autre.',
  changement_client_reserve: 'Seuls les admins rattachent une opération à un autre client.',
  compte_inactif: 'Ce référent n’a plus de compte actif : choisissez quelqu’un d’autre.',
  reattribution_reservee: 'Seuls le référent en place et les admins confient cette opération à quelqu’un d’autre.',
  referent_reserve: 'Un collègue suit déjà ce client : demandez-lui, ou à un admin, de vous nommer référent.',
  client_invisible: 'Ce client ne vous est pas visible : la fiche n’a pas été rattachée.',
  fusion_invalide: 'Choisissez deux clients différents.',
  client_introuvable: 'Un des deux clients n’existe plus. Rechargez la page.',
}

const DOUBLONS: [string, string][] = [
  ['operations_fiche_id_key', 'Cette fiche est déjà celle d’une autre opération.'],
  ['operation_membres_pkey', 'Cette personne intervient déjà sur l’opération.'],
  ['operation_un_charge', 'L’opération a déjà un référent.'],
  ['operation_partenaires_pkey', 'Ce partenaire est déjà sur l’opération avec ce rôle.'],
]

const VALEURS_REFUSEES: [string, string][] = [
  ['operations_referent', 'Une opération en cours ou en standby a toujours un référent.'],
  ['operations_terminee', 'L’étape Terminée et le statut terminée vont ensemble. Rechargez la page.'],
  ['operations_abandon', 'Choisissez le motif d’abandon.'],
  ['operations_ville_autre', `La ville fait de ${LIMITES_OPERATION.villeAutreMin} à ${LIMITES_OPERATION.villeAutre} caractères.`],
  ['operations_ville', 'Choisissez une ville du catalogue ou saisissez-en une autre, pas les deux.'],
  ['operations_revente', 'Le prix et la date de revente ne concernent que les achats-reventes.'],
  ['operations_montants', 'Un montant ne peut pas être négatif.'],
  ['operations_adresse', `L’adresse fait de ${LIMITES_OPERATION.adresseMin} à ${LIMITES_OPERATION.adresse} caractères.`],
  ['operations_lien_whatsapp', 'Lien de groupe WhatsApp invalide : il commence par https://chat.whatsapp.com/'],
  ['operations_lien_canva', 'Lien Canva invalide : il commence par https://'],
  ['operations_lien_3d', 'Lien 3D invalide : il commence par https://'],
]

const ELEMENTS_DISPARUS: [string, string][] = [
  ['operations_fiche_du_client', 'La fiche retenue doit être rattachée au même client que l’opération : une fiche retenue par une opération ne change pas de client et ne se supprime pas.'],
  ['operations_ville_id', 'La ville choisie n’est plus au catalogue. Rechargez la page.'],
  ['operations_charge_id', 'Le référent choisi n’existe pas. Rechargez la page.'],
  ['operation_membres_user_id', 'Ce compte n’existe plus. Rechargez la page.'],
  ['operation_partenaires_partenaire_id', 'Ce partenaire n’existe plus. Rechargez la page.'],
]

/** Erreur levée par ce module (ou par la base) → message en français pour l'écran. */
export function messageErreurOperation(err: unknown): string {
  if (err instanceof EcritureRefusee) return err.message
  const { code, message } = lireErreur(err)
  const nom = message.trim()
  if (ERREURS_NOMMEES[nom]) return ERREURS_NOMMEES[nom]
  switch (code) {
    case '23505': return parContrainte(DOUBLONS, message, messageErreurClient(err))
    case '23514': return parContrainte(VALEURS_REFUSEES, message, messageErreurClient(err))
    case '23503': return parContrainte(ELEMENTS_DISPARUS, message, messageErreurClient(err))
    case '42501': return 'Vous n’avez pas le droit de modifier cette opération : le chargé du client, ses intervenants et les admins le peuvent. Rejoignez-la pour la modifier.'
  }
  return messageErreurClient(err)
}
