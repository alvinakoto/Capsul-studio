'use client'

import { useEffect, useEffectEvent } from 'react'

// Liste d'un dossier tenue à jour (tâches, documents) : relue quand elle change, ici ou chez un collègue, au retour au premier
// plan et au retour du réseau. Des demandes rapprochées n'en font qu'une : un changement d'étape crée plusieurs tâches d'un
// coup, une fenêtre ajoute plusieurs documents. Importer, ne jamais recopier.

const REGROUPEMENT = 300

/** `abonner` (stable : useCallback, ou fonction d'un module) reçoit de quoi demander une relecture, et rend de quoi se désabonner. */
export function useRelecture(relire: () => unknown, abonner: (demander: () => void) => () => void) {
  const surDemande = useEffectEvent(() => { void relire() })
  useEffect(() => {
    let minuterie: number | undefined
    const demander = () => {
      window.clearTimeout(minuterie)
      minuterie = window.setTimeout(() => surDemande(), REGROUPEMENT)
    }
    const desabonner = abonner(demander)
    const auPremierPlan = () => { if (document.visibilityState === 'visible') demander() }
    document.addEventListener('visibilitychange', auPremierPlan)
    window.addEventListener('online', demander)
    return () => {
      window.clearTimeout(minuterie)
      document.removeEventListener('visibilitychange', auPremierPlan)
      window.removeEventListener('online', demander)
      desabonner()
    }
  }, [abonner])
}
