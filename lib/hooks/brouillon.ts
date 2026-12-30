'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ecrireBrut, lireBrut, memeCompte, stockage } from './etatGarde'

// Brouillons des saisies pas encore enregistrées (nouveau projet, modification d'un projet, nouvelle
// opération, nouveau client ; décembre 2026). Un rechargement, une fermeture d'onglet ou un onglet que le
// téléphone libère en arrière-plan ne perd plus la saisie : elle est gardée dans le navigateur 0,4 s après la
// dernière frappe, puis reprise à la prochaine ouverture du formulaire, avec un bandeau pour repartir de zéro.
// Effacé à l'enregistrement, à la déconnexion (effacerEtatsDuCompte) et au bout de 7 jours. Les photos ne
// sont pas gardées (fichiers) : le bandeau le dit. Importer, ne jamais recopier.

const PREFIXE = 'capsul.brouillon.'
const DUREE_MS = 7 * 24 * 3600 * 1000
const DELAI_MS = 400

interface Stocke<T> { v: T; t: number; base: string | null; photos: number }

export interface Brouillon<T> {
  valeurs: T
  enregistreLe: Date
  /** Photos ajoutées au moment du brouillon, à remettre (les fichiers ne sont pas gardés). */
  photos: number
}

/**
 * Brouillon d'un formulaire, s'il a moins de 7 jours et part de la même version de la fiche (`base` :
 * updated_at de la fiche modifiée ; une fiche changée depuis écarte le brouillon). Sinon null, et un
 * brouillon périmé est effacé.
 */
export function lireBrouillon<T>(cle: string, base: string | null = null): Brouillon<T> | null {
  const s = lireBrut('appareil', PREFIXE + cle) as Stocke<T> | undefined
  if (!s || typeof s !== 'object' || typeof s.t !== 'number' || !('v' in s)) return null
  if (Date.now() - s.t > DUREE_MS || (s.base ?? null) !== base) {
    ecrireBrut('appareil', PREFIXE + cle, undefined)
    return null
  }
  return { valeurs: s.v, enregistreLe: new Date(s.t), photos: typeof s.photos === 'number' ? s.photos : 0 }
}

/**
 * Garde `valeurs` tant que `modifie` est vrai (revenue à l'état de départ, la saisie n'a plus de brouillon). Un brouillon repris
 * et laissé tel quel n'est pas réécrit : il garde sa date.
 * Retourne `garde` (false si le navigateur refuse : le formulaire avertit alors avant de quitter la page)
 * et `effacer`, à appeler une fois la saisie enregistrée : plus rien n'est écrit ensuite.
 */
export function useBrouillon<T>(
  cle: string,
  valeurs: T,
  { modifie, base = null, photos = 0, reprise = null }: {
    modifie: boolean
    base?: string | null
    photos?: number
    /** Brouillon repris à l'ouverture (null après « Repartir de zéro ») : ses photos restent à remettre. */
    reprise?: Brouillon<unknown> | null
  },
): { garde: boolean; effacer: () => void } {
  const [garde, setGarde] = useState(true)
  const json = JSON.stringify(valeurs)
  /** Clé dont la saisie est enregistrée, ou abandonnée : plus rien ne s'y écrit. */
  const finie = useRef<string | null>(null)
  // Dernière saisie, écrite tout de suite si la page se ferme, si le formulaire disparaît avant le délai ou s'il passe à une autre
  const enAttente = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (finie.current === cle) return
    const ecrire = () => {
      enAttente.current = null
      if (finie.current === cle || !memeCompte()) return
      if (!modifie) {
        ecrireBrut('appareil', PREFIXE + cle, undefined)
        return
      }
      const stocke: Stocke<T> = { v: JSON.parse(json) as T, t: Date.now(), base, photos: Math.max(photos, reprise?.photos ?? 0) }
      // Comparée à ce qui est gardé, pas à ce qui a été repris : une phrase ajoutée puis retirée doit s'effacer du brouillon aussi
      const ecrit = lireBrut('appareil', PREFIXE + cle) as Stocke<T> | undefined
      if (ecrit && JSON.stringify({ ...ecrit, t: stocke.t }) === JSON.stringify(stocke)) return
      setGarde(ecrireBrut('appareil', PREFIXE + cle, stocke))
    }
    enAttente.current = ecrire
    const minuterie = setTimeout(ecrire, DELAI_MS)
    return () => clearTimeout(minuterie)
  }, [cle, json, modifie, base, photos, reprise])

  useEffect(() => {
    const vider = () => enAttente.current?.()
    window.addEventListener('pagehide', vider)
    return () => {
      window.removeEventListener('pagehide', vider)
      vider()
    }
  }, [cle])

  const effacer = useCallback(() => {
    finie.current = cle
    enAttente.current = null
    ecrireBrut('appareil', PREFIXE + cle, undefined)
  }, [cle])

  return { garde, effacer }
}

/** Brouillons dont la clé commence ainsi, du plus récent au plus ancien : plusieurs saisies peuvent attendre sur un même dossier. */
export function brouillonsDe<T>(debut: string, valide: (v: unknown) => v is T): (Brouillon<T> & { cle: string })[] {
  const cles = Object.keys(stockage('appareil') ?? {}).filter((c) => c.startsWith(PREFIXE + debut)).map((c) => c.slice(PREFIXE.length))
  return cles
    .flatMap((cle) => { const b = lireBrouillon<unknown>(cle); return b && valide(b.valeurs) ? [{ ...b, valeurs: b.valeurs, cle }] : [] })
    .sort((a, b) => b.enregistreLe.getTime() - a.enregistreLe.getTime())
}

/** « Repartir de zéro » : efface le brouillon d'un formulaire (sans attendre son démontage). */
export function effacerBrouillon(cle: string) {
  ecrireBrut('appareil', PREFIXE + cle, undefined)
}
