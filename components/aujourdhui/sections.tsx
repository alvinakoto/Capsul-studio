'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckIcon, ChevronRightIcon, ClockIcon } from 'lucide-react'
import { Deplier, TitreGroupe } from '@/components/taches/LigneTache'
import { EditeurDate } from '@/components/operations/editeurs'
import { Ajouter, useSaisieGardee } from '@/components/suivi/fiche'
import { Nombre } from '@/components/ui/filtres'
import { Initiales } from '@/components/ui/initiales'
import { JOURS_A_VENIR } from '@/lib/data/aujourdhui'
import { AJOUTER_DATE, datesACompleter } from '@/lib/data/listeOperations'
import { LIBELLES_DATE, type DateOperation } from '@/lib/data/suivi'
import { ecrireEtat, remettreListeAZero } from '@/lib/hooks/etatGarde'
import type { Compte } from '@/lib/supabase/charge'
import { modifierOperation, prochaineEcheance, texteEcheance, type LigneTableau } from '@/lib/supabase/operations'

// Sections d'« Aujourd'hui » (lot 3 de la reprise de l'interface, décembre 2026) : les échéances des dossiers, dépassées
// puis dans les 15 jours, et les dates à compléter, saisies sur place. Règles : lib/data/aujourdhui.ts. Les tâches ont leurs
// composants (components/taches/TachesJour.tsx).

/** Un titre avec son nombre, puis sa carte. */
export function SectionJour({ id, titre, nombre, action, children }: {
  id: string
  titre: string
  nombre?: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`jour-${id}`}>
      <div className="mb-2 flex min-h-7 items-baseline justify-between gap-3 px-1">
        <h2 id={`jour-${id}`} tabIndex={-1} className="cs-h2 outline-none">
          {titre}{!!nombre && <> <span className="text-[var(--cs-mist)]"><Nombre n={nombre} /></span></>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Rien à signaler : une phrase dans une carte, avec une coche quand c'est une bonne nouvelle. */
export function RienASignaler({ children, bien = false }: { children: ReactNode; bien?: boolean }) {
  return (
    <p className="cs-card flex items-center gap-2.5 px-4 py-3.5 text-[14px]" style={{ color: 'var(--cs-mist)' }}>
      {bien && <CheckIcon size={17} strokeWidth={2.4} className="shrink-0" style={{ color: 'var(--cs-pos)' }} aria-hidden="true" />}
      <span>{children}</span>
    </p>
  )
}

const CARTE = 'cs-card divide-y divide-[var(--cs-line-soft)] overflow-hidden'

/** Adresse, puis client et ville. */
function Dossier({ o }: { o: LigneTableau }) {
  return (
    <>
      <span className="block text-[15px] font-bold leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{o.adresse}</span>
      <span className="cs-sub block leading-snug [overflow-wrap:anywhere]">{[o.clientNom, o.villeNom].filter(Boolean).join(' · ')}</span>
    </>
  )
}

/** Échéances montrées par groupe, le reste se déplie (jamais pour une seule de plus). */
const ECHEANCES_MONTREES = 3

/** Échéances des dossiers en un seul bloc : les dépassées, puis celles des 15 jours. */
export function Echeances({ retard, venir, comptes, moi }: { retard: LigneTableau[]; venir: LigneTableau[]; comptes: Compte[]; moi: string | null }) {
  return (
    <div className="cs-card overflow-hidden @container">
      {retard.length > 0 && <GroupeEcheances titre="Dépassées" alerte operations={retard} comptes={comptes} moi={moi} />}
      {venir.length > 0 && <GroupeEcheances titre={`Dans les ${JOURS_A_VENIR} jours`} operations={venir} comptes={comptes} moi={moi} />}
    </div>
  )
}

/**
 * Dossiers et leur échéance ; toute la ligne ouvre l'opération. Le référent se lit quand ce n'est pas moi. L'échéance est
 * à droite de toutes les lignes quand la carte est assez large (33 rem), sous l'adresse de toutes les lignes sinon.
 */
function GroupeEcheances({ titre, alerte = false, operations, comptes, moi }: { titre: string; alerte?: boolean; operations: LigneTableau[]; comptes: Compte[]; moi: string | null }) {
  const [deplie, setDeplie] = useState(false)
  const autres = operations.length > ECHEANCES_MONTREES + 1 ? operations.length - ECHEANCES_MONTREES : 0
  const montrees = deplie || autres === 0 ? operations : operations.slice(0, ECHEANCES_MONTREES)
  return (
    <div className="border-t border-[var(--cs-line)] first:border-t-0">
      <div className="pb-1.5"><TitreGroupe alerte={alerte}>{titre}</TitreGroupe></div>
      <ul className="divide-y divide-[var(--cs-line-soft)] border-t border-[var(--cs-line-soft)]">
      {montrees.map((o) => {
        const e = prochaineEcheance(o)
        const referent = comptes.find((c) => c.id === o.chargeId) ?? null
        return (
          <li key={o.id}>
            <Link href={`/operations/${o.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)]">
              <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 @min-[33rem]:flex-row @min-[33rem]:items-center">
                <span className="min-w-0 flex-1"><Dossier o={o} /></span>
                {e && (
                  <span className="flex shrink-0 items-start gap-1.5 text-[13.5px] font-bold leading-snug" style={{ color: e.alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
                    <ClockIcon size={15} strokeWidth={2.2} className="mt-[2px] shrink-0" aria-hidden="true" />
                    {texteEcheance(e)}
                  </span>
                )}
              </span>
              {o.chargeId !== moi && (
                <>
                  <Initiales nom={referent?.nom ?? null} titre={referent ? `Référent : ${referent.nom}` : 'Sans référent'} />
                  <span className="sr-only">Référent : {referent?.nom ?? 'aucun'}</span>
                </>
              )}
              <ChevronRightIcon size={18} strokeWidth={2.1} className="shrink-0" style={{ color: 'var(--cs-navy)' }} aria-hidden="true" />
            </Link>
          </li>
        )
      })}
      </ul>
      {autres > 0 && (
        <div className="border-t border-[var(--cs-line-soft)]">
          <Deplier ouvert={deplie} onClick={() => setDeplie((d) => !d)}>{deplie ? 'Replier' : `Les ${autres} autres`}</Deplier>
        </div>
      )}
    </div>
  )
}

/** Lignes montrées avant « Afficher les autres ». */
const PREMIERES = 5

/**
 * Dates que l'étape demande et que personne n'a saisies : « + Fin des travaux » les remplit sur place. Le dossier dont on
 * saisit une date reste dans la liste jusqu'à la fermeture de sa fenêtre, même une fois la date enregistrée.
 */
export function ListeDates({ operations, toutes }: {
  operations: LigneTableau[]
  /** Opérations ouvertes : celle qu'on complète y reste, elle n'est plus dans `operations` une fois enregistrée. */
  toutes: LigneTableau[]
}) {
  const [deplie, setDeplie] = useState(false)
  const [saisie, setSaisie] = useState<{ id: string; rang: number } | null>(null)
  const { gardee, suivre } = useSaisieGardee<string>()
  // L'opération en cours de saisie garde sa place
  const enSaisie = saisie && !operations.some((o) => o.id === saisie.id) ? toutes.find((o) => o.id === saisie.id) : undefined
  const liste = enSaisie ? [...operations.slice(0, saisie!.rang), enSaisie, ...operations.slice(saisie!.rang)] : operations
  const montrees = deplie ? liste : liste.slice(0, Math.max(PREMIERES, enSaisie ? saisie!.rang + 1 : 0))
  return (
    <div className={CARTE}>
      <ul className="divide-y divide-[var(--cs-line-soft)]">
        {montrees.map((o, rang) => {
          const manquantes = datesACompleter(o)
          const cles = (Object.keys(AJOUTER_DATE) as DateOperation[]).filter((d) => manquantes.includes(d) || gardee(`${o.id}:${d}`))
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-0.5 px-4 py-2.5">
              <Link href={`/operations/${o.id}`} className="min-w-0 flex-[1_1_210px] rounded-md py-0.5 hover:underline underline-offset-2 pointer-coarse:py-1.5">
                <Dossier o={o} />
              </Link>
              <span className="flex flex-wrap items-center gap-x-5">
                {cles.map((d) => (
                  <Ajouter
                    key={d} libelle={AJOUTER_DATE[d] ?? LIBELLES_DATE[d]} largeur={300}
                    onOuvert={(ouvert) => { setSaisie(ouvert ? { id: o.id, rang } : null); suivre(`${o.id}:${d}`)(ouvert) }}
                    contenu={() => <EditeurDate cle={d} valeur={null} enregistrer={(c) => modifierOperation(o.id, c)} />}
                  />
                ))}
              </span>
            </li>
          )
        })}
      </ul>
      {!deplie && liste.length > montrees.length && (
        <button type="button" onClick={() => setDeplie(true)} className="flex min-h-11 w-full items-center justify-center px-4 text-[13.5px] font-semibold text-[var(--cs-navy)] transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)]">
          {liste.length - montrees.length === 1 ? 'Afficher la dernière' : `Afficher les ${liste.length - montrees.length} autres`}
        </button>
      )}
    </div>
  )
}

/** Vue de l'équipe (admins) : clients actifs sans chargé, et à compléter ; chaque ligne ouvre l'écran Clients avec son filtre. */
export function ATraiter({ sansCharge, aCompleter }: { sansCharge: number; aCompleter: number }) {
  const router = useRouter()
  // La liste s'ouvre sur les clients actifs : il ne reste qu'à poser le filtre
  const ouvrir = (filtre: 'sans-charge' | 'a-completer') => {
    remettreListeAZero('clients')
    if (filtre === 'sans-charge') ecrireEtat('appareil', 'capsul.filtre.clients.portefeuille', 'sans_charge', 'tous')
    else ecrireEtat('appareil', 'capsul.filtre.clients.a-completer', true, false)
    router.push('/clients')
  }
  const lignes = [
    { n: sansCharge, texte: `client${sansCharge > 1 ? 's' : ''} actif${sansCharge > 1 ? 's' : ''} sans chargé`, onClick: () => ouvrir('sans-charge') },
    { n: aCompleter, texte: `client${aCompleter > 1 ? 's' : ''} actif${aCompleter > 1 ? 's' : ''} à compléter`, onClick: () => ouvrir('a-completer') },
  ].filter((l) => l.n > 0)
  if (lignes.length === 0) return null
  return (
    <ul className={CARTE}>
      {lignes.map((l) => (
        <li key={l.texte}>
          <button type="button" onClick={l.onClick} className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)]" style={{ color: 'var(--cs-ink)' }}>
            <span className="flex-1"><strong className="font-bold" style={{ color: 'var(--cs-navy)' }}>{l.n}</strong> {l.texte}</span>
            <ChevronRightIcon size={18} strokeWidth={2.1} className="shrink-0" style={{ color: 'var(--cs-navy)' }} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}
