'use client'

import { useCallback, useRef } from 'react'

// Action choisie dans un menu ou une feuille, lancée une fois celui-ci fermé (v2, sprint 4). Lancée tout de suite, la
// fenêtre qu'elle ouvre se verrait reprendre le clavier par le menu qui le rend à son bouton en se fermant ; ici, elle
// s'ouvre ensuite, garde le clavier, et le rend à ce même bouton. Importer, ne jamais recopier.

export function useApresFermeture() {
  const action = useRef<(() => void) | null>(null)
  /** Retient l'action ; le menu se ferme de lui-même (la feuille, par son état). */
  const choisir = useCallback((a: () => void) => { action.current = a }, [])
  /** À passer au contenu Radix du menu ou de la feuille. */
  const onCloseAutoFocus = useCallback(() => {
    const a = action.current
    action.current = null
    if (a) window.setTimeout(a, 0)
  }, [])
  return { choisir, onCloseAutoFocus }
}
