'use client'

import { useEffect, useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { Champ, decritPar, styleErreur } from './champs'
import { LIMITES_CLIENT, erreursPersonne, type SaisiePersonne } from '@/lib/supabase/clients'
import { drapeau, exempleTelephone, listePays, paysTelephone, telephoneE164, telephonePourSaisie } from '@/lib/utils/telephone'

// Prénom, nom, téléphone et mail d'une personne (création d'un client et fiche
// client). L'erreur d'un champ s'affiche après une pause dans la frappe, ou
// partout dès que `forcerErreurs` est vrai (tentative d'enregistrement). Jamais
// au moment de quitter le champ : le message décalerait la page sous le clic
// suivant, qui tomberait à côté. Un numéro reconnu est remis en forme en
// quittant le champ (« 0612345678 » → « 06 12 34 56 78 »), sans rien décaler.
// Le pays du numéro se choisit à gauche (France par défaut) ; un numéro tapé
// avec son indicatif (« +41… ») fait passer le pays sur celui du numéro.

const DELAI_ERREUR_MS = 900

type ChampPersonne = Exclude<keyof SaisiePersonne, 'pays'>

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
  const cleSaisie = [valeur.prenom, valeur.nom, valeur.telephone, valeur.pays, valeur.email].join('\u0000')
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

  // Changer de pays revérifie le numéro déjà tapé
  const choisirPays = (pays: string) => {
    onChange({ ...valeur, pays })
    if (valeur.telephone.trim()) setModifies((m) => (m.telephone ? m : { ...m, telephone: true }))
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
    // Deux colonnes dès que la place le permet (requête de conteneur, pas d'écran) : la fenêtre étroite de la
    // modification rapide reste sur une colonne, la fiche et le formulaire de création passent à deux
    <div className="@container">
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 @md:grid-cols-2">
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
        <div className="flex gap-2">
          <ChoixPays id={`${id}-pays`} pays={valeur.pays} onChange={choisirPays} />
          <input
            {...proprietes('telephone')}
            className="cs-input min-w-0"
            type="tel" inputMode="tel" autoComplete="off" placeholder={exempleTelephone(valeur.pays)}
            onBlur={() => {
              const e164 = telephoneE164(valeur.telephone, valeur.pays)
              if (!e164) return
              const saisie = telephonePourSaisie(e164, valeur.pays)
              if (saisie.telephone !== valeur.telephone || saisie.pays !== valeur.pays) onChange({ ...valeur, ...saisie })
            }}
          />
        </div>
      </Champ>
      <Champ id={`${id}-email`} label="Mail" erreur={erreur('email')}>
        <input
          {...proprietes('email')}
          type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          placeholder="prenom.nom@exemple.fr"
        />
      </Champ>
    </div>
    </div>
  )
}

/**
 * Pays du numéro : liste native (lettres tapées au clavier, roue sur téléphone),
 * affichée en drapeau et indicatif. La liste est posée, invisible, sur ce
 * résumé : un appui l'ouvre partout, à la taille d'une cible tactile.
 */
function ChoixPays({ id, pays, onChange }: { id: string; pays: string; onChange: (pays: string) => void }) {
  const choisi = paysTelephone(pays)
  return (
    <div className="relative w-[106px] shrink-0">
      <select
        id={id} value={choisi.code} onChange={(e) => onChange(e.target.value)}
        aria-label="Pays du numéro"
        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none text-[16px] opacity-0"
      >
        {listePays().map((p) => <option key={p.code} value={p.code}>{p.nom} (+{p.indicatif})</option>)}
      </select>
      <span
        aria-hidden="true"
        className="cs-input flex items-center gap-1.5 peer-focus-visible:border-[var(--cs-navy)] peer-focus-visible:shadow-[0_0_0_3px_rgba(14,34,64,.08)]"
      >
        <span className="text-[16px] leading-none">{drapeau(choisi.code)}</span>
        <span>+{choisi.indicatif}</span>
        <ChevronDownIcon size={14} strokeWidth={2} className="ml-auto shrink-0 text-[var(--cs-mist)]" />
      </span>
    </div>
  )
}
