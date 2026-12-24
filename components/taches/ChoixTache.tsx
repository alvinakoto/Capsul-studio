'use client'

import { useId, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { Champ, GroupePuces, Puce, Selecteur, decritPar, styleErreur } from '@/components/clients/champs'
import { SaisieDate } from '@/components/ui/saisie-date'
import { Textarea } from '@/components/ui/textarea'
import { LIMITES_TACHE, choixDeDates, jourCourt } from '@/lib/data/taches'
import type { Compte } from '@/lib/supabase/charge'

// « À faire », « Pour qui » et « Pour quand » d'une tâche : son panneau et sa création (v2, sprint 4). Importer, ne jamais
// recopier.

/** Ce qu'il y a à faire : une phrase, lisible en entier (le champ grandit avec elle). Entrée envoie le formulaire. */
export function ChampTitre({ id, valeur, onChange, erreur, champ, autoFocus = false }: {
  id: string
  valeur: string
  onChange: (titre: string) => void
  erreur?: string | null
  champ?: Ref<HTMLTextAreaElement>
  autoFocus?: boolean
}) {
  return (
    <Champ id={id} label="À faire" erreur={erreur}>
      <Textarea
        ref={champ} id={id} value={valeur} minRows={1} maxLength={LIMITES_TACHE.titre} autoComplete="off" autoFocus={autoFocus} placeholder="Rappeler le syndic"
        onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          e.currentTarget.form?.requestSubmit()
        }}
        aria-invalid={erreur ? true : undefined} aria-describedby={decritPar(id, erreur)} style={styleErreur(erreur)}
        className="min-h-[42px] py-2.5 text-[14px] font-semibold leading-snug text-[var(--cs-navy)] placeholder:font-medium placeholder:text-[var(--cs-indice)] pointer-coarse:min-h-11"
      />
    </Champ>
  )
}

/** Personne : soi d'abord, puis l'équipe ; « à attribuer » en dernier. Un compte qui n'est plus actif ne se choisit plus. */
export function ChoixPersonne({ valeur, onChange, comptes, moi, aide }: {
  valeur: string | null
  onChange: (id: string | null) => void
  comptes: Compte[]
  moi: string | null
  aide?: string | null
}) {
  const id = useId()
  const actifs = comptes.filter((c) => c.actif && c.id !== moi)
  const soi = comptes.find((c) => c.id === moi && c.actif)
  const ancien = valeur && !comptes.some((c) => c.id === valeur && c.actif) ? comptes.find((c) => c.id === valeur) ?? null : null
  return (
    <Champ id={id} label="Pour qui" aide={aide}>
      <Selecteur id={id} valeur={valeur ?? ''} onChange={(v) => onChange(v || null)} aide={aide}>
        {soi && <option value={soi.id}>Vous</option>}
        {actifs.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
        {ancien && <option value={ancien.id} disabled>{ancien.nom} (compte désactivé)</option>}
        <option value="">Personne, à attribuer</option>
      </Selecteur>
    </Champ>
  )
}

/** Date en un appui (aujourd'hui, demain, lundi) ou choisie dans le calendrier. */
export function ChoixQuand({ valeur, onChange, onEnCours, jour, aide }: {
  valeur: string | null
  onChange: (date: string | null) => void
  /** Date en train d'être saisie dans le calendrier : rien à enregistrer encore. */
  onEnCours?: (enCours: boolean) => void
  jour: string
  aide?: string | null
}) {
  const id = useId()
  const champ = useRef<HTMLInputElement | null>(null)
  const rapides = choixDeDates(jour)
  const autre = valeur !== null && !rapides.some((c) => c.date === valeur)
  const [calendrier, setCalendrier] = useState(false)
  const ouvrirCalendrier = () => {
    flushSync(() => setCalendrier(true))
    champ.current?.focus()
    try { champ.current?.showPicker() } catch { /* pas pris en charge : le champ est là, prêt à être rempli */ }
  }
  return (
    <div>
      <GroupePuces id={id} legende="Pour quand" aide={aide}>
        {rapides.map((c) => (
          <Puce key={c.date} actif={valeur === c.date} onClick={() => { setCalendrier(false); onEnCours?.(false); onChange(c.date) }}>{c.libelle}</Puce>
        ))}
        {autre && <Puce actif onClick={ouvrirCalendrier}>{jourCourt(valeur, jour)}</Puce>}
        <Puce actif={false} onClick={ouvrirCalendrier}>Autre date</Puce>
      </GroupePuces>
      {calendrier && (
        <div className="mt-2.5">
          <label htmlFor={`${id}-date`} className="sr-only">Date</label>
          <SaisieDate
            ref={champ} id={`${id}-date`} valeur={valeur ?? ''} onChange={(v) => onChange(v || null)} onEnCours={onEnCours}
            className="max-w-[220px]"
          />
        </div>
      )}
    </div>
  )
}
