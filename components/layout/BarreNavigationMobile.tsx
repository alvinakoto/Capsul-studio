'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { BellIcon, ChevronRightIcon, LogOutIcon, PlusIcon, UserRoundIcon, XIcon, type LucideIcon } from 'lucide-react'
import { NOTIFICATIONS, NOUVEAU, NOUVEAU_PROJET, entreesNav, estActif } from './navigation'
import { Pastille, useNotifications } from './notifications'
import { useUtilisateur } from './utilisateur'

// Barre d'onglets du bas, à la place de la barre latérale sous 1 024 px :
// à portée du pouce, icône + libellé, au-dessus de la barre d'accueil de l'iPhone.
// Hauteur (hors zone sûre) : --cs-nav-bas-h, dans globals.css.

const ONGLET =
  'relative flex min-h-[var(--cs-nav-bas-h)] flex-1 flex-col items-center justify-center gap-1 ' +
  'text-[length:var(--cs-t-onglet)] font-semibold tracking-[0.01em] transition-colors duration-150 ' +
  'focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--cs-gold)] ' +
  'active:bg-white/[0.06]'

// Feuilles en bas d'écran (Compte, Nouveau) : même habillage
const FOND_FEUILLE =
  'fixed inset-0 z-50 bg-[rgba(14,34,64,0.45)] duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0'
const FEUILLE =
  'fixed inset-x-0 bottom-0 z-50 mx-auto max-w-[560px] rounded-t-[18px] bg-white px-5 pt-3 shadow-[0_-12px_40px_-16px_rgba(14,34,64,.45)] duration-250 ease-out data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom data-closed:duration-200 motion-reduce:animate-none'
const FERMER =
  '-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)]'

/** Même hauteur pour toutes les icônes (dont la pastille « Nouveau ») : libellés alignés. */
function ZoneIcone({ children }: { children: React.ReactNode }) {
  return <span className="flex h-[30px] items-center justify-center">{children}</span>
}

function Onglet({ href, label, Icone, actif }: { href: string; label: string; Icone: LucideIcon; actif: boolean }) {
  return (
    <Link
      href={href}
      aria-current={actif ? 'page' : undefined}
      className={`${ONGLET} ${actif ? 'text-[#E6B64C]' : 'text-[rgba(247,245,241,0.72)]'}`}
    >
      {/* Repère de l'onglet actif, en plus de la couleur */}
      {actif && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-[var(--cs-gold)]" aria-hidden="true" />}
      <ZoneIcone><Icone size={22} strokeWidth={actif ? 2.2 : 1.8} aria-hidden="true" /></ZoneIcone>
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

export default function BarreNavigationMobile({ suiviActif }: { suiviActif: boolean }) {
  const pathname = usePathname()
  const { nom, role, deconnecter } = useUtilisateur()
  const { nonLues } = useNotifications()
  const toutes = entreesNav(suiviActif)
  const entrees = toutes.filter((e) => !e.horsBarreMobile)
  const dansCompte = toutes.filter((e) => e.horsBarreMobile)
  // « Nouveau » au milieu : après Projets (drapeau éteint, comme aujourd'hui), après Clients et Fiches (allumé)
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
          <Onglet key={item.href} {...item} actif={estActif(pathname, item.href)} />
        ))}

        {/* Action principale de l'app, mise en avant en or comme dans la barre latérale */}
        {suiviActif ? (
          <DialogPrimitive.Root>
            <DialogPrimitive.Trigger className={`${ONGLET} ${couleurNouveau}`}>
              <PastilleNouveau />
              Nouveau
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay className={FOND_FEUILLE} />
              <DialogPrimitive.Content className={FEUILLE} style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--cs-line)]" aria-hidden="true" />
                <div className="flex items-center justify-between gap-3">
                  <DialogPrimitive.Title className="cs-h2">Nouveau</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="sr-only">Créer un client, une opération ou une fiche</DialogPrimitive.Description>
                  <DialogPrimitive.Close className={FERMER} aria-label="Fermer">
                    <XIcon size={20} strokeWidth={2} aria-hidden="true" />
                  </DialogPrimitive.Close>
                </div>
                <ul className="mt-2 space-y-2">
                  {NOUVEAU.map(({ href, label, Icone }) => (
                    <li key={href}>
                      {/* Le lien ferme la feuille : la barre reste affichée après la navigation */}
                      <DialogPrimitive.Close asChild>
                        <Link
                          href={href}
                          aria-current={estActif(pathname, href) ? 'page' : undefined}
                          className="flex min-h-[56px] items-center gap-3 rounded-xl border border-[var(--cs-line)] px-4 text-[15px] font-semibold text-[var(--cs-navy)] transition-colors active:bg-[var(--cs-ivory)] hover:bg-[var(--cs-ivory)]"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: 'var(--cs-gold-wash)', color: 'var(--cs-gold-deep)' }} aria-hidden="true">
                            <Icone size={19} strokeWidth={2} />
                          </span>
                          {label}
                          <ChevronRightIcon size={18} strokeWidth={2} className="ml-auto text-[var(--cs-mist)]" aria-hidden="true" />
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

        <DialogPrimitive.Root>
          <DialogPrimitive.Trigger
            className={`${ONGLET} text-[rgba(247,245,241,0.72)]`}
            aria-label={suiviActif && nonLues ? `Compte, ${nonLues} notification${nonLues > 1 ? 's' : ''} non lue${nonLues > 1 ? 's' : ''}` : undefined}
          >
            <ZoneIcone>
              <span className="relative">
                <UserRoundIcon size={22} strokeWidth={1.8} aria-hidden="true" />
                {suiviActif && <Pastille nombre={nonLues} className="absolute -right-2.5 -top-1.5" />}
              </span>
            </ZoneIcone>
            Compte
          </DialogPrimitive.Trigger>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className={FOND_FEUILLE} />
            <DialogPrimitive.Content className={FEUILLE} style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--cs-line)]" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img src="/logo-capsul.jpg" alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />
                  <div>
                    <DialogPrimitive.Title className="text-[13px] font-bold leading-tight tracking-wide text-[var(--cs-navy)]">
                      CAPSUL STUDIO
                    </DialogPrimitive.Title>
                    <DialogPrimitive.Description className="cs-hint">Mon compte</DialogPrimitive.Description>
                  </div>
                </div>
                <DialogPrimitive.Close className={FERMER} aria-label="Fermer">
                  <XIcon size={20} strokeWidth={2} aria-hidden="true" />
                </DialogPrimitive.Close>
              </div>

              {nom && (
                <div className="mt-4 rounded-xl border border-[var(--cs-line)] bg-[var(--cs-ivory)] px-4 py-3">
                  <p className="cs-label">Connecté en tant que</p>
                  <p className="mt-1 truncate text-[15px] font-semibold text-[var(--cs-navy)]">{nom}</p>
                  {role && <p className={`cs-hint mt-0.5 ${suiviActif ? '' : 'capitalize'}`}>{role}</p>}
                </div>
              )}

              {dansCompte.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {/* Notifications en tête, avec le nombre de non lues (en attendant l'onglet Aujourd'hui, sprint 4) */}
                  {suiviActif && (
                    <li>
                      <DialogPrimitive.Close asChild>
                        <Link
                          href={NOTIFICATIONS}
                          aria-current={estActif(pathname, NOTIFICATIONS) ? 'page' : undefined}
                          className="flex min-h-[52px] items-center gap-3 rounded-xl border border-[var(--cs-line)] px-4 text-[15px] font-semibold text-[var(--cs-navy)] transition-colors active:bg-[var(--cs-ivory)] hover:bg-[var(--cs-ivory)]"
                        >
                          <BellIcon size={19} strokeWidth={2} aria-hidden="true" />
                          Notifications
                          {nonLues ? <span className="cs-hint font-semibold">{nonLues} non lue{nonLues > 1 ? 's' : ''}</span> : null}
                          <ChevronRightIcon size={18} strokeWidth={2} className="ml-auto text-[var(--cs-mist)]" aria-hidden="true" />
                        </Link>
                      </DialogPrimitive.Close>
                    </li>
                  )}
                  {dansCompte.map(({ href, label, Icone }) => (
                    <li key={href}>
                      <DialogPrimitive.Close asChild>
                        <Link
                          href={href}
                          aria-current={estActif(pathname, href) ? 'page' : undefined}
                          className="flex min-h-[52px] items-center gap-3 rounded-xl border border-[var(--cs-line)] px-4 text-[15px] font-semibold text-[var(--cs-navy)] transition-colors active:bg-[var(--cs-ivory)] hover:bg-[var(--cs-ivory)]"
                        >
                          <Icone size={19} strokeWidth={2} aria-hidden="true" />
                          {label}
                          <ChevronRightIcon size={18} strokeWidth={2} className="ml-auto text-[var(--cs-mist)]" aria-hidden="true" />
                        </Link>
                      </DialogPrimitive.Close>
                    </li>
                  ))}
                </ul>
              )}

              <button type="button" onClick={deconnecter} className="cs-btn cs-btn-lg mt-4 w-full">
                <LogOutIcon size={17} strokeWidth={2} aria-hidden="true" />
                Déconnexion
              </button>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </div>
    </nav>
  )
}
