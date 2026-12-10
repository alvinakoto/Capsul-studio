import { createClient } from '@/lib/supabase/client'
import type { CategoriePartenaire } from '@/lib/data/suivi'

// ============================================================
// Partenaires (v2) : courtier, CGP, entreprises, assurances…
// ============================================================
// L'équipe active lit, ajoute, modifie et désactive ; aucune suppression
// (spécification v2, section 7, point 8). Nom unique sans casse ni accents
// (index partenaires_nom_uniq) : un doublon est refusé par la base (23505,
// traduit par messageErreurClient de lib/supabase/clients.ts).

export interface Partenaire {
  id: string
  nom: string
  categories: CategoriePartenaire[]
  /** Désactivé, jamais supprimé : il reste lisible sur les clients qu'il a apportés. */
  actif: boolean
}

interface LignePartenaire {
  id: string
  nom: string
  categories: string[] | null
  actif: boolean
}

export function ligneVersPartenaire(l: LignePartenaire): Partenaire {
  return { id: l.id, nom: l.nom, categories: (l.categories ?? []) as CategoriePartenaire[], actif: l.actif }
}

const parNom = (a: Partenaire, b: Partenaire) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })

/** Tous les partenaires, désactivés compris, triés par nom. */
export async function listerPartenaires(): Promise<Partenaire[]> {
  const { data, error } = await createClient().from('partenaires').select('id, nom, categories, actif')
  if (error) throw error
  return (data as LignePartenaire[]).map(ligneVersPartenaire).sort(parNom)
}

export async function creerPartenaire(saisie: { nom: string; categories: CategoriePartenaire[] }): Promise<Partenaire> {
  const { data, error } = await createClient()
    .from('partenaires')
    .insert({ nom: saisie.nom.trim(), categories: saisie.categories })
    .select('id, nom, categories, actif')
    .single()
  if (error) throw error
  return ligneVersPartenaire(data as LignePartenaire)
}
