'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { BellIcon, ChevronRightIcon, LogOutIcon, XIcon } from 'lucide-react'
import { NOTIFICATIONS, entreesNav, estActif } from './navigation'
import { useNotifications } from './notifications'
import { useSuiviActif } from './suivi'
import { useUtilisateur } from './utilisateur'
import { initiales } from '@/lib/supabase/operations'

// Panneau du compte, en bas d'écran sous 1 024 px : qui est connecté, les pages qui n'ont pas d'onglet (Notifications,
// Villes, Partenaires) et la déconnexion. Ouvert par l'onglet « Compte » (drapeau éteint, l'application d'aujourd'hui) ou
// par l'avatar en tête d'« Aujourd'hui » (suivi allumé ; spécification v2, section 9).

/** Habillage des feuilles de la barre du bas (Compte, Nouveau). */
export const FOND_FEUILLE =
  'fixed inset-0 z-50 bg-[rgba(14,34,64,0.45)] duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0'
export const FEUILLE =
  'fixed inset-x-0 bottom-0 z-50 mx-auto max-w-[560px] rounded-t-[18px] bg-white px-5 pt-3 shadow-[0_-12px_40px_-16px_rgba(14,34,64,.45)] duration-250 ease-out data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom data-closed:duration-200 motion-reduce:animate-none'
export const FERMER =
  '-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)]'

/** L'avatar qui ouvre le panneau, sur téléphone et tablette. */
export function BoutonCompte({ className = '' }: { className?: string }) {
  const { nom } = useUtilisateur()
  const suiviActif = useSuiviActif()
  return (
    <DialogPrimitive.Root>
      <DialogPrimitive.Trigger
        aria-label={nom ? `Mon compte, ${nom}` : 'Mon compte'}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[14px] font-bold transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)] ${className}`}
        style={{ backgroundColor: 'var(--cs-stone)', color: 'var(--cs-navy)' }}
      >
        <span aria-hidden="true">{nom ? initiales(nom) : ''}</span>
      </DialogPrimitive.Trigger>
      <PanneauCompte suiviActif={suiviActif} />
    </DialogPrimitive.Root>
  )
}

/** Contenu du panneau, dans un DialogPrimitive.Root. */
export function PanneauCompte({ suiviActif }: { suiviActif: boolean }) {
  const pathname = usePathname()
  const { nom, role, deconnecter } = useUtilisateur()
  const { nonLues } = useNotifications()
  const dansCompte = entreesNav(suiviActif).filter((e) => e.horsBarreMobile)
  return (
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
  )
}
