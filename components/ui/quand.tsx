'use client'

import { useSyncExternalStore } from 'react'
import { horodatage } from '@/lib/data/activites'
import { quand } from '@/lib/utils/dates'

// Moment d'un message ou d'une notification, comme on le dit (« il y a 20 min », « hier à 15 h 54 »), tenu à jour
// tant que la page est ouverte. La date complète est au survol. Importer, ne jamais recopier.

const MINUTE = 60_000
const abonnes = new Set<() => void>()
let minuterie: number | undefined

/** Une seule minuterie pour toute la page, arrêtée quand plus aucune date n'est affichée. */
function abonner(rappel: () => void) {
  abonnes.add(rappel)
  if (minuterie === undefined) minuterie = window.setInterval(() => abonnes.forEach((f) => f()), MINUTE)
  return () => {
    abonnes.delete(rappel)
    if (abonnes.size === 0) {
      window.clearInterval(minuterie)
      minuterie = undefined
    }
  }
}

export function Quand({ iso, className }: { iso: string; className?: string }) {
  // Minute en cours : change toutes les 60 s, stable entre deux ; 0 au rendu serveur (date complète)
  const minute = useSyncExternalStore(abonner, () => Math.floor(Date.now() / MINUTE), () => 0)
  const complete = horodatage(iso)
  return (
    <time dateTime={iso} title={complete} className={className}>
      {minute ? quand(iso, new Date((minute + 1) * MINUTE - 1)) : complete}
    </time>
  )
}
