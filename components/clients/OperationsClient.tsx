'use client'

import Link from 'next/link'
import { ChevronRightIcon, PlusIcon } from 'lucide-react'
import { PastilleEtape, PastilleStatutOperation } from '@/components/operations/PastilleEtape'
import { AJOUTER_DATE, datesACompleter, texteEcheanceCourt } from '@/lib/data/listeOperations'
import { libelleTypeBien } from '@/lib/data/typesBien'
import { prochaineEcheance, type LigneTableau } from '@/lib/supabase/operations'
import { dateLongue } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'

// Opérations d'un client, en tête de sa fiche (lot 2 de la reprise de l'interface) : une ligne par opération, avec
// son étape, ce qui presse et le nombre de tâches qui restent. Toute la ligne ouvre l'opération.

export default function OperationsClient({ operations, clientId, peutCreer, className = '' }: {
  /** Déjà triées (trierOperationsClient). */
  operations: LigneTableau[]
  clientId: string
  peutCreer: boolean
  className?: string
}) {
  return (
    <section className={`cs-card px-4 py-3.5 fiche:px-5 fiche:py-[18px] ${className}`} aria-label="Opérations du client">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="cs-h2">Opérations</h2>
        {peutCreer && (
          <Link href={`/operations/nouvelle?client=${clientId}`} className="cs-btn !h-[34px]" aria-label="Nouvelle opération">
            <PlusIcon size={15} strokeWidth={2.2} aria-hidden="true" />
            Nouvelle<span className="-ml-1 max-sm:hidden">opération</span>
          </Link>
        )}
      </div>
      {operations.length === 0 ? (
        <p className="cs-hint mt-2">Aucune opération pour l’instant.</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {operations.map((o) => <li key={o.id}><LigneOperation o={o} /></li>)}
        </ul>
      )}
    </section>
  )
}

function LigneOperation({ o }: { o: LigneTableau }) {
  const echeance = prochaineEcheance(o)
  const manquante = echeance ? null : datesACompleter(o)[0] ?? null
  const sousTitre = [o.villeNom, libelleTypeBien(o.typeBien), o.prixAchat ? euros(o.prixAchat) : null, o.projetSupp ? 'projet supp.' : null].filter(Boolean).join(' · ')
  return (
    <Link
      href={`/operations/${o.id}`}
      className="flex items-center gap-3 rounded-[11px] border border-[var(--cs-line)] px-3.5 py-2.5 transition-colors hover:border-[#C8C1B3] hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--cs-navy)]"
    >
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3.5 gap-y-1.5">
        <span className="min-w-0 flex-[1_1_200px]">
          <span className="block text-[15px] font-bold leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{o.adresse}</span>
          {sousTitre && <span className="cs-sub block leading-snug [overflow-wrap:anywhere]">{sousTitre}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] font-semibold">
          <PastilleEtape etape={o.etape} />
          <PastilleStatutOperation statut={o.statut} etape={o.etape} />
          {echeance && <span style={{ color: echeance.alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>{texteEcheanceCourt(echeance)}</span>}
          {manquante && <span style={{ color: 'var(--cs-gold-ink)' }}>{AJOUTER_DATE[manquante]} à compléter</span>}
          {!echeance && o.dateCloture && <span className="font-medium" style={{ color: 'var(--cs-mist)' }}>{dateLongue(o.dateCloture)}</span>}
          {o.tachesOuvertes > 0 && <span className="font-medium" style={{ color: 'var(--cs-mist)' }}>{o.tachesOuvertes} à faire</span>}
        </span>
      </span>
      <ChevronRightIcon size={18} strokeWidth={2.1} className="shrink-0" style={{ color: 'var(--cs-navy)' }} aria-hidden="true" />
    </Link>
  )
}
