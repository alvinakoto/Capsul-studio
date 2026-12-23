'use client'

import { useEffect } from 'react'

const STUDIO = 'Capsul Studio'

/**
 * Titre de l'onglet du navigateur : « 76 boulevard Pasteur · Capsul Studio ». Vide pendant la lecture des données :
 * « Capsul Studio ». Remis à zéro en quittant la page, pour qu'un nom de client ne reste pas après une déconnexion.
 * Au chargement direct d'une page, Next.js pose son propre titre (celui de app/layout.tsx) après cet effet : l'en-tête
 * du document est donc suivi, et le titre remis (constaté avec Next 16.2).
 */
export function useTitrePage(titre: string | null | undefined) {
  useEffect(() => {
    const voulu = titre ? `${titre} · ${STUDIO}` : STUDIO
    const poser = () => { if (document.title !== voulu) document.title = voulu }
    poser()
    const observateur = new MutationObserver(poser)
    observateur.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => {
      observateur.disconnect()
      document.title = STUDIO
    }
  }, [titre])
}
