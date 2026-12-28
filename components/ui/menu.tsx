'use client'

import { createContext, useContext, type ReactNode } from 'react'
import Link from 'next/link'
import { DropdownMenu } from 'radix-ui'
import { EllipsisIcon, type LucideIcon } from 'lucide-react'
import { useApresFermeture } from '@/lib/hooks/apresFermeture'

// Menu « … » d'une fiche ou d'un message : les actions rares, à côté du seul bouton principal. `modal={false}` : un
// élément du menu ouvre souvent une feuille, et un menu modal laisserait la page bloquée derrière elle (pointer-events
// sur <body>, même piège que les listes Radix). L'action part une fois le menu fermé (lib/hooks/apresFermeture.ts).
// Importer, ne jamais recopier.

const Choix = createContext<(action: () => void) => void>((action) => action())

const CLASSE_ELEMENT =
  'flex w-full cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] font-medium outline-none ' +
  'pointer-coarse:min-h-11 data-highlighted:bg-[var(--cs-ivory)] data-disabled:cursor-not-allowed data-disabled:opacity-50 '

export function MenuActions({ libelle, children, className = '' }: {
  /** Annoncé et montré au survol : « Autres actions ». */
  libelle: string
  children: ReactNode
  className?: string
}) {
  const { choisir, onCloseAutoFocus } = useApresFermeture()
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className={`cs-btn cs-btn-icon shrink-0 data-[state=open]:bg-[var(--cs-ivory)] max-sm:border-transparent max-sm:bg-transparent ${className}`} aria-label={libelle} title={libelle}>
        <EllipsisIcon size={18} strokeWidth={2.2} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          onCloseAutoFocus={onCloseAutoFocus}
          className="z-50 min-w-[232px] max-w-[calc(100vw-24px)] rounded-[13px] border border-[var(--cs-line)] bg-white p-1.5 shadow-[0_2px_6px_rgba(14,34,64,.06),0_18px_44px_-18px_rgba(14,34,64,.38)] duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-[0.98] motion-reduce:animate-none"
        >
          <Choix.Provider value={choisir}>{children}</Choix.Provider>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function Contenu({ icone: Icone, detail, children }: { icone: LucideIcon; detail?: ReactNode; children: ReactNode }) {
  return (
    <>
      <Icone size={16} strokeWidth={2} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        {children}
        {detail && <span className="block text-[13px] font-normal" style={{ color: 'var(--cs-mist)' }}>{detail}</span>}
      </span>
    </>
  )
}

export function ElementMenu({ icone, detail, danger = false, onChoisir, children }: {
  icone: LucideIcon
  detail?: ReactNode
  /** En rouge : ce qui arrête quelque chose (abandonner). */
  danger?: boolean
  onChoisir: () => void
  children: ReactNode
}) {
  const choisir = useContext(Choix)
  return (
    <DropdownMenu.Item className={CLASSE_ELEMENT} style={{ color: danger ? 'var(--cs-neg)' : 'var(--cs-navy)' }} onSelect={() => choisir(onChoisir)}>
      <Contenu icone={icone} detail={detail}>{children}</Contenu>
    </DropdownMenu.Item>
  )
}

/** Lien du menu : page de l'application, appel (tel:), fichier à enregistrer, ou adresse externe dans un nouvel onglet. */
export function LienMenu({ icone, detail, href, externe = false, telechargement = false, children }: {
  icone: LucideIcon
  detail?: ReactNode
  href: string
  externe?: boolean
  /** Un fichier envoyé en pièce jointe, pas une page : <Link> le chargerait d'avance (sans `download`, voir LienDocument). */
  telechargement?: boolean
  children: ReactNode
}) {
  const interieur = <Contenu icone={icone} detail={detail}>{children}</Contenu>
  return (
    <DropdownMenu.Item asChild className={CLASSE_ELEMENT} style={{ color: 'var(--cs-navy)' }}>
      {telechargement ? <a href={href}>{interieur}</a>
        : href.startsWith('/')
          ? <Link href={href}>{interieur}</Link>
          : <a href={href} {...(externe ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{interieur}</a>}
    </DropdownMenu.Item>
  )
}

export const SeparateurMenu = () => <DropdownMenu.Separator className="my-1.5 h-px bg-[var(--cs-line-soft)]" />
