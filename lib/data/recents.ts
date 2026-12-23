// ============================================================
// Derniers dossiers ouverts
// ============================================================
// Règles pures de « Récents » (lot 3 de la reprise de l'interface, décembre 2026), testées par test/aujourdhui.ts :
// barre latérale, et recherche avant qu'on ait tapé quoi que ce soit. La liste est gardée sur l'appareil et effacée à la
// déconnexion (components/layout/recents.ts). Importer, ne jamais recopier.

import type { TypeTrouvable } from './rechercheGlobale'

export type TypeRecent = Exclude<TypeTrouvable, 'partenaire'>

export interface Recent {
  type: TypeRecent
  id: string
  titre: string
  /** « Mélanie Lamotte · Toulouse » pour une opération. */
  detail: string | null
}

export const MAX_RECENTS = 8
const TYPES: readonly string[] = ['operation', 'client', 'fiche'] satisfies TypeRecent[]

/** Le dossier ouvert passe en tête, avec son nom actuel ; la même liste si rien ne change. */
export function noter(liste: Recent[], r: Recent): Recent[] {
  const tete = liste[0]
  if (tete && tete.type === r.type && tete.id === r.id && tete.titre === r.titre && tete.detail === r.detail) return liste
  return [r, ...oublier(liste, r.type, r.id)].slice(0, MAX_RECENTS)
}

/** Dossier introuvable (client fusionné, fiche supprimée) : il sort de la liste. */
export function oublier(liste: Recent[], type: TypeRecent, id: string): Recent[] {
  return liste.filter((x) => x.type !== type || x.id !== id)
}

/** Relecture du navigateur : les entrées abîmées sont retirées ; undefined si ce n'est pas une liste. */
export function validerRecents(v: unknown): Recent[] | undefined {
  if (!Array.isArray(v)) return undefined
  return v
    .filter((x): x is Recent => !!x && typeof x === 'object' && TYPES.includes(x.type) && typeof x.id === 'string' && typeof x.titre === 'string')
    .map((x) => ({ type: x.type, id: x.id, titre: x.titre.slice(0, 200), detail: typeof x.detail === 'string' ? x.detail.slice(0, 200) : null }))
    .slice(0, MAX_RECENTS)
}
