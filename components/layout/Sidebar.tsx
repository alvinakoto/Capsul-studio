'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { DropdownMenu } from 'radix-ui'
import { BellIcon, ChevronDownIcon, LogOutIcon, PlusIcon } from 'lucide-react'
import { NOTIFICATIONS, NOUVEAU, NOUVEAU_PROJET, accueil, entreesNav, estActif } from './navigation'
import { Pastille, useNotifications } from './notifications'
import { useUtilisateur } from './utilisateur'

// Barre latérale, à partir de 1 024 px. En dessous : BarreNavigationMobile.
// Largeur : --cs-sidebar, dans globals.css.

const CTA =
  'w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-[13px] transition-colors bg-[var(--cs-gold)] '
const CTA_PROJET = CTA + 'font-semibold text-white hover:bg-[#B8841F]'
// Marine sur or (contraste 5,9:1) : le blanc n'y faisait que 2,7:1
const CTA_NOUVEAU = CTA + 'font-bold text-[var(--cs-navy)] hover:bg-[#D4A24B]'

export default function Sidebar({ suiviActif }: { suiviActif: boolean }) {
  const pathname = usePathname()
  const { nom, role, deconnecter } = useUtilisateur()
  const { nonLues } = useNotifications()
  const surNotifications = estActif(pathname, NOTIFICATIONS)

  return (
    <aside
      className="fixed top-0 left-0 z-40 hidden h-screen w-[220px] flex-col lg:flex"
      style={{ backgroundColor: 'var(--cs-navy)' }}
    >
      {/* Logo */}
      <div className="px-5 pt-5 pb-4 border-b border-white/10">
        <Link href={accueil(suiviActif)} className="flex items-center gap-3">
          <img
            src="/logo-capsul.jpg"
            alt="Capsul"
            className="rounded-md shrink-0"
            style={{ width: 36, height: 36, objectFit: 'cover', objectPosition: 'center' }}
          />
          <div className="text-left">
            <div className="text-white font-bold text-[13px] tracking-wide leading-tight">CAPSUL</div>
            <div className="font-semibold text-[10px] tracking-widest leading-tight" style={{ color: 'var(--cs-gold)' }}>
              STUDIO
            </div>
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 pt-4 space-y-0.5" aria-label="Navigation principale">
        {/* Cloche des notifications (suivi allumé), avec le nombre de non lues */}
        {suiviActif && (
          <Link
            href={NOTIFICATIONS}
            aria-current={surNotifications ? 'page' : undefined}
            aria-label={nonLues ? `Notifications, ${nonLues} non lue${nonLues > 1 ? 's' : ''}` : 'Notifications'}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors border-l-2 ${
              surNotifications
                ? 'bg-[rgba(201,148,58,0.15)] text-[#E6B64C] border-[var(--cs-gold)]'
                : 'text-[rgba(247,245,241,0.7)] border-transparent hover:bg-white/[0.06] hover:text-[var(--cs-ivory)]'
            }`}
          >
            <BellIcon size={16} strokeWidth={1.8} className={surNotifications ? '' : 'opacity-60'} aria-hidden="true" />
            Notifications
            <Pastille nombre={nonLues} className="ml-auto" />
          </Link>
        )}
        {entreesNav(suiviActif).map(({ href, label, Icone }) => {
          const actif = estActif(pathname, href)
          return (
            <Link
              key={href}
              href={href}
              aria-current={actif ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors border-l-2 ${
                actif
                  ? 'bg-[rgba(201,148,58,0.15)] text-[#E6B64C] border-[var(--cs-gold)]'
                  : 'text-[rgba(247,245,241,0.7)] border-transparent hover:bg-white/[0.06] hover:text-[var(--cs-ivory)]'
              }`}
            >
              <Icone size={16} strokeWidth={1.8} className={actif ? '' : 'opacity-60'} aria-hidden="true" />
              {label}
            </Link>
          )
        })}

        {/* CTA : nouveau projet (drapeau éteint), ou choix nouveau client / nouvelle fiche (allumé) */}
        <div className="pt-3">
          {suiviActif ? (
            <MenuNouveau pathname={pathname} />
          ) : (
            <Link
              href={NOUVEAU_PROJET}
              aria-current={estActif(pathname, NOUVEAU_PROJET) ? 'page' : undefined}
              className={CTA_PROJET}
            >
              <PlusIcon size={14} strokeWidth={2.4} aria-hidden="true" />
              Nouveau projet
            </Link>
          )}
        </div>
      </nav>

      {/* User footer */}
      <div className="px-3 pb-4 border-t border-white/10 pt-3">
        {nom && (
          <div className="px-3 py-2 mb-1">
            <p className={`text-white font-medium truncate ${suiviActif ? 'text-[13px]' : 'text-[12px]'}`}>{nom}</p>
            {role && (
              <p
                className={`mt-0.5 truncate ${suiviActif ? 'text-[13px]' : 'text-[10px] capitalize'}`}
                style={{ color: suiviActif ? 'rgba(247,245,241,0.7)' : 'rgba(247,245,241,0.45)' }}
              >
                {role}
              </p>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={deconnecter}
          className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors hover:bg-white/[0.06] ${suiviActif
            ? 'text-[13px] text-[rgba(247,245,241,0.7)] hover:text-white'
            : 'text-[12px] text-[rgba(247,245,241,0.4)] hover:text-[rgba(247,245,241,0.8)]'}`}
        >
          <LogOutIcon size={13} strokeWidth={1.8} aria-hidden="true" />
          Déconnexion
        </button>
      </div>
    </aside>
  )
}

/** Bouton « Nouveau » : menu « Nouveau client » / « Nouvelle opération » / « Nouvelle fiche » (liens, aucune fenêtre ouverte depuis le menu). */
function MenuNouveau({ pathname }: { pathname: string }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={`${CTA_NOUVEAU} group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-gold)]`}
      >
        <PlusIcon size={14} strokeWidth={2.4} aria-hidden="true" />
        Nouveau
        <ChevronDownIcon
          size={14} strokeWidth={2.2} aria-hidden="true"
          className="ml-auto transition-transform group-data-[state=open]:rotate-180"
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="bottom"
          align="start"
          sideOffset={6}
          className="z-50 w-[196px] rounded-xl border border-[var(--cs-line)] bg-white p-1.5 shadow-[0_2px_6px_rgba(14,34,64,.06),0_18px_40px_-18px_rgba(14,34,64,.45)] data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none"
        >
          {NOUVEAU.map(({ href, label, Icone }) => (
            <DropdownMenu.Item key={href} asChild>
              <Link
                href={href}
                aria-current={estActif(pathname, href) ? 'page' : undefined}
                className="flex h-10 items-center gap-2.5 rounded-lg px-3 text-[13px] font-semibold text-[var(--cs-navy)] outline-none transition-colors data-highlighted:bg-[var(--cs-ivory)]"
              >
                <Icone size={16} strokeWidth={1.9} className="text-[var(--cs-gold-ink)]" aria-hidden="true" />
                {label}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
