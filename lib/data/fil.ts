// ============================================================
// Fil d'activité : ordre et fusion des lignes reçues (v2, sprint 3)
// ============================================================
// Le fil s'affiche du plus récent au plus ancien, par pages de 30. Une première page relue (abonnement temps
// réel, retour au premier plan, retour du réseau) remplace le début du fil sans perdre les pages plus anciennes
// déjà lues ; une ligne reçue en temps réel (nouveau commentaire, commentaire modifié ou retiré) remplace la
// même ligne ou s'ajoute à sa place. Importer, ne jamais recopier.

/** Lignes du fil : identifiant et heure (ISO) suffisent pour l'ordre. */
export interface LigneOrdonnee {
  id: number
  creeLe: string
}

/** Taille d'une page du fil (lib/supabase/operations.ts, listerFil). */
export const PAGE_FIL = 30

const instant = (e: LigneOrdonnee) => Date.parse(e.creeLe) || 0

/** Ordre du fil : du plus récent au plus ancien, puis par identifiant décroissant. */
export const ordreFil = (a: LigneOrdonnee, b: LigneOrdonnee): number => instant(b) - instant(a) || b.id - a.id

/** Vrai si `x` vient après `y` dans le fil (plus ancien). */
export const plusAncien = (x: LigneOrdonnee, y: LigneOrdonnee): boolean => ordreFil(x, y) > 0

/** Première page relue : elle remplace le début du fil, les pages plus anciennes déjà lues restent. */
export function fusionnerPage<T extends LigneOrdonnee>(liste: T[], page: T[]): T[] {
  if (page.length < PAGE_FIL) return page
  const borne = page[page.length - 1]
  return [...page, ...liste.filter((x) => plusAncien(x, borne) && !page.some((p) => p.id === x.id))]
}

/**
 * Ligne reçue (temps réel, publication, modification) : remplace la même ligne, ou s'ajoute à sa place. Une
 * ligne plus ancienne que la dernière lue, quand le fil n'est pas lu jusqu'au bout, arrivera avec la page
 * suivante.
 */
export function integrer<T extends LigneOrdonnee>(liste: T[], e: T, complet: boolean): T[] {
  if (liste.some((x) => x.id === e.id)) return liste.map((x) => (x.id === e.id ? e : x))
  const dernier = liste[liste.length - 1]
  if (!complet && dernier && plusAncien(e, dernier)) return liste
  return [...liste, e].sort(ordreFil)
}
