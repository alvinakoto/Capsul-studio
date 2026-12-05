'use client'

import { useEffect, useState } from 'react'
import { Champ, decritPar, styleErreur } from './champs'
import { LIMITES_CLIENT, erreursPersonne, type SaisiePersonne } from '@/lib/supabase/clients'
import { afficherTelephone, telephoneE164 } from '@/lib/utils/telephone'

// Prénom, nom, téléphone et mail d'une personne (création d'un client et fiche
// client). L'erreur d'un champ s'affiche après une pause dans la frappe, ou
// partout dès que `forcerErreurs` est vrai (tentative d'enregistrement). Jamais
// au moment de quitter le champ : le message décalerait la page sous le clic
// suivant, qui tomberait à côté. Un numéro reconnu est remis en forme en
// quittant le champ (« 0612345678 » → « 06 12 34 56 78 »), sans rien décaler.

const DELAI_ERREUR_MS = 900

type ChampPersonne = keyof SaisiePersonne

export default function ChampsPersonne({ id, valeur, onChange, forcerErreurs = false, autoFocus = false }: {
  id: string
  valeur: SaisiePersonne
  onChange: (valeur: SaisiePersonne) => void
  forcerErreurs?: boolean
  autoFocus?: boolean
}) {
  // Champs modifiés au clavier, puis ceux dont l'erreur peut s'afficher : les mêmes, une fois la
  // frappe arrêtée depuis DELAI_ERREUR_MS (chaque frappe relance le délai)
  const [modifies, setModifies] = useState<Partial<Record<ChampPersonne, boolean>>>({})
  const [saisis, setSaisis] = useState<Partial<Record<ChampPersonne, boolean>>>({})
  const cleSaisie = [valeur.prenom, valeur.nom, valeur.telephone, valeur.email].join('\u0000')
  useEffect(() => {
    if (Object.keys(modifies).length === 0) return
    const minuterie = setTimeout(() => setSaisis(modifies), DELAI_ERREUR_MS)
    return () => clearTimeout(minuterie)
  }, [cleSaisie, modifies])

  const erreurs = erreursPersonne(valeur)
  const identiteVide = !valeur.prenom.trim() && !valeur.nom.trim()

  const erreur = (champ: ChampPersonne): string | null => {
    const message = erreurs[champ]
    if (!message) return null
    // « Un prénom ou un nom » : dès que l'un des deux a été saisi puis vidé
    if (champ === 'prenom' && identiteVide) return forcerErreurs || saisis.prenom || saisis.nom ? message : null
    return forcerErreurs || saisis[champ] ? message : null
  }

  const modifier = (champ: ChampPersonne, v: string) => {
    onChange({ ...valeur, [champ]: v })
    setModifies((m) => (m[champ] ? m : { ...m, [champ]: true }))
  }

  const proprietes = (champ: ChampPersonne) => ({
    id: `${id}-${champ}`,
    value: valeur[champ],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => modifier(champ, e.target.value),
    'aria-invalid': erreur(champ) ? true : undefined,
    'aria-describedby': decritPar(`${id}-${champ}`, erreur(champ)),
    style: styleErreur(erreur(champ)),
    className: 'cs-input',
  })

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
      <Champ id={`${id}-prenom`} label="Prénom" erreur={erreur('prenom')}>
        <input
          {...proprietes('prenom')}
          autoComplete="off" autoCapitalize="words" maxLength={LIMITES_CLIENT.prenom} autoFocus={autoFocus}
        />
      </Champ>
      <Champ id={`${id}-nom`} label="Nom" erreur={erreur('nom')}>
        <input {...proprietes('nom')} autoComplete="off" autoCapitalize="words" maxLength={LIMITES_CLIENT.nomPersonne} />
      </Champ>
      <Champ id={`${id}-telephone`} label="Téléphone" erreur={erreur('telephone')}>
        <input
          {...proprietes('telephone')}
          type="tel" inputMode="tel" autoComplete="off" placeholder="06 12 34 56 78"
          onBlur={() => {
            const e164 = telephoneE164(valeur.telephone)
            if (e164 && afficherTelephone(e164) !== valeur.telephone) onChange({ ...valeur, telephone: afficherTelephone(e164) })
          }}
        />
      </Champ>
      <Champ id={`${id}-email`} label="Mail" erreur={erreur('email')}>
        <input
          {...proprietes('email')}
          type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          placeholder="prenom.nom@exemple.fr"
        />
      </Champ>
    </div>
  )
}
