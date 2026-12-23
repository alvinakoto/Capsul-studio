'use client'

import { useEffect, useRef } from 'react'
import { ecrireBrut, lireBrut } from './etatGarde'

// Position dans une liste, retrouvée au retour depuis une fiche (lien retour ou bouton du navigateur) et au
// rechargement (décembre 2026). Les listes chargent leurs données après l'affichage : le navigateur ne peut
// pas remettre la position tout seul (la page est encore courte), elle est donc remise une fois la liste
// affichée. Une arrivée par le menu ou par un lien repart du haut. Gardée pour l'onglet (sessionStorage).

let dernierRetour = Number.NEGATIVE_INFINITY
let pagesVues = 0
// Adresse de la première page du document (module chargé par AppLayout, dès l'arrivée)
const cheminInitial = typeof window === 'undefined' ? '' : window.location.pathname

// Retours de l'historique (popstate, aussi celui de router.back()), écoutés dès le chargement du module : Next affiche la
// page d'avant pendant sa propre écoute, posée au premier affichage, et cette page doit déjà savoir qu'on y revient. Une
// écoute posée plus tard (AppLayout monté après une connexion) passerait après la sienne.
if (typeof window !== 'undefined') window.addEventListener('popstate', () => { dernierRetour = performance.now() })

/** Tenu par SuiviNavigation (AppLayout), toujours monté : pages affichées depuis le chargement du document. */
export function notePageVue() { pagesVues += 1 }

/** La page qui s'affiche vient-elle d'un retour dans l'historique, ou d'un rechargement ? */
function arriveeParRetour(): boolean {
  if (performance.now() - dernierRetour < 3000) {
    // Consommé par la première page montée : une arrivée par le menu juste après repart du haut
    dernierRetour = Number.NEGATIVE_INFINITY
    return true
  }
  // Seule la première page du document peut venir d'un rechargement (une page montée sous Suspense
  // s'affiche après que SuiviNavigation l'a comptée : jusqu'à 1)
  if (pagesVues > 1 || window.location.pathname !== cheminInitial) return false
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  return nav?.type === 'reload' || nav?.type === 'back_forward'
}

/** Remet la position de la liste `cle` quand `pret` (liste affichée), puis la note à chaque défilement. */
export function useDefilementGarde(cle: string, pret: boolean) {
  const retour = useRef<boolean | null>(null)
  const fait = useRef(false)
  useEffect(() => { retour.current = arriveeParRetour() }, [])

  useEffect(() => {
    if (!pret) return
    const cleStockage = `capsul.defilement.${cle}`
    const chemin = window.location.pathname
    if (!fait.current) {
      fait.current = true
      const y = lireBrut('onglet', cleStockage)
      if (retour.current && typeof y === 'number' && y > 0) {
        requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)))
      }
    }
    let prevu = 0
    const noter = () => {
      if (prevu) return
      prevu = requestAnimationFrame(() => {
        prevu = 0
        // Pendant un changement de page, l'adresse est déjà la nouvelle : rien n'est noté
        if (window.location.pathname === chemin) ecrireBrut('onglet', cleStockage, Math.round(window.scrollY))
      })
    }
    window.addEventListener('scroll', noter, { passive: true })
    return () => {
      window.removeEventListener('scroll', noter)
      if (prevu) cancelAnimationFrame(prevu)
    }
  }, [pret, cle])
}
