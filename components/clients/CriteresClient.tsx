'use client'

import { useEffect, useState } from 'react'
import { PlusIcon, XIcon } from 'lucide-react'
import { Champ, GroupePuces, Puce, SaisieMontant } from './champs'
import {
  DESCRIPTIONS_EXPLOITATION, EXPLOITATIONS_RECHERCHEES, LIBELLES_EXPLOITATION, type Exploitation,
} from '@/lib/data/suivi'
import { slugVille, type Ville } from '@/lib/data/villes'
import { LIMITES_CLIENT, erreurBudget, type SaisieCriteres } from '@/lib/supabase/clients'
import { euros } from '@/lib/utils/format'

// Critères de recherche d'un client : budget (enveloppe totale), exploitations,
// villes du catalogue, « Peu importe » et villes hors catalogue (Niort…).
// Partagé par la création d'un client et sa fiche.

const AIDE_EXPLOITATIONS = EXPLOITATIONS_RECHERCHEES
  .map((e) => `${LIBELLES_EXPLOITATION[e]} : ${DESCRIPTIONS_EXPLOITATION[e]}`)
  .join(' ; ') + '.'

function basculer<T>(liste: T[], valeur: T): T[] {
  return liste.includes(valeur) ? liste.filter((v) => v !== valeur) : [...liste, valeur]
}

export type PartieCriteres = 'budget' | 'exploitations' | 'villes'
const TOUTES_LES_PARTIES: PartieCriteres[] = ['budget', 'exploitations', 'villes']

export default function CriteresClient({ id, valeur, onChange, villes, forcerErreurs = false, parties = TOUTES_LES_PARTIES }: {
  id: string
  valeur: SaisieCriteres
  onChange: (valeur: SaisieCriteres) => void
  villes: Ville[]
  forcerErreurs?: boolean
  /** Parties affichées (modification rapide d'une colonne du tableau des clients) ; toutes par défaut. */
  parties?: PartieCriteres[]
}) {
  const [horsCatalogue, setHorsCatalogue] = useState('')
  const [messageVille, setMessageVille] = useState<string | null>(null)
  // Erreur du budget après une pause dans la frappe, jamais en quittant le champ (voir ChampsPersonne)
  const [budgetModifie, setBudgetModifie] = useState(false)
  const [budgetSaisi, setBudgetSaisi] = useState(false)
  useEffect(() => {
    if (!budgetModifie) return
    const minuterie = setTimeout(() => setBudgetSaisi(true), 900)
    return () => clearTimeout(minuterie)
  }, [valeur.budget, budgetModifie])
  const erreur = forcerErreurs || budgetSaisi ? erreurBudget(valeur.budget) : null
  const aideBudget = valeur.budget !== '' && !erreurBudget(valeur.budget)
    ? `Enveloppe totale : ${euros(valeur.budget)}.`
    : 'Enveloppe totale du projet.'

  const ajouterHorsCatalogue = () => {
    const nom = horsCatalogue.trim().replace(/\s+/g, ' ')
    if (!nom) return
    const cle = slugVille(nom)
    const auCatalogue = villes.find((v) => slugVille(v.nom) === cle)
    if (auCatalogue) {
      // Ville du catalogue tapée à la main : on coche plutôt la ville du catalogue
      if (!valeur.villeIds.includes(auCatalogue.id)) {
        onChange({ ...valeur, villeIds: [...valeur.villeIds, auCatalogue.id].sort() })
      }
      setMessageVille(`${auCatalogue.nom} est au catalogue : elle est cochée ci-dessus.`)
    } else if (valeur.villesHorsCatalogue.some((v) => slugVille(v) === cle)) {
      setMessageVille(`${nom} est déjà dans la liste.`)
    } else if (valeur.villesHorsCatalogue.length >= LIMITES_CLIENT.villesHorsCatalogue) {
      setMessageVille(`${LIMITES_CLIENT.villesHorsCatalogue} villes hors catalogue au plus.`)
      return
    } else {
      onChange({ ...valeur, villesHorsCatalogue: [...valeur.villesHorsCatalogue, nom] })
      setMessageVille(null)
    }
    setHorsCatalogue('')
  }

  return (
    <div className="grid gap-5">
      {parties.includes('budget') && <Champ
        id={`${id}-budget`} label="Budget" aide={aideBudget} erreur={erreur}
        className="sm:max-w-[280px]"
      >
        <SaisieMontant
          id={`${id}-budget`} valeur={valeur.budget} placeholder="180 000" erreur={erreur} aide={aideBudget}
          onChange={(budget) => {
            onChange({ ...valeur, budget })
            setBudgetModifie(true)
          }}
        />
      </Champ>}

      {parties.includes('exploitations') && <GroupePuces id={`${id}-exploitations`} legende="Exploitations recherchées" aide={AIDE_EXPLOITATIONS}>
        {EXPLOITATIONS_RECHERCHEES.map((e: Exploitation) => (
          <Puce
            key={e} actif={valeur.exploitations.includes(e)}
            onClick={() => {
              // Toujours dans l'ordre de la base : LLD, LCD, RP
              const choisies = basculer(valeur.exploitations, e)
              onChange({ ...valeur, exploitations: EXPLOITATIONS_RECHERCHEES.filter((x) => choisies.includes(x)) })
            }}
          >
            {LIBELLES_EXPLOITATION[e]}
          </Puce>
        ))}
      </GroupePuces>}

      {parties.includes('villes') && <>
      <GroupePuces
        id={`${id}-villes`} legende="Villes recherchées"
        aide={valeur.villeIndifferente ? 'Peu importe : le client est proposé pour toutes les villes.' : 'Villes du catalogue.'}
      >
        {villes.map((v) => (
          <Puce
            key={v.id} actif={valeur.villeIds.includes(v.id)}
            onClick={() => onChange({ ...valeur, villeIds: basculer(valeur.villeIds, v.id).sort() })}
          >
            {v.nom}
          </Puce>
        ))}
        <Puce actif={valeur.villeIndifferente} onClick={() => onChange({ ...valeur, villeIndifferente: !valeur.villeIndifferente })}>
          Peu importe
        </Puce>
      </GroupePuces>

      <div className="grid gap-2">
        <label htmlFor={`${id}-hors-catalogue`} className="cs-field-label">Villes hors catalogue</label>
        {valeur.villesHorsCatalogue.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Villes hors catalogue">
            {valeur.villesHorsCatalogue.map((v) => (
              <li key={v} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--cs-line)] bg-[var(--cs-ivory)] pl-3.5 pr-1 text-[13px] font-semibold text-[var(--cs-ink)] pointer-coarse:min-h-11">
                {v}
                <button
                  type="button"
                  onClick={() => onChange({ ...valeur, villesHorsCatalogue: valeur.villesHorsCatalogue.filter((x) => x !== v) })}
                  className="cs-cible flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-mist)] transition-colors hover:bg-white hover:text-[var(--cs-neg)]"
                  aria-label={`Retirer ${v}`}
                >
                  <XIcon size={14} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2 sm:max-w-[420px]">
          <input
            id={`${id}-hors-catalogue`}
            value={horsCatalogue}
            onChange={(e) => { setHorsCatalogue(e.target.value); setMessageVille(null) }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ajouterHorsCatalogue() } }}
            maxLength={LIMITES_CLIENT.villeHorsCatalogue}
            placeholder="Niort"
            autoComplete="off"
            aria-describedby={`${id}-hors-catalogue-aide`}
            className="cs-input"
          />
          <button type="button" onClick={ajouterHorsCatalogue} className="cs-btn shrink-0" disabled={!horsCatalogue.trim()}>
            <PlusIcon size={15} strokeWidth={2.2} aria-hidden="true" />
            Ajouter
          </button>
        </div>
        <p id={`${id}-hors-catalogue-aide`} className="cs-hint" aria-live="polite">
          {messageVille ?? 'Une ville qui n’est pas au catalogue : tapez son nom, puis Ajouter.'}
        </p>
      </div>
      </>}
    </div>
  )
}
