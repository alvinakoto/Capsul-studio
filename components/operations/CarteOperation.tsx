import Link from 'next/link'
import { ClockIcon, ListChecksIcon } from 'lucide-react'
import { CarteOperationModifiable, useListeOperations } from './EditionOperation'
import { PastilleEtape, PastilleStatutOperation } from './PastilleEtape'
import type { Compte } from '@/lib/supabase/charge'
import {
  initiales, prochaineEcheance, texteDerniereActivite, texteEcheance, type LigneTableau,
} from '@/lib/supabase/operations'
import { libelleTypeBien } from '@/lib/data/typesBien'

// Carte d'une opération (spécification v2, section 9, écran 2) : adresse, ville,
// client, initiales du référent, prochaine échéance, tâches ouvertes et en
// retard, dernière activité, badges Standby et Projet supp. Les données viennent
// toutes de la vue operations_tableau, en une requête. Dans la page des opérations
// (ContexteListeOperations), ses infos se modifient sur place.

export default function CarteOperation({ operation: o, comptes, avecEtape = false, avecClient = true }: {
  operation: LigneTableau
  comptes: Compte[]
  /** Pastille d'étape (inutile dans une colonne d'étape). */
  avecEtape?: boolean
  /** Nom du client (inutile sur la fiche du client). */
  avecClient?: boolean
}) {
  // Dans la page des opérations, les infos se modifient sur place (EditionOperation.tsx) ; ailleurs, la carte est un lien
  const liste = useListeOperations()
  if (liste) return <CarteOperationModifiable o={o} avecEtape={avecEtape} avecClient={avecClient} />
  const referent = comptes.find((c) => c.id === o.chargeId) ?? null
  const echeance = prochaineEcheance(o)
  const activite = texteDerniereActivite(o.derniereActivite)
  const sousTitre = [o.villeNom, avecClient ? o.clientNom : null, libelleTypeBien(o.typeBien)].filter(Boolean).join(' · ')

  return (
    <Link
      href={`/operations/${o.id}`}
      className="cs-card flex h-full flex-col gap-2 p-4 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-[#C8C1B3] hover:shadow-[0_2px_4px_rgba(14,34,64,.05),0_14px_32px_-16px_rgba(14,34,64,.28)]"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="cs-h3 min-w-0 [overflow-wrap:anywhere]">{o.adresse}</h3>
        {referent ? (
          <span
            className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold"
            style={{ backgroundColor: 'var(--cs-stone)', color: 'var(--cs-navy)' }}
            title={`Référent : ${referent.nom}`}
          >
            {initiales(referent.nom)}
            <span className="sr-only">, référent : {referent.nom}</span>
          </span>
        ) : (
          <span className="cs-hint shrink-0" style={{ color: 'var(--cs-gold-ink)' }}>Sans référent</span>
        )}
      </div>
      {sousTitre && <p className="cs-sub [overflow-wrap:anywhere]">{sousTitre}</p>}

      {(avecEtape || o.statut !== 'en_cours' || o.projetSupp) && (
        <div className="flex flex-wrap gap-1.5">
          {avecEtape && <PastilleEtape etape={o.etape} />}
          <PastilleStatutOperation statut={o.statut} etape={avecEtape ? o.etape : undefined} />
          {o.projetSupp && (
            <span className="cs-pill" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)', border: '1px solid var(--cs-line)' }}>
              Projet supp.
            </span>
          )}
        </div>
      )}

      {(echeance || o.tachesOuvertes > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-semibold">
          {echeance && (
            <span className="inline-flex items-center gap-1" style={{ color: echeance.alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
              <ClockIcon size={13} strokeWidth={2.2} aria-hidden="true" />
              {texteEcheance(echeance)}
            </span>
          )}
          {o.tachesOuvertes > 0 && (
            <span className="inline-flex items-center gap-1" style={{ color: o.tachesEnRetard > 0 ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
              <ListChecksIcon size={13} strokeWidth={2.2} aria-hidden="true" />
              {o.tachesOuvertes} tâche{o.tachesOuvertes > 1 ? 's' : ''}
              {o.tachesEnRetard > 0 && `, ${o.tachesEnRetard} en retard`}
            </span>
          )}
        </div>
      )}

      {activite && <p className="cs-hint mt-auto pt-1">{activite}</p>}
    </Link>
  )
}
