import { createClient } from '@/lib/supabase/client'
import type { CategoriePartenaire, RolePartenaireOperation, StatutOperation } from '@/lib/data/suivi'
import type { LienOperation, OperationRecap } from '@/lib/data/partenaires'
import { ecritureVerifiee } from '@/lib/supabase/ecriture'
import { lireErreur, messageErreurClient, parContrainte } from '@/lib/supabase/clients'
import { messageErreurOperation } from '@/lib/supabase/operations'

// ============================================================
// Partenaires (v2) : courtier, CGP, entreprises, assurances…
// ============================================================
// L'équipe active lit, ajoute, modifie et désactive ; aucune suppression
// (spécification v2, section 7, point 8). Nom unique sans casse ni accents
// (index partenaires_nom_uniq) : un doublon est refusé par la base (23505).
// Écran Partenaires : docs/v2/partenaires/README.md ; comptes et récapitulatif :
// lib/data/partenaires.ts.

export interface Partenaire {
  id: string
  nom: string
  categories: CategoriePartenaire[]
  /** Désactivé, jamais supprimé : il reste lisible sur les clients et les opérations où il figure. */
  actif: boolean
  /** Lien de partage de la convention (Microsoft 365), jamais le fichier. */
  lienConvention: string | null
  notes: string | null
}

interface LignePartenaire {
  id: string
  nom: string
  categories: string[] | null
  actif: boolean
  lien_convention?: string | null
  notes?: string | null
}

const COLONNES = 'id, nom, categories, actif, lien_convention, notes'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFUS = 'La modification n’a pas été enregistrée : ce partenaire n’existe plus, ou votre compte n’est pas actif. Rechargez la page.'

export function ligneVersPartenaire(l: LignePartenaire): Partenaire {
  return {
    id: l.id,
    nom: l.nom,
    categories: (l.categories ?? []) as CategoriePartenaire[],
    actif: l.actif,
    lienConvention: l.lien_convention ?? null,
    notes: l.notes ?? null,
  }
}

const parNom = (a: Partenaire, b: Partenaire) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })

/** Tous les partenaires, désactivés compris, triés par nom. */
export async function listerPartenaires(): Promise<Partenaire[]> {
  const { data, error } = await createClient().from('partenaires').select(COLONNES)
  if (error) throw error
  return (data as LignePartenaire[]).map(ligneVersPartenaire).sort(parNom)
}

/** Un partenaire ; null s'il n'existe pas ou reste invisible (compte inactif). */
export async function chargerPartenaire(id: string): Promise<Partenaire | null> {
  if (!UUID.test(id)) return null
  const { data, error } = await createClient().from('partenaires').select(COLONNES).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? ligneVersPartenaire(data as LignePartenaire) : null
}

export async function creerPartenaire(saisie: { nom: string; categories: CategoriePartenaire[] }): Promise<Partenaire> {
  const { data, error } = await createClient()
    .from('partenaires')
    .insert({ nom: saisie.nom.trim(), categories: saisie.categories })
    .select(COLONNES)
    .single()
  if (error) throw error
  return ligneVersPartenaire(data as LignePartenaire)
}

export type ModificationPartenaire = Partial<{
  nom: string
  categories: CategoriePartenaire[]
  lienConvention: string | null
  notes: string | null
  actif: boolean
}>

const COLONNE: { [K in keyof Required<ModificationPartenaire>]: string } = {
  nom: 'nom',
  categories: 'categories',
  lienConvention: 'lien_convention',
  notes: 'notes',
  actif: 'actif',
}

export async function modifierPartenaire(id: string, m: ModificationPartenaire): Promise<void> {
  const colonnes: Record<string, unknown> = {}
  for (const [cle, valeur] of Object.entries(m) as [keyof ModificationPartenaire, unknown][]) {
    if (valeur !== undefined) colonnes[COLONNE[cle]] = typeof valeur === 'string' ? valeur.trim() || null : valeur
  }
  if (Object.keys(colonnes).length === 0) return
  if (colonnes.nom === null) throw new Error('Le nom du partenaire est obligatoire.')
  await ecritureVerifiee(createClient().from('partenaires').update(colonnes).eq('id', id).select('id'), REFUS)
}

// ─── Liens avec les opérations et les clients ─────────────────────────────────

interface LigneLien {
  operation_id: string
  partenaire_id: string
  role: string
  created_at: string
}

const versLien = (l: LigneLien): LienOperation => ({
  operationId: l.operation_id,
  partenaireId: l.partenaire_id,
  role: l.role as RolePartenaireOperation,
  ajouteLe: l.created_at,
})

/** Partenaires des opérations, tous ou ceux d'un partenaire. */
export async function listerLiens(partenaireId?: string): Promise<LienOperation[]> {
  let requete = createClient().from('operation_partenaires').select('operation_id, partenaire_id, role, created_at')
  if (partenaireId) requete = requete.eq('partenaire_id', partenaireId)
  const { data, error } = await requete
  if (error) throw error
  return (data as LigneLien[]).map(versLien)
}

/** Ce que le récapitulatif lit des opérations : client, statut et montants reçus par Capsul. */
export async function operationsPourRecap(): Promise<OperationRecap[]> {
  const { data, error } = await createClient()
    .from('operations')
    .select('id, client_id, statut, commission_courtier, retro_commission_travaux, montant_pret')
  if (error) throw error
  const nombre = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return (data as Record<string, unknown>[]).map((o) => ({
    id: o.id as string,
    clientId: o.client_id as string,
    statut: o.statut as StatutOperation,
    commissionCourtier: nombre(o.commission_courtier),
    retroCommissionTravaux: nombre(o.retro_commission_travaux),
    montantPret: nombre(o.montant_pret),
  }))
}

/** Apporteur de chaque client qui en a un (origine « partenaire »). */
export async function apporteursDesClients(): Promise<Map<string, string | null>> {
  const { data, error } = await createClient()
    .from('clients')
    .select('id, apporteur_partenaire_id')
    .not('apporteur_partenaire_id', 'is', null)
  if (error) throw error
  return new Map((data as { id: string; apporteur_partenaire_id: string | null }[]).map((c) => [c.id, c.apporteur_partenaire_id]))
}

/**
 * Associe le partenaire à ces opérations, avec ce rôle, en une seule écriture : tout passe ou rien. Une
 * association qui existe déjà (ajoutée entre-temps) est ignorée. Chaque ajout écrit « partenaire ajouté » dans
 * le fil de l'opération (trigger c_operation_partenaires_apres). Rend le nombre d'associations ajoutées.
 */
export async function associerOperations(
  partenaireId: string, role: RolePartenaireOperation, operationIds: string[],
): Promise<number> {
  if (operationIds.length === 0) return 0
  const lignes = [...new Set(operationIds)].map((operation_id) => ({ operation_id, partenaire_id: partenaireId, role }))
  const { data, error } = await createClient()
    .from('operation_partenaires')
    .upsert(lignes, { onConflict: 'operation_id,partenaire_id,role', ignoreDuplicates: true })
    .select('operation_id')
  if (error) throw error
  return (data ?? []).length
}

// ─── Erreurs ──────────────────────────────────────────────────────────────────

const VALEURS_REFUSEES: [string, string][] = [
  ['partenaires_lien_convention', 'Collez le lien de partage de la convention (il commence par https://).'],
  ['partenaires_notes', 'Notes : 2 000 caractères au plus.'],
  ['partenaires_categories', 'Catégorie inconnue : rechargez la page.'],
]

/** Message d'une écriture sur un partenaire. */
export function messageErreurPartenaire(err: unknown): string {
  const { code, message } = lireErreur(err)
  if (code === '23514') return parContrainte(VALEURS_REFUSEES, message, messageErreurClient(err))
  if (code === '42501') return 'Votre compte n’est pas actif : il ne peut ni créer ni modifier un partenaire.'
  return messageErreurClient(err)
}

/** Message d'une association en lot : les droits sont ceux de chaque opération. */
export function messageErreurAssociation(err: unknown): string {
  const { code } = lireErreur(err)
  if (code === '42501') {
    return 'Rien n’a été associé : vous n’avez pas le droit de modifier l’une de ces opérations (chargé du client, intervenants et admins seulement). Décochez celles qui portent un cadenas.'
  }
  return messageErreurOperation(err)
}
