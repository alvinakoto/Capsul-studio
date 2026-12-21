'use client'

import type { ReactNode } from 'react'
import { ArrowRightIcon, CirclePauseIcon, CircleXIcon, PlayIcon, RotateCcwIcon } from 'lucide-react'
import { LIBELLES_ETAPE, etapeSuivante, type Etape, type StatutOperation } from '@/lib/data/suivi'

// Actions d'étape et de statut d'une opération (spécification v2, section 3) : « Passer à : … »,
// « Autre étape », Standby, Reprendre, Abandonner, Rouvrir, « Revenir à une étape ». Partagé par
// l'en-tête de la fiche et la modification rapide des listes : mêmes actions, mêmes conditions.
// Le changement d'étape et l'abandon ouvrent leur feuille (FeuillesOperation.tsx).

export function BoutonsAvancement({ etape, statut, onEtape, onStandby, onReprendre, onAbandonner, apresPasser, fin }: {
  etape: Etape
  statut: StatutOperation
  /** Feuille d'étape, sur une étape (« Passer à : … ») ou au choix (null). */
  onEtape: (cible: Etape | null) => void
  onStandby: () => void
  /** Reprendre un standby, rouvrir un abandon. */
  onReprendre: () => void
  onAbandonner: () => void
  /** Juste après « Passer à : … » (la fiche y met « Financement obtenu »). */
  apresPasser?: ReactNode
  /** En dernier (la fiche y met « Rattacher à un autre client »). */
  fin?: ReactNode
}) {
  const ouverte = statut === 'en_cours' || statut === 'standby'
  const suivante = etapeSuivante(etape)
  return (
    <>
      {ouverte && suivante && (
        <button type="button" className="cs-btn cs-btn-primary" onClick={() => onEtape(suivante)}>
          Passer à : {LIBELLES_ETAPE[suivante]}
          <ArrowRightIcon size={15} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}
      {apresPasser}
      {ouverte && <button type="button" className="cs-btn" onClick={() => onEtape(null)}>Autre étape</button>}
      {statut === 'en_cours' && (
        <button type="button" className="cs-btn" onClick={onStandby}>
          <CirclePauseIcon size={15} strokeWidth={2} aria-hidden="true" />
          Standby
        </button>
      )}
      {statut === 'standby' && (
        <button type="button" className="cs-btn" onClick={onReprendre}>
          <PlayIcon size={15} strokeWidth={2} aria-hidden="true" />
          Reprendre
        </button>
      )}
      {ouverte && (
        <button type="button" className="cs-btn" onClick={onAbandonner}>
          <CircleXIcon size={15} strokeWidth={2} aria-hidden="true" />
          Abandonner
        </button>
      )}
      {statut === 'abandonnee' && (
        <button type="button" className="cs-btn" onClick={onReprendre}>
          <RotateCcwIcon size={15} strokeWidth={2} aria-hidden="true" />
          Rouvrir
        </button>
      )}
      {statut === 'terminee' && (
        <button type="button" className="cs-btn" onClick={() => onEtape(null)}>
          <RotateCcwIcon size={15} strokeWidth={2} aria-hidden="true" />
          Revenir à une étape
        </button>
      )}
      {fin}
    </>
  )
}
