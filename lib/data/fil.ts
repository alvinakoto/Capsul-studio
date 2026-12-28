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

const MINUTES_ENSEMBLE = 10

interface LigneDocument extends LigneOrdonnee {
  evenement: string | null
  auteurId: string | null
  operationId: string | null
  donnees: Record<string, unknown>
}

/**
 * Lignes affichées du fil. Des documents ajoutés ensemble (à la suite, par la même personne, dans le même dossier, en moins
 * de dix minutes) n'en font qu'une (« 3 documents ajoutés : … »), du premier ajouté au dernier. Un document supprimé puis
 * repris aussitôt par la même personne n'en laisse aucune. Le reste, une ligne chacun.
 */
export function regrouperDocuments<T extends LigneDocument>(liste: T[]): T[][] {
  const lignes: T[][] = []
  const annulees = suppressionsAnnulees(liste)
  for (const e of liste) {
    if (annulees.has(e.id)) continue
    const groupe = lignes[lignes.length - 1]
    const dernier = groupe?.[groupe.length - 1]   // le plus récent du groupe : le fil se lit à rebours
    if (e.evenement === 'document_ajoute' && dernier?.evenement === 'document_ajoute' && e.auteurId === dernier.auteurId
      && e.operationId === dernier.operationId && instant(dernier) - instant(e) < MINUTES_ENSEMBLE * 60_000) groupe.unshift(e)
    else lignes.push([e])
  }
  return lignes
}

/** « Annuler » après une suppression : la base garde les deux événements, qui préviennent les écrans ouverts ailleurs. */
function suppressionsAnnulees(liste: LigneDocument[]): Set<number> {
  const annulees = new Set<number>()
  liste.forEach((e, i) => {
    if (e.evenement !== 'document_retabli') return
    const avant = liste.slice(i + 1).find((x) => x.evenement?.startsWith('document_') && x.donnees?.document_id === e.donnees?.document_id)
    if (avant?.evenement !== 'document_supprime' || avant.auteurId !== e.auteurId || instant(e) - instant(avant) >= MINUTES_ENSEMBLE * 60_000) return
    annulees.add(e.id).add(avant.id)
  })
  return annulees
}
