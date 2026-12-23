'use client'

import { useSyncExternalStore } from 'react'
import { aujourdhuiParis } from '@/lib/utils/dates'

// Date du jour à Paris, tenue à jour quand la page reste ouverte la nuit (vérifiée chaque minute et au retour au premier
// plan). null au rendu serveur : une page construite d'avance porterait la date de sa construction.

function abonner(rappel: () => void) {
  const minuterie = window.setInterval(rappel, 60_000)
  document.addEventListener('visibilitychange', rappel)
  return () => {
    window.clearInterval(minuterie)
    document.removeEventListener('visibilitychange', rappel)
  }
}

export function useJour(): string | null {
  return useSyncExternalStore(abonner, aujourdhuiParis, () => null)
}
