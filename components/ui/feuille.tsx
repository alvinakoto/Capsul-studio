'use client'

import * as React from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { XIcon } from 'lucide-react'

// Feuille d'action (spécification v2, règles téléphone : « feuilles en bas pour
// les actions ») : posée en bas de l'écran sur téléphone, au-dessus du clavier
// virtuel (--cs-clavier), et au centre à partir de 640 px. Focus piégé, Échap et
// clic extérieur ferment (comportements Radix). Pour une simple confirmation sur
// grand écran, components/ui/dialog.tsx suffit.
// Fermée, elle rend le clavier à l'élément qui l'avait ouverte : Radix ne le fait que pour son propre bouton, que ces
// feuilles n'ont pas. Sans défiler : la page vient peut-être d'aller montrer autre chose (« Le voir », sur une tâche).

const Feuille = DialogPrimitive.Root
const FeuilleFermer = DialogPrimitive.Close

/** Retient l'élément qui avait le clavier à l'ouverture, lu avant que le contenu ne le prenne. */
function Origine({ retenir }: { retenir: (el: Element | null) => void }) {
  const [el] = React.useState(() => (typeof document === 'undefined' ? null : document.activeElement))
  React.useEffect(() => { retenir(el) }, [el, retenir])
  return null
}

function FeuilleContenu({ titre, surtitre, description, pied, children, large = false, retenue = false }: {
  titre: string
  /** Au-dessus du titre : « Dossier 1 sur 8 ». */
  surtitre?: string
  description?: React.ReactNode
  /** Actions, en bas de la feuille (toujours visibles, même si le contenu défile). */
  pied?: React.ReactNode
  children?: React.ReactNode
  /** Plus large à partir de 640 px (listes à cocher, association en lot des partenaires). */
  large?: boolean
  /** Un clic à côté ne ferme pas : il perdrait ce qui est en cours (fichiers en cours d'envoi). */
  retenue?: boolean
}) {
  const origine = React.useRef<Element | null>(null)
  const retenir = React.useCallback((el: Element | null) => { origine.current = el }, [])
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(14,34,64,0.45)] duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
      <DialogPrimitive.Content
        onInteractOutside={retenue ? (e) => e.preventDefault() : undefined}
        onCloseAutoFocus={(e) => {
          const el = origine.current
          if (!(el instanceof HTMLElement) || !el.isConnected || el === document.body) return
          e.preventDefault()
          el.focus({ preventScroll: true })
        }}
        className={[
          'fixed inset-x-0 bottom-[var(--cs-clavier,0px)] z-50 mx-auto flex max-h-[calc(100dvh-24px-var(--cs-clavier,0px))] w-full flex-col',
          large ? 'max-w-[860px]' : 'max-w-[560px]',
          'rounded-t-[18px] bg-white shadow-[0_-12px_40px_-16px_rgba(14,34,64,.45)]',
          'duration-250 ease-out data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom motion-reduce:animate-none',
          'sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100vw-32px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[16px] sm:border sm:border-[var(--cs-line)]',
          'sm:max-h-[calc(100dvh-48px)] sm:data-open:slide-in-from-bottom-0 sm:data-open:fade-in-0 sm:data-open:zoom-in-[0.97] sm:data-closed:slide-out-to-bottom-0 sm:data-closed:fade-out-0',
        ].join(' ')}
      >
        <Origine retenir={retenir} />
        <div className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-[var(--cs-line)] sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4 px-5 pt-3 pb-3 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            {surtitre && <p className="cs-hint">{surtitre}</p>}
            <DialogPrimitive.Title className="cs-h2">{titre}</DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="cs-sub mt-1">{description}</DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{titre}</DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]"
            aria-label="Fermer"
          >
            <XIcon size={19} strokeWidth={2} aria-hidden="true" />
          </DialogPrimitive.Close>
        </div>
        {children && <div className="min-h-0 overflow-y-auto px-5 pb-4 sm:px-6">{children}</div>}
        {pied && (
          <div
            className="flex flex-wrap justify-end gap-2 border-t border-[var(--cs-line-soft)] px-5 pt-3 sm:px-6"
            style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}
          >
            {pied}
          </div>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export { Feuille, FeuilleFermer, FeuilleContenu }
