'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { XIcon } from 'lucide-react'
import { LIBELLES_DATE, LIBELLES_ETAPE, etapeSuivante } from '@/lib/data/suivi'
import type { LigneGantt } from '@/lib/supabase/operations'
import {
  CHAINE, LIBELLES_PRISE, bornes, chevauchements, ecart, echeancePret, estGlissable, jourCourt, jourDe, jourLong,
  type CleGantt, type DateRetenue, type Jour, type Reference,
} from '@/lib/data/gantt'
import { operationGantt } from './LigneGantt'

// Panneau des dates d'une opération, ouvert par un clic sur une ligne du Gantt.
// C'est l'alternative au glisser (WCAG 2.5.7) : même règle de propagation,
// par un champ date pour chaque date prévue.

export default function PanneauGantt({ ligne, peutModifier, aujourdhui, reference, referent, onChanger, onFermer, remise, onPasserEtape }: {
  ligne: LigneGantt
  peutModifier: boolean
  aujourdhui: Jour
  reference: Reference | undefined
  referent: string | null
  onChanger: (cle: CleGantt, iso: string) => void
  onFermer: () => void
  /** Change quand une saisie est refusée ou annulée : les champs reprennent la date enregistrée. */
  remise: number
  /** Ouvre la feuille de changement d'étape (celle de la fiche de l'opération). */
  onPasserEtape: () => void
}) {
  const fermer = useRef<HTMLButtonElement>(null)
  useEffect(() => { fermer.current?.focus() }, [ligne.operation.id])

  const op = ligne.operation
  const o = operationGantt(ligne)
  const b = bornes(o, aujourdhui)
  const modifiable = peutModifier && op.statut !== 'standby'
  const pret = echeancePret(o, aujourdhui)
  const conflits = chevauchements(o, aujourdhui)

  const ligneDate = (libelle: string, d: DateRetenue | null, cle?: CleGantt) => {
    if (!d) return null
    const champ = cle && modifiable && d.nature !== 'reel' && estGlissable(o, cle)
    return (
      <tr key={libelle}>
        <td className="py-2 pr-2 align-middle text-[12.5px] font-semibold" style={{ color: 'var(--cs-mist)' }}>
          {libelle}
          <Nature nature={d.nature} />
        </td>
        <td className="py-2 text-right whitespace-nowrap">
          {champ ? (
            <ChampDate
              key={cle}
              id={`gantt-${cle}`}
              libelle={`${LIBELLES_PRISE[cle]}${d.nature === 'estime' ? `, estimée au ${jourLong(d.jour)}` : ''}`}
              valeur={op.dates[cle] ?? ''}
              remise={remise}
              onValider={(iso) => onChanger(cle, iso)}
            />
          ) : (
            <span className="text-[12.5px] font-semibold" style={{ color: 'var(--cs-ink)' }}>{jourLong(d.jour)}</span>
          )}
        </td>
      </tr>
    )
  }

  const derives = CHAINE.filter((c) => reference?.[c] && op.dates[c] && reference[c] !== op.dates[c])

  return (
    <aside
      className="fixed top-0 right-0 bottom-0 z-[60] w-[min(400px,100vw)] overflow-auto bg-white p-[22px] border-l"
      style={{ borderColor: 'var(--cs-line)', boxShadow: '-12px 0 40px -18px rgba(14,34,64,.35)' }}
      aria-labelledby="gantt-panneau-titre"
    >
      <button ref={fermer} type="button" onClick={onFermer} className="cs-btn cs-btn-icon absolute top-3.5 right-3.5 rounded-full" aria-label="Fermer le panneau">
        <XIcon size={16} aria-hidden="true" />
      </button>
      <h2 id="gantt-panneau-titre" className="cs-h2 pr-10 leading-snug">{op.adresse}</h2>
      <p className="cs-sub mt-1">
        {[ligne.villeNom, ligne.clientNom, referent ?? 'Sans référent', op.statut === 'standby' ? 'Standby' : LIBELLES_ETAPE[op.etape]].filter(Boolean).join(' · ')}
      </p>

      {!peutModifier && (
        <p className="mt-3 rounded-[10px] px-3 py-2 text-[12.5px]" style={{ backgroundColor: 'var(--cs-stone)' }}>
          Lecture seule. Rejoignez l’opération pour modifier ses dates.
        </p>
      )}
      {peutModifier && op.statut === 'standby' && (
        <p className="mt-3 rounded-[10px] px-3 py-2 text-[12.5px]" style={{ backgroundColor: 'var(--cs-stone)' }}>
          Opération en standby : ses dates restent figées jusqu’à la reprise.
        </p>
      )}
      {conflits.length > 0 && (
        <p className="mt-3 rounded-[10px] px-3 py-2 text-[12.5px] font-semibold" style={{ backgroundColor: 'var(--cs-neg-wash)', color: 'var(--cs-neg)' }}>
          {conflits.map((c) => c.texte).join('. ')}.
        </p>
      )}

      <p className="cs-label mt-5 mb-1">Dates</p>
      <table className="w-full border-collapse [&_tr]:border-b [&_tr]:border-[var(--cs-line-soft)]">
        <tbody>
          {b.offre !== null && ligneDate(LIBELLES_DATE.date_offre_validee, { jour: b.offre, nature: 'reel' })}
          {ligneDate(b.compromis?.nature === 'reel' ? LIBELLES_DATE.date_compromis : 'Compromis', b.compromis, 'date_compromis_prevue')}
          {pret && ligneDate(LIBELLES_DATE.date_limite_pret, { jour: pret.jour, nature: estGlissable(o, 'date_limite_pret') ? 'prevu' : 'reel' }, 'date_limite_pret')}
          {pret?.accordee && op.dates.date_accord_pret && ligneDate(LIBELLES_DATE.date_accord_pret, { jour: jourDe(op.dates.date_accord_pret), nature: 'reel' })}
          {ligneDate(b.acte?.nature === 'reel' ? LIBELLES_DATE.date_acte : 'Acte', b.acte, 'date_acte_prevue')}
          {ligneDate(LIBELLES_DATE.date_debut_travaux, b.debutTravaux, 'date_debut_travaux')}
          {ligneDate(b.finTravaux?.nature === 'reel' ? LIBELLES_DATE.date_fin_travaux : 'Fin des travaux', b.finTravaux, 'date_fin_travaux_prevue')}
          {ligneDate('Livraison', b.livraison, 'date_livraison_prevue')}
        </tbody>
      </table>
      {op.etape === 'sous_offre' && <p className="cs-hint mt-2">Sous offre : aucune date avant l’offre validée.</p>}
      {modifiable && op.etape !== 'sous_offre' && (
        <p className="cs-hint mt-2">
          Retarder une date décale du même écart les dates prévues qui suivent. Avancer une date ne décale rien. La limite d’obtention du prêt demande une confirmation.
        </p>
      )}

      {derives.length > 0 && (
        <>
          <p className="cs-label mt-5 mb-1">Depuis la première date prévue</p>
          <ul className="text-[12.5px]">
            {derives.map((c) => {
              const n = jourDe(op.dates[c]!) - jourDe(reference![c]!)
              return (
                <li key={c} className="flex justify-between gap-3 py-1.5 border-b" style={{ borderColor: 'var(--cs-line-soft)' }}>
                  <span style={{ color: 'var(--cs-mist)' }}>{LIBELLES_PRISE[c]}</span>
                  <span className="whitespace-nowrap">
                    {jourCourt(jourDe(reference![c]!))} → {jourCourt(jourDe(op.dates[c]!))}{' '}
                    <b style={{ color: n > 0 ? 'var(--cs-neg)' : 'var(--cs-pos)' }}>{ecart(n)}</b>
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}

      {modifiable && etapeSuivante(op.etape) && (
        <>
          <button type="button" onClick={onPasserEtape} className="cs-btn cs-btn-gold cs-btn-lg w-full mt-6">
            Passer à : {LIBELLES_ETAPE[etapeSuivante(op.etape)!]}
          </button>
          <p className="cs-hint mt-1.5">La date de l’étape devient réelle ; les dates prévues suivantes se saisissent dans la même feuille.</p>
        </>
      )}
      <Link href={`/operations/${op.id}`} className={`cs-btn cs-btn-lg w-full ${modifiable && etapeSuivante(op.etape) ? 'mt-3' : 'cs-btn-primary mt-6'}`}>Ouvrir l’opération</Link>
    </aside>
  )
}

function Nature({ nature }: { nature: DateRetenue['nature'] }) {
  const style = nature === 'reel'
    ? { backgroundColor: 'var(--cs-stone)', color: 'var(--cs-ink)' }
    : nature === 'prevu'
      ? { backgroundColor: 'var(--cs-gold-wash)', color: 'var(--cs-gold-deep)' }
      : { backgroundColor: '#fff', color: 'var(--cs-mist)', border: '1px dashed var(--cs-mist)' }
  return (
    <span className="ml-1.5 rounded-full px-1.5 py-px text-[10px] font-bold align-[1px]" style={style}>
      {nature === 'reel' ? 'réel' : nature === 'prevu' ? 'prévu' : 'estimé'}
    </span>
  )
}

/**
 * Champ date validé à la sortie du champ ou par Entrée, pas à chaque frappe :
 * un navigateur rend une date valide dès la première chiffre de l'année
 * (0002), qui partirait en base avec sa propagation.
 */
function ChampDate({ id, libelle, valeur, remise, onValider }: { id: string; libelle: string; valeur: string; remise: number; onValider: (iso: string) => void }) {
  const [saisie, setSaisie] = useState(valeur)
  // La date enregistrée a changé (glisser, annulation), ou la saisie a été refusée : le champ reprend la date
  // enregistrée, sans être recréé (il garde le focus)
  const [connue, setConnue] = useState({ valeur, remise })
  if (valeur !== connue.valeur || remise !== connue.remise) { setConnue({ valeur, remise }); setSaisie(valeur) }
  const valider = () => {
    if (saisie && saisie !== valeur && /^(19|20)\d{2}-\d{2}-\d{2}$/.test(saisie)) onValider(saisie)
    else setSaisie(valeur)
  }
  return (
    <input
      type="date"
      id={id}
      aria-label={libelle}
      value={saisie}
      onChange={(e) => setSaisie(e.target.value)}
      onBlur={valider}
      onKeyDown={(e) => { if (e.key === 'Enter') valider() }}
      className="cs-input h-9 w-[150px] text-[12.5px]"
    />
  )
}
