'use client'

import { useCallback, useRef } from 'react'

// Liste dont une ligne va partir d'elle-même (tâche cochée, document supprimé) : jamais sous la souris ni sous le clavier, pour
// que rien ne glisse pendant qu'on vise « Annuler » ou la ligne suivante. Importer, ne jamais recopier.

export function useGardeListe() {
  /** `ref` de l'élément qui contient la liste. */
  const zone = useRef<HTMLDivElement>(null)
  /**
   * Vrai tant que la souris ou le clavier est dans la liste. Demandé au navigateur au moment de savoir, et non suivi par des
   * onPointerEnter et onPointerLeave : un menu qui se ferme sous la souris ne dit jamais qu'elle est partie. Au doigt, rien
   * n'est survolé (iOS garde pourtant `:hover` après un appui).
   */
  const visee = useCallback(() => {
    const el = zone.current
    return !!el && ((window.matchMedia('(hover: hover)').matches && el.matches(':hover')) || !!el.querySelector(':focus-visible'))
  }, [])
  return { zone, visee }
}
