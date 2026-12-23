'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import { lireMontant, montantSaisi } from '@/lib/utils/format'

// Champs des écrans du suivi (clients) : étiquette, aide et erreur reliées au
// champ, puces, liste déroulante native (sélecteur du téléphone sur iPhone et
// Android), montant. Cibles de 44 px et champs à 16 px sur écran tactile
// (classes cs-input, cs-btn, variante pointer-coarse).

export const styleErreur = (erreur?: string | null): CSSProperties | undefined =>
  erreur ? { borderColor: 'var(--cs-neg)', boxShadow: '0 0 0 3px rgba(178,58,46,.10)' } : undefined

/** id de l'aide ou de l'erreur affichée sous le champ, pour aria-describedby. */
export const decritPar = (id: string, erreur?: string | null, aide?: string | null) =>
  erreur ? `${id}-erreur` : aide ? `${id}-aide` : undefined

function SousChamp({ id, erreur, aide }: { id: string; erreur?: string | null; aide?: ReactNode }) {
  if (erreur) return <p id={`${id}-erreur`} className="text-[13px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreur}</p>
  if (aide) return <p id={`${id}-aide`} className="cs-hint">{aide}</p>
  return null
}

export function Champ({ id, label, aide, erreur, requis, className = '', children }: {
  id: string
  label: string
  aide?: string | null
  erreur?: string | null
  requis?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`grid min-w-0 content-start gap-1.5 ${className}`}>
      <label htmlFor={id} className="cs-field-label">
        {label}
        {requis && <span aria-hidden="true" style={{ color: 'var(--cs-gold-ink)' }}> *</span>}
      </label>
      {children}
      <SousChamp id={id} erreur={erreur} aide={aide} />
    </div>
  )
}

/** Groupe de puces (choix unique ou multiple), annoncé comme un groupe nommé. */
export function GroupePuces({ id, legende, aide, erreur, requis, children }: {
  id: string
  legende: string
  aide?: ReactNode
  erreur?: string | null
  requis?: boolean
  children: ReactNode
}) {
  return (
    // Pas de display: grid sur un fieldset (mal rendu par d'anciens Safari) : espacements sur les enfants.
    // Pas de `m-0` non plus : il annulerait l'espacement du parent (space-y-*), et le champ suivant se collerait
    <fieldset className="min-w-0 border-0 p-0" aria-describedby={erreur ? `${id}-erreur` : aide ? `${id}-aide` : undefined}>
      <legend className="cs-field-label p-0">
        {legende}
        {requis && <span aria-hidden="true" style={{ color: 'var(--cs-gold-ink)' }}> *</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2" id={id}>{children}</div>
      {(erreur || aide) && <div className="mt-2"><SousChamp id={id} erreur={erreur} aide={aide} /></div>}
    </fieldset>
  )
}

export function Puce({ actif, onClick, disabled, alerte = false, children }: {
  actif: boolean
  onClick: () => void
  disabled?: boolean
  /** En rouge : quelque chose attend (« En retard 6 »). */
  alerte?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)] ${
        actif
          ? alerte ? 'border-[var(--cs-neg)] bg-[var(--cs-neg)] text-white' : 'border-[var(--cs-navy)] bg-[var(--cs-navy)] text-white'
          : alerte
            ? 'border-[#EBC3BC] bg-[var(--cs-neg-wash)] text-[var(--cs-neg)] hover:border-[var(--cs-neg)]'
            : 'border-[var(--cs-line)] bg-white text-[var(--cs-ink)] hover:border-[var(--cs-mist)]'
      }`}
    >
      {actif && <CheckIcon size={14} strokeWidth={2.6} aria-hidden="true" />}
      {children}
    </button>
  )
}

/** Liste déroulante native, à la charte. */
export function Selecteur({ id, valeur, onChange, erreur, aide, disabled, children }: {
  id: string
  valeur: string
  onChange: (v: string) => void
  erreur?: string | null
  aide?: string | null
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <div className="relative min-w-0">
      <select
        id={id}
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={decritPar(id, erreur, aide)}
        className="cs-input cursor-pointer appearance-none truncate pr-9 disabled:cursor-not-allowed disabled:opacity-60"
        style={styleErreur(erreur)}
      >
        {children}
      </select>
      <ChevronDownIcon size={16} strokeWidth={2} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--cs-mist)]" aria-hidden="true" />
    </div>
  )
}

/** Montant en euros (vide permis), avec ses milliers : « 276 000 ». Le texte tapé reste tel quel jusqu'à la sortie du champ. */
export function SaisieMontant({ id, valeur, onChange, erreur, aide, placeholder }: {
  id: string
  valeur: number | ''
  onChange: (v: number | '') => void
  erreur?: string | null
  aide?: string | null
  placeholder?: string
}) {
  const [tape, setTape] = useState<string | null>(null)
  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={tape ?? montantSaisi(valeur)}
        placeholder={placeholder}
        onChange={(e) => {
          const montant = lireMontant(e.target.value)
          if (montant === null) return
          setTape(e.target.value)
          onChange(montant)
        }}
        onBlur={() => setTape(null)}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={decritPar(id, erreur, aide)}
        className="cs-input pr-9"
        style={styleErreur(erreur)}
      />
      <span className="cs-input-unit">€</span>
    </div>
  )
}

const TONS_ALERTE = {
  erreur: { fond: 'var(--cs-neg-wash)', bord: '#EBC3BC', texte: 'var(--cs-neg)' },
  succes: { fond: 'var(--cs-pos-wash)', bord: '#C7E1D3', texte: 'var(--cs-pos)' },
  attention: { fond: 'var(--cs-gold-wash)', bord: '#E9D9BC', texte: 'var(--cs-gold-deep)' },
} as const

/** Bandeau de message (mêmes couleurs que l'écran Villes). Une erreur est annoncée tout de suite. */
export function Alerte({ ton, children, className = '' }: {
  ton: keyof typeof TONS_ALERTE
  children: ReactNode
  className?: string
}) {
  const t = TONS_ALERTE[ton]
  return (
    <div
      role={ton === 'erreur' ? 'alert' : 'status'}
      className={`rounded-xl border px-4 py-3 text-[13px] font-semibold leading-snug ${className}`}
      style={{ backgroundColor: t.fond, borderColor: t.bord, color: t.texte }}
    >
      {children}
    </div>
  )
}

/** Carte de section : titre, description, et à droite l'état de l'enregistrement. */
export function Section({ titre, description, statut, children, id }: {
  titre: string
  description?: string
  statut?: ReactNode
  children: ReactNode
  id?: string
}) {
  return (
    <section className="cs-card p-[18px] md:p-[22px]" aria-labelledby={id ? `${id}-titre` : undefined}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id={id ? `${id}-titre` : undefined} className="cs-h3">{titre}</h2>
          {description && <p className="cs-hint mt-0.5">{description}</p>}
        </div>
        {statut && <div className="flex min-h-[20px] items-center">{statut}</div>}
      </div>
      {children}
    </section>
  )
}
