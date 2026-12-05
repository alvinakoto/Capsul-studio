import type { SupabaseClient } from '@supabase/supabase-js'

export interface ChargeContact {
  nom: string
  email: string | null
  telephone: string | null
}

/**
 * Coordonnées du chargé du dossier (page Conclusion de la fiche).
 * `phone` est une colonne récente de public.users : si elle n'existe pas encore
 * en base, on retombe sur nom + email plutôt que de faire échouer le PDF.
 */
export async function fetchChargeContact(
  supabase: SupabaseClient,
  chargeId: string,
): Promise<ChargeContact> {
  let { data, error } = await supabase
    .from('users')
    .select('full_name, email, phone')
    .eq('id', chargeId)
    .single()

  if (error) {
    ;({ data } = await supabase
      .from('users')
      .select('full_name, email')
      .eq('id', chargeId)
      .single())
  }

  const row = data as { full_name?: string | null; email?: string | null; phone?: string | null } | null
  return {
    nom: row?.full_name ?? 'Capsul',
    email: row?.email ?? null,
    telephone: row?.phone ?? null,
  }
}

/**
 * Admin au sens de la base (private.is_admin()) : rôle admin et compte actif.
 * Un admin désactivé n'a plus aucun droit d'admin.
 */
export function compteAdmin(compte: { role?: string | null; actif?: boolean | null } | null | undefined): boolean {
  return compte?.role === 'admin' && compte.actif === true
}

/** Vrai si l'utilisateur connecté est admin et actif (lecture de sa propre ligne, autorisée par la RLS). */
export async function estAdministrateur(supabase: SupabaseClient): Promise<boolean> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  const { data } = await supabase.from('users').select('role, actif').eq('id', user.id).maybeSingle()
  return compteAdmin(data as { role?: string; actif?: boolean } | null)
}

// ─── Annuaire de l'équipe ─────────────────────────────────────────────────────
// Lecture ouverte à tout membre actif (policy users_select, spécification v2,
// section 7, point 6) ; un compte inactif ne lit que sa propre ligne.

export interface Compte {
  id: string
  /** full_name tel que saisi (« Prénom NOM »), affiché tel quel partout. */
  nom: string
  email: string
  role: string
  actif: boolean
  fonctions: string[]
  admin: boolean
}

interface LigneCompte {
  id: string
  full_name: string | null
  email: string | null
  role: string | null
  actif: boolean | null
  fonctions: string[] | null
}

/**
 * Compte proposé comme chargé d'un client : actif et avec la fonction « charge ».
 * Les autres (gestion, déco) n'apparaissent pas dans les listes de chargés : le
 * compte admin du back-office porte le même nom qu'un compte chargé, il serait
 * proposé deux fois sous le même nom.
 */
export function peutEtreCharge(compte: Compte): boolean {
  return compte.actif && compte.fonctions.includes('charge')
}

function ligneVersCompte(l: LigneCompte): Compte {
  return {
    id: l.id,
    nom: l.full_name?.trim() || l.email?.split('@')[0] || 'Compte sans nom',
    email: l.email ?? '',
    role: l.role ?? 'charge',
    actif: l.actif === true,
    fonctions: l.fonctions ?? [],
    admin: compteAdmin(l),
  }
}

/** Tous les comptes lisibles, triés par nom (ordre alphabétique français). */
export async function listerComptes(supabase: SupabaseClient): Promise<Compte[]> {
  const { data, error } = await supabase.from('users').select('id, full_name, email, role, actif, fonctions')
  if (error) throw error
  return (data as LigneCompte[]).map(ligneVersCompte)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }))
}

/** Compte connecté et annuaire. `moi` est null sans session, ou si sa ligne n'est pas lisible. */
export async function chargerEquipe(supabase: SupabaseClient): Promise<{ moi: Compte | null; comptes: Compte[] }> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { moi: null, comptes: [] }
  const comptes = await listerComptes(supabase)
  return { moi: comptes.find((c) => c.id === user.id) ?? null, comptes }
}
