'use client'

import { HistoryIcon } from 'lucide-react'

// Bandeau affiché quand un formulaire reprend un brouillon (lib/hooks/brouillon.ts) : ce qui a été repris,
// les photos à remettre, et de quoi repartir de l'état de départ.

const FORMAT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })

export function BandeauBrouillon({ enregistreLe, photos = 0, modification = false, detail, onRepartir }: {
  enregistreLe: Date
  /** Photos ajoutées au moment du brouillon (les fichiers ne sont pas gardés). */
  photos?: number
  /** Modification d'une fiche existante (sinon, création). */
  modification?: boolean
  /** Ce qu'il faut savoir avant de la finir : « Fiche 14 rue … a été envoyée à ce client depuis. » */
  detail?: string
  onRepartir: () => void
}) {
  const quand = FORMAT.format(enregistreLe)
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] border px-4 py-3"
      style={{ backgroundColor: 'var(--cs-gold-wash)', borderColor: '#E9D9BC' }}
    >
      <HistoryIcon size={18} strokeWidth={2} aria-hidden="true" className="shrink-0" style={{ color: 'var(--cs-gold-ink)' }} />
      <p className="min-w-0 flex-1 text-[13px] leading-snug" style={{ color: 'var(--cs-ink)' }}>
        <b>{modification ? 'Modifications non enregistrées reprises.' : 'Saisie reprise.'}</b>{' '}
        {modification ? `Dernière saisie le ${quand}.` : `Vous l’aviez commencée le ${quand}.`}
        {photos > 0 && ` ${photos === 1 ? 'La photo ajoutée est' : `Les ${photos} photos ajoutées sont`} à remettre.`}
        {detail && <span className="mt-1 block font-semibold" style={{ color: 'var(--cs-gold-deep)' }}>{detail}</span>}
      </p>
      <button type="button" onClick={onRepartir} className="cs-btn h-9 shrink-0 px-3 text-[12.5px]">
        {modification ? 'Abandonner ces modifications' : 'Repartir de zéro'}
      </button>
    </div>
  )
}
