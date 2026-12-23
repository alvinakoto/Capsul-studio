'use client'

import * as React from "react"

import { cn } from "@/lib/utils"

export interface TextareaProps extends React.ComponentProps<"textarea"> {
  minRows?: number
}

/**
 * Textarea qui grandit avec son contenu (jusqu'à ce que le texte tienne
 * entier) plutôt que de le faire défiler dans une boîte de hauteur fixe.
 */
function Textarea({ className, minRows = 3, value, onInput, ref: refExterne, ...props }: TextareaProps) {
  const ref = React.useRef<HTMLTextAreaElement>(null)
  // Ref de l'appelant (curseur des mentions, components/operations/CompositeurCommentaire.tsx), en plus de la
  // nôtre, qui sert à la hauteur
  const poserRef = React.useCallback((el: HTMLTextAreaElement | null) => {
    ref.current = el
    if (typeof refExterne === 'function') refExterne(el)
    else if (refExterne) refExterne.current = el
  }, [refExterne])

  const resize = React.useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    // Champ dans un onglet caché : rien à mesurer (0), il garde sa hauteur de départ
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight}px`
  }, [])

  React.useEffect(() => {
    resize()
  }, [value, minRows, resize])

  // La largeur change (onglet affiché, téléphone tourné, fenêtre redimensionnée) : le texte se remet en page
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    let largeur = el.clientWidth
    const observateur = new ResizeObserver(() => {
      if (el.clientWidth === largeur) return
      largeur = el.clientWidth
      resize()
    })
    observateur.observe(el)
    return () => observateur.disconnect()
  }, [resize])

  return (
    <textarea
      ref={poserRef}
      rows={minRows}
      data-slot="textarea"
      value={value}
      onInput={(e) => {
        resize()
        onInput?.(e)
      }}
      className={cn(
        "flex w-full rounded-[9px] border border-[var(--cs-line)] bg-white px-3 py-2.5 text-[13.5px] leading-relaxed text-[var(--cs-ink)] transition-[border-color,box-shadow] hover:border-[#D3CDC1]",
        "ring-offset-background placeholder:text-muted-foreground",
        "focus-visible:outline-none focus-visible:border-[var(--cs-navy)] focus-visible:shadow-[0_0_0_3px_rgba(14,34,64,.08)]",
        "resize-none overflow-hidden",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
