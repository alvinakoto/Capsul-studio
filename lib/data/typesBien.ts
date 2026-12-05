// Types de bien : source unique pour les fiches (wizard), les lots d'un immeuble
// et les opérations (spécification v2, « Principes », point 7). La base stocke
// ces codes tels quels (CHECK de projects.type_bien et operations.type_bien,
// comparés par test/suivi.ts). Importer, ne jamais recopier.

/** Typologies d'un logement, seules proposées pour un lot d'immeuble. */
export const TYPOLOGIES = ['studio', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6+'] as const
export type Typologie = (typeof TYPOLOGIES)[number]

/** Types d'une fiche (projects.type_bien). */
export const TYPES_BIEN_FICHE = [...TYPOLOGIES, 'maison', 'immeuble'] as const
export type TypeBienFiche = (typeof TYPES_BIEN_FICHE)[number]

/** Types d'une opération (operations.type_bien) : ceux des fiches, plus lot et local. */
export const TYPES_BIEN_OPERATION = [...TYPES_BIEN_FICHE, 'lot', 'local'] as const
export type TypeBienOperation = (typeof TYPES_BIEN_OPERATION)[number]

export const LIBELLES_TYPE_BIEN: Record<TypeBienOperation, string> = {
  studio: 'Studio',
  T1: 'T1',
  T2: 'T2',
  T3: 'T3',
  T4: 'T4',
  T5: 'T5',
  'T6+': 'T6+',
  maison: 'Maison',
  immeuble: 'Immeuble',
  lot: 'Lot',
  local: 'Local',
}

/** Libellé d'un type de bien ; un code inconnu est rendu tel quel. */
export function libelleTypeBien(code: string | null | undefined): string | null {
  if (!code) return null
  return LIBELLES_TYPE_BIEN[code as TypeBienOperation] ?? code
}
