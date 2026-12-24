'use client'

import { useState, type ComponentProps } from 'react'

// Champ date des saisies enregistrées seules (recette du sprint 4, décembre 2026). Changer le mois, puis le jour, puis
// l'année donne à chaque fois une date valide : tant que le champ a le clavier, la saisie est « en cours »
// (`onEnCours`), et rien ne part (option `attendre` de useBloc). Sinon le fil gardait une ligne par étape, et les
// échéances des tâches suivaient chacune d'elles. Importer, ne jamais recopier.

/** Le navigateur rend une date dès le premier chiffre de l'année (« 0002-01-15 ») : elle ne sort pas du champ. */
const plausible = (date: string) => date === '' || /^(19|20)\d{2}-/.test(date)

export function SaisieDate({ valeur, onChange, onEnCours, className = '', ...props }: {
  /** « 2026-12-24 », ou vide. */
  valeur: string
  onChange: (date: string) => void
  onEnCours?: (enCours: boolean) => void
} & Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange' | 'onBlur'>) {
  const [saisie, setSaisie] = useState(valeur)
  const [connue, setConnue] = useState(valeur)
  if (valeur !== connue) { setConnue(valeur); setSaisie(valeur) }
  return (
    <input
      {...props} type="date" value={saisie}
      onChange={(e) => {
        const date = e.target.value
        setSaisie(date)
        onEnCours?.(true)
        if (plausible(date)) onChange(date)
      }}
      onBlur={() => { if (!plausible(saisie)) setSaisie(valeur); onEnCours?.(false) }}
      className={`cs-input text-left [&::-webkit-date-and-time-value]:text-left ${className}`}
    />
  )
}
