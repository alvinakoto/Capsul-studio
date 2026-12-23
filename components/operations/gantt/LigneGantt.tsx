'use client'

import { memo } from 'react'
import { PastilleEtape, PastilleStatutOperation } from '@/components/operations/PastilleEtape'
import type { LigneGantt as Ligne } from '@/lib/supabase/operations'
import {
  LIBELLES_PHASE, LIBELLES_PHASE_COURTS, LIBELLES_PRISE, bornes, chevauchements, derive, ecart, echeancePret, estGlissable, jalons,
  jourDe, jourLong, segments, type CleGantt, type Jour, type OperationGantt, type Prise, type Reference,
} from '@/lib/data/gantt'

// Une ligne du Gantt (docs/v2/vue-gantt) : la colonne de gauche (adresse,
// client, référent, étape) et la barre. Aucun gestionnaire d'événement ici :
// VueGantt les délègue au conteneur et lit les attributs data-* (data-op,
// data-prise, data-ouvrir, data-bulle). La ligne est mémoïsée : pendant un
// glisser, seule la ligne glissée se redessine.

export interface PropsLigne {
  ligne: Ligne
  /** Dates dessinées : celles de l'opération, ou l'aperçu d'un glisser. */
  dates: OperationGantt['dates']
  /** Droits de modifier l'opération (option 2). */
  peutModifier: boolean
  selectionnee: boolean
  attenuee: boolean
  aujourdhui: Jour
  debut: Jour
  pixelsParJour: number
  largeur: number
  gauche: number
  compact: boolean
  reference: Reference | undefined
  montrerReference: boolean
  /** Position de départ pendant un glisser (contour en pointillé). */
  fantome: [Jour, Jour] | null
  referent: { nom: string; initiales: string } | null
  /** Ce que le groupe dit déjà (référent, étape) laisse sa place à l'adresse. */
  groupe: 'referent' | 'etape' | null
}

const NOMS_JALONS = { compromis: 'Compromis', acte: 'Acte authentique', livraison: 'Livraison' } as const
const NATURES = { reel: 'réel', prevu: 'prévu', estime: 'estimé (aucune date saisie)' } as const
const AIDE_GLISSER = 'Glisser, ou Tab puis flèches et Entrée'

const IconeAlerte = () => (
  <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M6 1l5 9.5H1z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M6 4.6v2.6M6 8.6v.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
)
const IconeCadenas = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <rect x="2" y="5.2" width="8" height="6" rx="1.4" fill="currentColor" />
    <path d="M4 5.2V3.8a2 2 0 014 0v1.4" stroke="currentColor" strokeWidth="1.4" fill="none" />
  </svg>
)
const IconeHorloge = () => (
  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
    <circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M6 3.2V6l2 1.3" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
  </svg>
)

export const operationGantt = (l: Ligne, dates: OperationGantt['dates'] = l.operation.dates): OperationGantt =>
  ({ etape: l.operation.etape, statut: l.operation.statut, creeLe: l.operation.creeLe, dates })

function LigneGanttBrute(p: PropsLigne) {
  const { ligne, dates, aujourdhui, debut, pixelsParJour: ppj } = p
  const o = operationGantt(ligne, dates)
  const op = ligne.operation
  const id = op.id
  const X = (j: Jour) => (j - debut) * ppj + ppj / 2
  const modifiable = p.peutModifier && op.statut !== 'standby'
  const glissable = (cle: CleGantt) => modifiable && estGlissable(o, cle)
  const b = bornes(o, aujourdhui)
  const conflits = chevauchements(o, aujourdhui)
  const elements: React.ReactNode[] = []

  // Référence initiale : barre fine sous la barre (première date prévue, retrouvée dans le fil)
  if (p.montrerReference && p.reference && Object.keys(p.reference).length > 0) {
    const ref = (cle: CleGantt, actuel: Jour | undefined) => (p.reference?.[cle] ? jourDe(p.reference[cle] as string) : actuel)
    const troncons: [Jour | undefined, Jour | undefined][] = [
      [b.compromis?.jour, ref('date_acte_prevue', b.acte?.jour)],
      [ref('date_debut_travaux', b.debutTravaux?.jour), ref('date_fin_travaux_prevue', b.finTravaux?.jour)],
      [ref('date_fin_travaux_prevue', b.finTravaux?.jour), ref('date_livraison_prevue', b.livraison?.jour)],
    ]
    troncons.forEach(([a, z], i) => {
      if (a !== undefined && z !== undefined && z > a) elements.push(<span key={`ref-${i}`} className="cs-g-reference" style={{ left: X(a), width: X(z) - X(a) }} />)
    })
  }

  if (p.fantome) {
    const [a, z] = p.fantome
    elements.push(<span key="fantome" className="cs-g-fantome" style={{ left: X(a) - (a === z ? 3 : 0), width: Math.max(6, X(z) - X(a)) }} />)
  }

  // Segments
  const priseChantier = glissable('date_debut_travaux') && glissable('date_fin_travaux_prevue') && b.debutTravaux?.nature !== 'reel'
  segments(o, aujourdhui).forEach((s, i) => {
    const l = X(s.debut), w = Math.max(3, X(s.fin) - X(s.debut))
    if (s.phase === 'sous_offre') {
      elements.push(<span key={`seg-${i}`} className="cs-g-seg" data-style="sous_offre" data-op={id} data-bulle={`Sous offre depuis le ${jourLong(s.debut)}`} style={{ left: l, width: w }} />)
      elements.push(<span key="texte-sous-offre" className="cs-g-texte" style={{ left: l + w + 8 }}>Sous offre depuis {aujourdhui - s.debut}{' '}j</span>)
      return
    }
    const libelle = s.muet || s.phase === 'attente' ? '' : s.style === 'retard' ? ecart(s.retard ?? 0) : w > 104 ? LIBELLES_PHASE[s.phase] : w > 34 ? LIBELLES_PHASE_COURTS[s.phase] : ''
    const bulle = s.style === 'retard'
      ? `Retard de ${s.retard} j\n${s.cle ? LIBELLES_PRISE[s.cle] : 'Date prévue'} : ${jourLong(s.debut)}, passée sans que l’étape soit franchie.`
      : `${LIBELLES_PHASE[s.phase]} · ${NATURES[s.style as keyof typeof NATURES]}\nDu ${jourLong(s.debut)} au ${jourLong(s.fin)}${s.phase === 'travaux' && priseChantier ? '\nGlisser pour déplacer le chantier' : ''}`
    elements.push(
      <span
        key={`seg-${i}`}
        className="cs-g-seg"
        data-phase={s.phase}
        data-style={s.style}
        data-coupe={s.coupe}
        data-op={id}
        data-prise={s.phase === 'travaux' && priseChantier && s.style !== 'retard' ? 'chantier' : undefined}
        data-bulle={bulle}
        style={{ left: l, width: w }}
      >
        {libelle}
      </span>,
    )
  })

  // Limite d'obtention du prêt et accord
  const pret = echeancePret(o, aujourdhui)
  if (pret) {
    const etat = pret.accordee
      ? `Accord obtenu le ${jourLong(dates.date_accord_pret ? jourDe(dates.date_accord_pret as string) : pret.jour)}`
      : pret.jour < aujourdhui ? `Passée de ${aujourdhui - pret.jour} j, aucun accord saisi` : pret.alerte ? `Dans ${pret.jour - aujourdhui} j, aucun accord saisi` : ''
    const peut = glissable('date_limite_pret')
    const bulle = `${LIBELLES_PRISE.date_limite_pret}\n${jourLong(pret.jour)}${etat ? `\n${etat}` : ''}${peut ? `\n${AIDE_GLISSER} (confirmation demandée)` : ''}`
    elements.push(peut ? (
      <button key="pret" type="button" className="cs-g-pret" data-alerte={pret.alerte ? '' : undefined} data-op={id} data-prise="date_limite_pret" data-bulle={bulle}
        aria-label={`${LIBELLES_PRISE.date_limite_pret}, ${jourLong(pret.jour)}${etat ? `, ${etat}` : ''}. Flèches pour décaler, Entrée pour valider.`}
        style={{ left: X(pret.jour) }} />
    ) : (
      <span key="pret" className="cs-g-pret" data-alerte={pret.alerte ? '' : undefined} data-op={id} data-bulle={bulle} style={{ left: X(pret.jour) }} />
    ))
  }
  if (pret?.accordee && dates.date_accord_pret) {
    const jour = jourDe(dates.date_accord_pret as string)
    elements.push(
      <span key="accord" className="cs-g-accord" data-op={id} data-bulle={`Accord de prêt\n${jourLong(jour)}`} style={{ left: X(jour) }}>
        <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2l2 2 4-4.4" stroke="#fff" strokeWidth="1.8" fill="none" /></svg>
      </span>,
    )
  }

  // Jalons : compromis prévu, acte, livraison
  for (const j of jalons(o, aujourdhui)) {
    const peut = !!j.cle && glissable(j.cle)
    const nom = NOMS_JALONS[j.type]
    const bulle = `${nom} · ${NATURES[j.nature]}\n${jourLong(j.jour)}${j.depasse ? `\nDate passée de ${aujourdhui - j.jour} j` : ''}${peut ? `\n${AIDE_GLISSER}` : ''}`
    const commun = { className: 'cs-g-jalon', 'data-type': j.type, 'data-nature': j.nature, 'data-depasse': j.depasse ? '' : undefined, 'data-bulle': bulle, style: { left: X(j.jour) } }
    elements.push(peut ? (
      <button key={`jalon-${j.type}`} type="button" {...commun} data-op={id} data-prise={j.cle}
        aria-label={`${nom}, ${j.nature === 'estime' ? 'estimé' : 'prévu'}, ${jourLong(j.jour)}. Flèches pour décaler, Entrée pour valider.`} />
    ) : (
      <span key={`jalon-${j.type}`} {...commun} data-op={id} />
    ))
  }

  // Poignées : début et fin des travaux prévus
  for (const [cle, d] of [['date_debut_travaux', b.debutTravaux], ['date_fin_travaux_prevue', b.finTravaux]] as const) {
    if (!d || d.nature === 'reel' || !glissable(cle)) continue
    elements.push(
      <button key={`poignee-${cle}`} type="button" className="cs-g-poignee" data-op={id} data-prise={cle}
        data-bulle={`${LIBELLES_PRISE[cle]}\n${jourLong(d.jour)}\n${AIDE_GLISSER}`}
        aria-label={`${LIBELLES_PRISE[cle]}, ${jourLong(d.jour)}. Flèches pour décaler, Entrée pour valider.`}
        style={{ left: X(d.jour) }} />,
    )
  }

  conflits.forEach((c, i) => {
    elements.push(<span key={`conflit-${i}`} className="cs-g-chevauchement" title={c.texte} style={{ left: X(c.jour) }}><IconeAlerte /></span>)
  })

  const dv = derive(o, p.reference)
  if (dv) {
    const fin = Math.max(...[b.livraison, b.finTravaux, b.debutTravaux, b.acte, b.compromis].filter((x) => !!x).map((x) => x!.jour))
    elements.push(
      <span key="derive" className="cs-g-derive" data-avance={dv.jours < 0 ? '' : undefined} style={{ left: X(fin) + 12 }}
        data-bulle={`${LIBELLES_PRISE[dv.cle]}\nPremière date prévue : ${jourLong(jourDe(dv.depuis as string))}\nAujourd’hui : ${jourLong(jourDe(dates[dv.cle] as string))}`}>
        <IconeHorloge />{ecart(dv.jours)}
      </span>,
    )
  }

  const titre = p.compact ? `${op.adresse}${ligne.villeNom ? `, ${ligne.villeNom}` : ''}` : op.adresse
  return (
    <div className="cs-g-ligne" data-sel={p.selectionnee ? '' : undefined} data-attenue={p.attenuee ? '' : undefined} data-standby={op.statut === 'standby' ? '' : undefined}>
      <button
        type="button"
        className="cs-g-gauche"
        style={{ width: p.gauche }}
        data-ouvrir={id}
        aria-label={`${op.adresse}${ligne.villeNom ? `, ${ligne.villeNom}` : ''}, ${ligne.clientNom}. Ouvrir le panneau des dates.`}
      >
        <span className="flex-1 min-w-0 leading-tight">
          <span className="block truncate text-[13px] font-bold" style={{ color: 'var(--cs-navy)' }}>{titre}</span>
          {!p.compact && (
            <span className="block truncate text-[12px]" style={{ color: 'var(--cs-mist)' }}>
              {[ligne.villeNom, ligne.clientNom].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
        {conflits.length > 0 && <span className="shrink-0" style={{ color: 'var(--cs-neg)' }} title="Chevauchement de dates"><IconeAlerte /></span>}
        {!p.peutModifier && <span className="shrink-0" style={{ color: '#A5A29B' }} title="Lecture seule : rejoindre l’opération pour la modifier"><IconeCadenas /></span>}
        {p.groupe !== 'referent' && (
          <span
            className="shrink-0 grid place-items-center w-6 h-6 rounded-full text-[11px] font-bold"
            style={{ backgroundColor: 'var(--cs-stone)', color: 'var(--cs-navy)' }}
            title={p.referent?.nom ?? 'Sans référent'}
          >
            {p.referent?.initiales ?? '?'}
          </span>
        )}
        {(p.groupe !== 'etape' || op.statut === 'standby') && (
          <span className="shrink-0 hidden xl:inline-flex">
            {op.statut === 'standby' ? <PastilleStatutOperation statut="standby" /> : <PastilleEtape etape={op.etape} />}
          </span>
        )}
      </button>
      <div className="cs-g-temps" style={{ width: p.largeur }}>{elements}</div>
    </div>
  )
}

export const LigneGantt = memo(LigneGanttBrute)
export type { Prise }
