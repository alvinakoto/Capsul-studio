'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ChevronRightIcon, PlusIcon, UserRoundIcon, XIcon, type LucideIcon } from 'lucide-react'
import { AUJOURDHUI, NOUVEAU, NOUVEAU_PROJET, NOUVELLE_TACHE, entreesNav, estActif } from './navigation'
import { useAttente } from './attente'
import { Pastille } from './notifications'
import { FERMER, FEUILLE, FOND_FEUILLE, PanneauCompte } from './PanneauCompte'
import { useNouvelleTache } from '@/components/taches/NouvelleTache'
import { texteAttente } from '@/lib/data/aujourdhui'
import { useApresFermeture } from '@/lib/hooks/apresFermeture'

// Barre d'onglets du bas, à la place de la barre latérale sous 1 024 px :
// à portée du pouce, icône + libellé, au-dessus de la barre d'accueil de l'iPhone.
// Suivi allumé : Aujourd'hui (avec sa pastille), Opérations, Nouveau, Clients, Fiches ; le compte est derrière
// l'avatar d'« Aujourd'hui » (PanneauCompte.tsx). Éteint, comme aujourd'hui : Projets, Nouveau, Villes, Compte.
// Hauteur (hors zone sûre) : --cs-nav-bas-h, dans globals.css.

const ONGLET =
  'relative flex min-h-[var(--cs-nav-bas-h)] flex-1 flex-col items-center justify-center gap-1 max-[24.3rem]:[[data-suivi]_&]:flex-auto ' +
  'text-[length:var(--cs-t-onglet)] font-semibold tracking-[0.01em] transition-colors duration-150 ' +
  'focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--cs-gold)] ' +
  'active:bg-white/[0.06]'

/** Même hauteur pour toutes les icônes (dont la pastille « Nouveau ») : libellés alignés. */
function ZoneIcone({ children }: { children: React.ReactNode }) {
  return <span className="flex h-[30px] items-center justify-center">{children}</span>
}

function Onglet({ href, label, Icone, actif, attente, annonce }: {
  href: string
  label: string
  Icone: LucideIcon
  actif: boolean
  /** Nombre de la pastille, et ce qu'il compte (« 2 mentions, 3 tâches à faire »). */
  attente?: number
  annonce?: string | null
}) {
  const icone = <Icone size={22} strokeWidth={actif ? 2.2 : 1.8} aria-hidden="true" />
  return (
    <Link
      href={href}
      aria-current={actif ? 'page' : undefined}
      aria-label={annonce ? `${label}, ${annonce}` : undefined}
      className={`${ONGLET} ${actif ? 'text-[#E6B64C]' : 'text-[rgba(247,245,241,0.72)]'}`}
    >
      {/* Repère de l'onglet actif, en plus de la couleur */}
      {actif && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-[var(--cs-gold)]" aria-hidden="true" />}
      <ZoneIcone>
        {attente === undefined ? icone : <span className="relative">{icone}<Pastille nombre={attente} className="absolute -right-3 -top-1.5" /></span>}
      </ZoneIcone>
      {label}
    </Link>
  )
}

/** Pastille or de l'action principale, comme le bouton de la barre latérale. */
function PastilleNouveau() {
  return (
    <span
      className="flex h-[30px] w-[46px] items-center justify-center rounded-full"
      style={{ backgroundColor: 'var(--cs-gold)', color: 'var(--cs-navy)' }}
      aria-hidden="true"
    >
      <PlusIcon size={20} strokeWidth={2.6} />
    </span>
  )
}

const CHOIX_NOUVEAU =
  'flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-[var(--cs-line)] px-4 text-left text-[15px] font-semibold text-[var(--cs-navy)] ' +
  'transition-colors active:bg-[var(--cs-ivory)] hover:bg-[var(--cs-ivory)]'

function ContenuChoix({ Icone, label }: { Icone: LucideIcon; label: string }) {
  return (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: 'var(--cs-gold-wash)', color: 'var(--cs-gold-deep)' }} aria-hidden="true">
        <Icone size={19} strokeWidth={2} />
      </span>
      {label}
      <ChevronRightIcon size={18} strokeWidth={2} className="ml-auto text-[var(--cs-mist)]" aria-hidden="true" />
    </>
  )
}

export default function BarreNavigationMobile({ suiviActif }: { suiviActif: boolean }) {
  const pathname = usePathname()
  const ouvrirTache = useNouvelleTache()
  const [feuilleNouveau, setFeuilleNouveau] = useState(false)
  const { choisir, onCloseAutoFocus } = useApresFermeture()
  const { mentions, aFaire, retards } = useAttente()
  const entrees = entreesNav(suiviActif).filter((e) => !e.horsBarreMobile)
  // « Nouveau » au milieu : après Projets (drapeau éteint, comme aujourd'hui), entre Opérations et Clients (allumé)
  const avant = entrees.slice(0, Math.ceil(entrees.length / 2))
  const apres = entrees.slice(avant.length)
  const nouveauActif = suiviActif
    ? NOUVEAU.some((e) => estActif(pathname, e.href))
    : estActif(pathname, NOUVEAU_PROJET)
  const couleurNouveau = nouveauActif ? 'text-[#E6B64C]' : 'text-[rgba(247,245,241,0.72)]'

  return (
    <nav
      aria-label="Navigation principale"
      className="cs-nav-mobile fixed inset-x-0 bottom-0 z-40 border-t border-white/10 lg:hidden"
      style={{
        backgroundColor: 'var(--cs-navy)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      <div className="mx-auto flex max-w-[560px] items-stretch">
        {avant.map((item) => (
          <Onglet
            key={item.href} {...item} actif={estActif(pathname, item.href)}
            {...(item.href === AUJOURDHUI ? { attente: mentions + aFaire + retards, annonce: texteAttente(mentions, aFaire, retards) } : {})}
          />
        ))}

        {/* Action principale de l'app, mise en avant en or comme dans la barre latérale */}
        {suiviActif ? (
          <DialogPrimitive.Root open={feuilleNouveau} onOpenChange={setFeuilleNouveau}>
            <DialogPrimitive.Trigger className={`${ONGLET} ${couleurNouveau}`}>
              <PastilleNouveau />
              Nouveau
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay className={FOND_FEUILLE} />
              <DialogPrimitive.Content
                className={FEUILLE} style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}
                onCloseAutoFocus={onCloseAutoFocus}
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--cs-line)]" aria-hidden="true" />
                <div className="flex items-center justify-between gap-3">
                  <DialogPrimitive.Title className="cs-h2">Nouveau</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="sr-only">Créer une tâche, un client, une opération ou une fiche</DialogPrimitive.Description>
                  <DialogPrimitive.Close className={FERMER} aria-label="Fermer">
                    <XIcon size={20} strokeWidth={2} aria-hidden="true" />
                  </DialogPrimitive.Close>
                </div>
                <ul className="mt-2 space-y-2">
                  {ouvrirTache && (
                    <li>
                      <button type="button" className={CHOIX_NOUVEAU} onClick={() => { choisir(() => ouvrirTache()); setFeuilleNouveau(false) }}>
                        <ContenuChoix {...NOUVELLE_TACHE} />
                      </button>
                    </li>
                  )}
                  {NOUVEAU.map(({ href, label, Icone }) => (
                    <li key={href}>
                      {/* Le lien ferme la feuille : la barre reste affichée après la navigation */}
                      <DialogPrimitive.Close asChild>
                        <Link href={href} aria-current={estActif(pathname, href) ? 'page' : undefined} className={CHOIX_NOUVEAU}>
                          <ContenuChoix Icone={Icone} label={label} />
                        </Link>
                      </DialogPrimitive.Close>
                    </li>
                  ))}
                </ul>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>
        ) : (
          <Link
            href={NOUVEAU_PROJET}
            aria-current={nouveauActif ? 'page' : undefined}
            className={`${ONGLET} ${couleurNouveau}`}
          >
            <PastilleNouveau />
            Nouveau
          </Link>
        )}

        {apres.map((item) => (
          <Onglet key={item.href} {...item} actif={estActif(pathname, item.href)} />
        ))}

        {!suiviActif && (
          <DialogPrimitive.Root>
            <DialogPrimitive.Trigger className={`${ONGLET} text-[rgba(247,245,241,0.72)]`}>
              <ZoneIcone><UserRoundIcon size={22} strokeWidth={1.8} aria-hidden="true" /></ZoneIcone>
              Compte
            </DialogPrimitive.Trigger>
            <PanneauCompte suiviActif={false} />
          </DialogPrimitive.Root>
        )}
      </div>
    </nav>
  )
}
