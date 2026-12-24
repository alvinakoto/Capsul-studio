'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { DropdownMenu } from 'radix-ui'
import { ChevronDownIcon, LogOutIcon, PlusIcon } from 'lucide-react'
import { AUJOURDHUI, NOUVEAU, NOUVEAU_PROJET, NOUVELLE_TACHE, accueil, entreesNav, estActif } from './navigation'
import { useAttente } from './attente'
import { Pastille } from './notifications'
import { BoutonRechercher } from './recherche'
import { useRecents } from './recents'
import { useUtilisateur } from './utilisateur'
import { useNouvelleTache } from '@/components/taches/NouvelleTache'
import { texteAttente } from '@/lib/data/aujourdhui'
import { lienTrouvable } from '@/lib/data/rechercheGlobale'
import { useApresFermeture } from '@/lib/hooks/apresFermeture'

// Barre latérale, à partir de 1 024 px. En dessous : BarreNavigationMobile.
// Largeur : --cs-sidebar, dans globals.css.
// Suivi allumé : « Rechercher » en tête, « Aujourd'hui » avec sa pastille (mentions, tâches et retards), et les derniers
// dossiers ouverts sous « Nouveau » quand la hauteur de l'écran le permet. Éteint, l'application d'aujourd'hui.

const CTA =
  'w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-[13px] transition-colors bg-[var(--cs-gold)] '
const CTA_PROJET = CTA + 'font-semibold text-white hover:bg-[#B8841F]'
// Marine sur or (contraste 5,9:1) : le blanc n'y faisait que 2,7:1
const CTA_NOUVEAU = CTA + 'font-bold text-[var(--cs-navy)] hover:bg-[#D4A24B]'

export default function Sidebar({ suiviActif }: { suiviActif: boolean }) {
  const pathname = usePathname()
  const { nom, role, deconnecter } = useUtilisateur()
  const { mentions, aFaire, retards } = useAttente()
  const attente = texteAttente(mentions, aFaire, retards)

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

      {suiviActif && <div className="px-3 pt-3"><BoutonRechercher /></div>}

      {/* Navigation */}
      <nav className={`flex-1 px-3 pt-4 space-y-0.5 ${suiviActif ? 'min-h-0 overflow-y-auto' : ''}`} aria-label="Navigation principale">
        {entreesNav(suiviActif).map(({ href, label, Icone }) => {
          const actif = estActif(pathname, href)
          return (
            <Link
              key={href}
              href={href}
              aria-current={actif ? 'page' : undefined}
              aria-label={href === AUJOURDHUI && attente ? `${label}, ${attente}` : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors border-l-2 ${
                actif
                  ? 'bg-[rgba(201,148,58,0.15)] text-[#E6B64C] border-[var(--cs-gold)]'
                  : 'text-[rgba(247,245,241,0.7)] border-transparent hover:bg-white/[0.06] hover:text-[var(--cs-ivory)]'
              }`}
            >
              <Icone size={16} strokeWidth={1.8} className={actif ? '' : 'opacity-60'} aria-hidden="true" />
              {label}
              {href === AUJOURDHUI && <Pastille nombre={mentions + aFaire + retards} className="ml-auto" />}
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
        {suiviActif && <DerniersDossiers pathname={pathname} />}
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

/**
 * Derniers dossiers ouverts (components/layout/recents.ts), sans celui qui est à l'écran : 3 à partir de 740 px de haut,
 * 5 à partir de 810 px, rien en dessous (la barre ne défile pas pour eux).
 */
function DerniersDossiers({ pathname }: { pathname: string }) {
  const dossiers = useRecents().map((r) => ({ ...r, href: lienTrouvable(r.type, r.id) })).filter((r) => r.href !== pathname).slice(0, 5)
  if (dossiers.length === 0) return null
  return (
    <div className="hidden pt-5 [@media(min-height:46.25rem)]:block">
      <h2 id="titre-recents" className="px-3 pb-1 text-[13px] font-semibold text-[rgba(247,245,241,0.6)]">Récents</h2>
      <ul aria-labelledby="titre-recents">
        {dossiers.map((r, i) => (
          <li key={r.href} className={i < 3 ? '' : 'hidden [@media(min-height:50.625rem)]:block'}>
            <Link
              href={r.href} title={r.detail ? `${r.titre}, ${r.detail}` : r.titre}
              className="block truncate rounded-lg px-3 py-[7px] text-[13px] font-medium text-[rgba(247,245,241,0.8)] transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              {r.titre}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

const ELEMENT_NOUVEAU =
  'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-[13px] font-semibold text-[var(--cs-navy)] outline-none transition-colors ' +
  'data-highlighted:bg-[var(--cs-ivory)]'

/**
 * Bouton « Nouveau » : une tâche (feuille ouverte sur place), un client, une opération, une fiche (leur page).
 * `modal={false}` : un menu modal laisserait la page bloquée derrière la feuille.
 */
function MenuNouveau({ pathname }: { pathname: string }) {
  const ouvrirTache = useNouvelleTache()
  const { choisir, onCloseAutoFocus } = useApresFermeture()
  return (
    <DropdownMenu.Root modal={false}>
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
          onCloseAutoFocus={onCloseAutoFocus}
          className="z-50 w-[196px] rounded-xl border border-[var(--cs-line)] bg-white p-1.5 shadow-[0_2px_6px_rgba(14,34,64,.06),0_18px_40px_-18px_rgba(14,34,64,.45)] data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none"
        >
          {ouvrirTache && (
            <DropdownMenu.Item className={ELEMENT_NOUVEAU} onSelect={() => choisir(() => ouvrirTache())}>
              <NOUVELLE_TACHE.Icone size={16} strokeWidth={1.9} className="text-[var(--cs-gold-ink)]" aria-hidden="true" />
              {NOUVELLE_TACHE.label}
            </DropdownMenu.Item>
          )}
          {NOUVEAU.map(({ href, label, Icone }) => (
            <DropdownMenu.Item key={href} asChild>
              <Link href={href} aria-current={estActif(pathname, href) ? 'page' : undefined} className={ELEMENT_NOUVEAU}>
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
