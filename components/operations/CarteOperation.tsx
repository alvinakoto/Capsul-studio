import Link from 'next/link'
import { ClockIcon } from 'lucide-react'
import { PastilleEtape, PastilleStatutOperation } from './PastilleEtape'
import { Initiales } from '@/components/ui/initiales'
import { AJOUTER_DATE, datesACompleter } from '@/lib/data/listeOperations'
import type { Compte } from '@/lib/supabase/charge'
import { prochaineEcheance, texteEcheance, type LigneTableau } from '@/lib/supabase/operations'
import { libelleTypeBien } from '@/lib/data/typesBien'

// Carte d'une opération sur la fiche de son client : un lien vers l'opération, avec son étape et ce qui presse. Dans
// la page des opérations, les cartes se modifient sur place (CarteOperationModifiable, EditionOperation.tsx).

export default function CarteOperation({ operation: o, comptes }: { operation: LigneTableau; comptes: Compte[] }) {
  const referent = comptes.find((c) => c.id === o.chargeId) ?? null
  const echeance = prochaineEcheance(o)
  const manquantes = datesACompleter(o)
  const sousTitre = [o.villeNom, libelleTypeBien(o.typeBien)].filter(Boolean).join(' · ')

  return (
    <Link
      href={`/operations/${o.id}`}
      className="cs-card flex h-full gap-3 p-3.5 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-[#C8C1B3] hover:shadow-[0_2px_4px_rgba(14,34,64,.05),0_14px_32px_-16px_rgba(14,34,64,.28)]"
    >
      <div className="min-w-0 flex-1">
        <h3 className="cs-h3 leading-snug [overflow-wrap:anywhere]">{o.adresse}</h3>
        {sousTitre && <p className="cs-sub mt-0.5 [overflow-wrap:anywhere]">{sousTitre}</p>}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <PastilleEtape etape={o.etape} />
          <PastilleStatutOperation statut={o.statut} etape={o.etape} />
          {o.projetSupp && (
            <span className="cs-pill" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)', border: '1px solid var(--cs-line)' }}>Projet supp.</span>
          )}
        </div>
        {(echeance || manquantes.length > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-semibold leading-snug">
            {echeance && (
              <span className="inline-flex items-start gap-1" style={{ color: echeance.alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
                <ClockIcon size={14} strokeWidth={2.2} className="mt-[2.5px] shrink-0" aria-hidden="true" />
                {texteEcheance(echeance)}
              </span>
            )}
            {manquantes.map((cle) => <span key={cle} style={{ color: 'var(--cs-gold-ink)' }}>{AJOUTER_DATE[cle]} à compléter</span>)}
          </div>
        )}
      </div>
      {referent && (
        <>
          <Initiales nom={referent.nom} titre={`Référent : ${referent.nom}`} />
          <span className="sr-only">Référent : {referent.nom}</span>
        </>
      )}
    </Link>
  )
}
