/**
 * Partenaires (décembre 2026, demande d'Alvin, docs/v2/partenaires/README.md) : rôle proposé selon la
 * catégorie, partenaires qui apportent des clients, récapitulatif d'un partenaire. Sans accès à la base :
 * lib/supabase/partenaires.ts lit les données, ce module les compte. Importer, ne jamais recopier.
 *
 * Deux sortes de liens :
 * - le partenaire intervient sur une opération (courtier, assurance, travaux, gestion locative, comptable,
 *   agence) : une ligne de `operation_partenaires`, avec son rôle ;
 * - le partenaire apporte un client (CGP, entreprise qui recommande) : l'origine du client
 *   (`clients.origine = 'partenaire'`, `apporteur_partenaire_id`).
 */
import type { CategoriePartenaire, RolePartenaireOperation, StatutOperation } from '@/lib/data/suivi'

/** Catégories de partenaires qui apportent des clients plutôt qu'ils n'interviennent sur une opération. */
export const CATEGORIES_APPORTEUR: readonly CategoriePartenaire[] = ['cgp', 'entreprise_apporteuse']

// Rôle sur une opération proposé pour chaque catégorie (les autres : « autre »)
const ROLE_PAR_CATEGORIE: Partial<Record<CategoriePartenaire, RolePartenaireOperation>> = {
  courtier: 'courtier',
  assurance: 'assurance_emprunteur',
  entreprise_travaux: 'entreprise_travaux',
  gestion_locative: 'gestion_locative',
  expert_comptable: 'expert_comptable',
  agence: 'agence',
}

/** Rôle proposé pour l'association en lot : celui de la première catégorie qui en a un, sinon « autre ». */
export function roleParDefaut(categories: readonly CategoriePartenaire[]): RolePartenaireOperation {
  for (const c of categories) {
    const role = ROLE_PAR_CATEGORIE[c]
    if (role) return role
  }
  return 'autre'
}

/** Le partenaire apporte des clients (CGP, entreprise qui recommande) : l'association en lot porte sur les clients. */
export function apporteDesClients(categories: readonly CategoriePartenaire[]): boolean {
  return categories.some((c) => CATEGORIES_APPORTEUR.includes(c))
}

/** Le partenaire intervient sur des opérations : au moins une catégorie qui n'est pas celle d'un apporteur. */
export function intervientSurDesOperations(categories: readonly CategoriePartenaire[]): boolean {
  return categories.length === 0 || categories.some((c) => !CATEGORIES_APPORTEUR.includes(c))
}

export const LIMITES_PARTENAIRE = { nomMin: 2, nom: 120, notes: 2000 }

/** Comme partenaires_nom (2 à 120 caractères, espaces du bord non comptés). */
export function erreurNomPartenaire(nom: string): string | null {
  const n = nom.trim().length
  if (n < LIMITES_PARTENAIRE.nomMin) return 'Le nom fait au moins 2 caractères.'
  if (n > LIMITES_PARTENAIRE.nom) return `Le nom fait ${LIMITES_PARTENAIRE.nom} caractères au plus.`
  return null
}

/** Comme partenaires_lien_convention : un lien https (Microsoft 365), jamais le fichier. Vide : pas de lien. */
export function erreurLienConvention(lien: string): string | null {
  const l = lien.trim()
  if (!l) return null
  if (!/^https:\/\/\S+$/.test(l)) return 'Collez le lien de partage de la convention (il commence par https://).'
  return null
}

export function erreurNotesPartenaire(notes: string): string | null {
  return notes.length > LIMITES_PARTENAIRE.notes ? `Notes : ${LIMITES_PARTENAIRE.notes} caractères au plus.` : null
}

// ─── Récapitulatif ────────────────────────────────────────────────────────────

/** Une ligne de operation_partenaires. */
export interface LienOperation {
  operationId: string
  partenaireId: string
  role: RolePartenaireOperation
  ajouteLe: string
}

/** Ce que le récapitulatif lit d'une opération. */
export interface OperationRecap {
  id: string
  clientId: string
  statut: StatutOperation
  commissionCourtier: number | null
  retroCommissionTravaux: number | null
  montantPret: number | null
}

/** Somme d'un montant sur les opérations concernées, avec le nombre de celles où il est renseigné. */
export interface Somme {
  total: number
  renseignes: number
  sur: number
}

export interface Recapitulatif {
  /** Opérations où le partenaire intervient (une fois chacune, quel que soit le nombre de ses rôles). */
  operations: number
  enCours: number
  terminees: number
  abandonnees: number
  parRole: { role: RolePartenaireOperation; n: number }[]
  /** Clients dont il est l'apporteur, et leurs opérations. */
  clientsApportes: number
  operationsApportees: number
  /** Comme courtier : commission versée à Capsul et montant des prêts. */
  commissionCourtier: Somme | null
  montantPrets: Somme | null
  /** Comme entreprise de travaux : rétro-commissions reçues par Capsul. */
  retroCommissions: Somme | null
}

function somme(operations: OperationRecap[], lire: (o: OperationRecap) => number | null): Somme | null {
  if (operations.length === 0) return null
  const connus = operations.map(lire).filter((v): v is number => v !== null)
  return { total: Math.round(connus.reduce((s, v) => s + v, 0) * 100) / 100, renseignes: connus.length, sur: operations.length }
}

/**
 * Récapitulatif d'un partenaire : ses opérations par statut et par rôle, les clients qu'il a apportés, et les
 * montants déjà saisis sur ses opérations. Une opération sans ligne dans `operations` (invisible) est ignorée.
 */
export function recapitulatif(
  partenaireId: string,
  liens: LienOperation[],
  operations: Map<string, OperationRecap>,
  apporteurs: Map<string, string | null>,
): Recapitulatif {
  const siens = liens.filter((l) => l.partenaireId === partenaireId && operations.has(l.operationId))
  const ids = [...new Set(siens.map((l) => l.operationId))]
  const ops = ids.map((id) => operations.get(id)!)
  const avecRole = (role: RolePartenaireOperation) =>
    [...new Set(siens.filter((l) => l.role === role).map((l) => l.operationId))].map((id) => operations.get(id)!)

  const parRole = new Map<RolePartenaireOperation, number>()
  siens.forEach((l) => parRole.set(l.role, (parRole.get(l.role) ?? 0) + 1))

  const clients = new Set([...apporteurs].filter(([, p]) => p === partenaireId).map(([c]) => c))
  const courtier = avecRole('courtier')
  const travaux = avecRole('entreprise_travaux')

  return {
    operations: ops.length,
    enCours: ops.filter((o) => o.statut === 'en_cours' || o.statut === 'standby').length,
    terminees: ops.filter((o) => o.statut === 'terminee').length,
    abandonnees: ops.filter((o) => o.statut === 'abandonnee').length,
    parRole: [...parRole].map(([role, n]) => ({ role, n })).sort((a, b) => b.n - a.n),
    clientsApportes: clients.size,
    operationsApportees: [...operations.values()].filter((o) => clients.has(o.clientId)).length,
    commissionCourtier: somme(courtier, (o) => o.commissionCourtier),
    montantPrets: somme(courtier, (o) => o.montantPret),
    retroCommissions: somme(travaux, (o) => o.retroCommissionTravaux),
  }
}
