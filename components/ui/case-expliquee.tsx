'use client'

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { CaseTache } from '@/components/taches/LigneTache'

/** Case à cocher et ce qu'elle fait, dans un encadré clair : tout l'encadré se touche. */
export function CaseExpliquee({ cochee, titre, libelle = titre, icone: Icone, desactivee = false, className = '', onChange, children }: {
  cochee: boolean
  titre: string
  /** Annoncé, s'il doit en dire plus que le titre. */
  libelle?: string
  icone?: LucideIcon
  desactivee?: boolean
  className?: string
  onChange: () => void
  children?: ReactNode
}) {
  return (
    <div className={`flex items-start gap-3 rounded-xl px-4 py-3 ${className}`} style={{ backgroundColor: 'var(--cs-ivory)' }}>
      <CaseTache cochee={cochee} libelle={libelle} desactivee={desactivee} onChange={onChange} />
      <div className={`min-w-0 flex-1 text-[14px] leading-snug [overflow-wrap:anywhere] ${desactivee ? '' : 'cursor-pointer'}`} onClick={desactivee ? undefined : onChange}>
        <p className="flex items-center gap-1.5 pt-px font-semibold" style={{ color: 'var(--cs-navy)' }}>
          {Icone && <Icone size={14} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />}
          {titre}
        </p>
        {children && <p className="mt-0.5" style={{ color: 'var(--cs-mist)' }}>{children}</p>}
      </div>
    </div>
  )
}
