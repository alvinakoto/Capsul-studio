'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ecrireBrut, lireBrut } from './etatGarde'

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
 * Garde `valeurs` tant que `modifie` est vrai (revenue à l'état de départ, la saisie n'a plus de brouillon).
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
    /** Brouillon repris à l'ouverture (null après « Repartir de zéro ») : tant que la saisie n'a pas bougé,
     * il n'est pas réécrit (sa date et son nombre de photos restent les siens). */
    reprise?: Brouillon<unknown> | null
  },
): { garde: boolean; effacer: () => void } {
  const [garde, setGarde] = useState(true)
  const json = JSON.stringify(valeurs)
  const termine = useRef(false)
  // Dernière saisie, écrite tout de suite si la page se ferme ou si le formulaire disparaît avant le délai
  const enAttente = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (termine.current) return
    const ecrire = () => {
      enAttente.current = null
      if (termine.current) return
      if (!modifie) {
        ecrireBrut('appareil', PREFIXE + cle, undefined)
        return
      }
      if (reprise && JSON.stringify(reprise.valeurs) === json && photos === 0) return
      const stocke: Stocke<T> = { v: JSON.parse(json) as T, t: Date.now(), base, photos: Math.max(photos, reprise?.photos ?? 0) }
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
  }, [])

  const effacer = useCallback(() => {
    termine.current = true
    enAttente.current = null
    ecrireBrut('appareil', PREFIXE + cle, undefined)
  }, [cle])

  return { garde, effacer }
}

/** « Repartir de zéro » : efface le brouillon d'un formulaire (sans attendre son démontage). */
export function effacerBrouillon(cle: string) {
  ecrireBrut('appareil', PREFIXE + cle, undefined)
}
