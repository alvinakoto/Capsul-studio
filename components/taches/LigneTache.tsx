'use client'

import type { ReactNode } from 'react'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import { Initiales } from '@/components/ui/initiales'
import { dateTache, type Tache } from '@/lib/data/taches'
import type { Compte } from '@/lib/supabase/charge'
import { Nom } from '@/components/ui/nom'

// Une tâche dans une liste (v2, sprint 4) : sa case, son titre, pour qui quand ce n'est pas moi, et quand. La case la coche ;
// tout le reste de la ligne ouvre son panneau. Partagé par la fiche d'une opération, celle d'un client, « Aujourd'hui » et la
// préparation d'un dossier. Importer, ne jamais recopier.

export const CARTE_TACHES = 'cs-card overflow-hidden'
/** Marge latérale des lignes : 16 px, ou celle de la carte (--cs-tache-x), alignée sur ses voisines. */
export const MARGE_TACHE = 'px-[var(--cs-tache-x,16px)]'

/** Case à cocher : 22 px, 24 px au doigt, avec une zone d'appui de 44 px. */
export function CaseTache({ cochee, libelle, desactivee = false, onChange }: { cochee: boolean; libelle: string; desactivee?: boolean; onChange: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={cochee} aria-label={libelle} disabled={desactivee} onClick={onChange} className="cs-case cs-cible">
      <CheckIcon size={14} strokeWidth={3.4} className={cochee ? '' : 'opacity-0'} aria-hidden="true" />
    </button>
  )
}

const TONS = { retard: 'var(--cs-neg)', normal: 'var(--cs-ink)', attente: 'var(--cs-mist)' } as const

export interface PropsLigneTache {
  tache: Tache
  /** Date du jour (« 2026-12-23 »). */
  jour: string
  moi: string | null
  comptes: Compte[]
  modifiable: boolean
  /** Vient d'être cochée : barrée, avec « Annuler ». */
  coche?: boolean
  sortante?: boolean
  /** « 51 rue de Venise · Maxime Jolivet », sous le titre, quand la liste mêle plusieurs dossiers. */
  dossier?: string
  /** Sous le groupe « Aujourd'hui », la date n'apprend rien. */
  sansDate?: boolean
  /** Dans la liste d'une personne, ses initiales n'apprennent rien. */
  sansPersonne?: boolean
  /** Opération en standby : rien n'est en retard. */
  suspendue?: boolean
  /** Sur une tâche cochée : « + Choisir le courtier ». */
  complement?: ReactNode
  /** Sur une tâche à faire, sous son titre : « + Ajouter un devis ». */
  action?: ReactNode
  onCocher: () => void
  onAnnuler: () => void
  onOuvrir: () => void
}

export function LigneTache({
  tache: t, jour, moi, comptes, modifiable, coche = false, sortante = false, dossier, sansDate = false, sansPersonne = false, suspendue = false, complement, action, onCocher, onAnnuler, onOuvrir,
}: PropsLigneTache) {
  const date = sansDate ? null : dateTache(t, jour, suspendue)
  const assigne = comptes.find((c) => c.id === t.assigneId && c.actif) ?? null
  const styleDate = date ? { color: TONS[date.ton], fontWeight: date.ton === 'retard' ? 700 : date.ton === 'attente' ? 500 : 600 } : undefined
  return (
    <li className="cs-tache" data-sortie={sortante || undefined}>
      <div className={`flex items-start gap-3 ${MARGE_TACHE}`}>
        <span className="pt-[11px] pointer-coarse:pt-3">
          <CaseTache cochee={coche} libelle={t.titre} desactivee={!modifiable} onChange={coche ? onAnnuler : onCocher} />
        </span>
        {coche ? (
          <div className="flex min-w-0 flex-1 items-center gap-3 py-2">
            <div className="min-w-0 flex-1 py-[3px] text-[14.5px] font-medium leading-snug [overflow-wrap:anywhere] pointer-coarse:text-[15px]" style={{ color: 'var(--cs-mist)' }}>
              <span className="line-through">{t.titre}</span>
              {complement}
            </div>
            <button type="button" className="cs-btn !h-8 shrink-0" onClick={onAnnuler} aria-label={`Annuler : ${t.titre}`}>Annuler</button>
          </div>
        ) : (
          <div className="min-w-0 flex-1">
          <button
            type="button" aria-haspopup="dialog" onClick={onOuvrir}
            className="group flex w-full items-start gap-3 rounded-md py-[11px] text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)] pointer-coarse:py-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere] group-hover:underline underline-offset-2 pointer-coarse:text-[15px]" style={{ color: 'var(--cs-navy)' }}>{t.titre}</span>
              {dossier && <span className="mt-px block text-[13px] font-medium leading-snug [overflow-wrap:anywhere] pointer-coarse:text-[13.5px]" style={{ color: 'var(--cs-mist)' }}><Nom>{dossier}</Nom></span>}
              {/* Sur la fiche d'une opération, la date passe sous le titre quand la place manque */}
              {date && !dossier && <span className="mt-px block text-[13px] leading-snug @min-[33rem]:hidden pointer-coarse:text-[13.5px]" style={styleDate}>{date.texte}</span>}
            </span>
            {t.assigneId !== moi && !sansPersonne && (
              <span className="-my-1 shrink-0">
                <Initiales nom={assigne?.nom ?? null} titre={assigne?.nom ?? 'À attribuer'} />
                <span className="sr-only">{assigne ? `pour ${assigne.nom}` : 'à attribuer'}</span>
              </span>
            )}
            {date && <span className={`shrink-0 whitespace-nowrap pt-px text-[13.5px] leading-snug tabular-nums ${dossier ? '' : 'hidden @min-[33rem]:block'}`} style={styleDate}>{date.texte}</span>}
          </button>
          {action && <div className="relative -mt-2 pb-2 empty:hidden pointer-coarse:-mt-3 pointer-coarse:pb-0.5">{action}</div>}
          </div>
        )}
      </div>
    </li>
  )
}

/** « En retard », « Aujourd'hui »… au-dessus des lignes d'un groupe. */
export function TitreGroupe({ id, alerte = false, action, children }: { id?: string; alerte?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 pb-0.5 pt-[11px] ${MARGE_TACHE}`}>
      <h3 id={id} className="text-[13px] font-semibold" style={{ color: alerte ? 'var(--cs-neg)' : 'var(--cs-mist)' }}>{children}</h3>
      {action}
    </div>
  )
}

/** « Afficher les 6 autres », puis « Masquer » : libellé d'un Deplier au bas d'une liste coupée. */
export const libelleSuite = (ouvert: boolean, autres: number): string =>
  ouvert ? 'Masquer' : autres === 1 ? 'Afficher la dernière' : `Afficher les ${autres} autres`

/**
 * Ligne du bas d'une carte, qui déplie la suite : « Plus tard, 14 tâches », « 2 faites », « Afficher les 6 autres ». Son
 * état se garde par useEtatGarde (docs/v2/etats-des-ecrans.md). Repliée, la ligne reste à l'écran.
 */
export function Deplier({ ouvert, onClick, discret = false, controle, children }: { ouvert: boolean; onClick: () => void; discret?: boolean; controle?: string; children: ReactNode }) {
  return (
    <button
      type="button" aria-expanded={ouvert} aria-controls={controle}
      onClick={(e) => {
        const bouton = e.currentTarget
        onClick()
        if (ouvert) requestAnimationFrame(() => bouton.scrollIntoView({ block: 'nearest' }))
      }}
      className="flex min-h-11 scroll-mt-4 scroll-mb-[calc(var(--cs-nav-bas)+16px)] w-full items-center justify-center gap-1.5 px-4 text-[13.5px] font-semibold transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)]"
      style={{ color: discret ? 'var(--cs-mist)' : 'var(--cs-navy)' }}
    >
      {children}
      <ChevronDownIcon size={16} strokeWidth={2.2} className={`transition-transform motion-reduce:transition-none ${ouvert ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
  )
}
