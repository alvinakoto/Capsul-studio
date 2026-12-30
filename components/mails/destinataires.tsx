'use client'

import { useId, useState } from 'react'
import { PlusIcon } from 'lucide-react'
import { PuceRetirable, Puces } from './puces'
import { erreurAdresse } from '@/lib/data/mails'
import { messageErreurClient, nomPersonne, normaliserEmail, poserMail, type Personne } from '@/lib/supabase/clients'

// À qui part un mail : les personnes du client, dont on complète l'adresse sur place, et les copies, libres. Ce qui est tapé
// appartient à la fenêtre (Etat.enSaisie) : changer de vue ou la fermer ne l'efface pas, et le mail ne part pas en l'oubliant.

/** « + Mail de Hugo » : l'adresse manque, ou est mal écrite ; saisie ici, elle est enregistrée sur sa fiche. */
export function AdresseManquante({ personne, saisie, onSaisie, onAdresse }: {
  personne: Personne
  /** undefined : le champ n'est pas ouvert. */
  saisie: string | undefined
  onSaisie: (texte: string) => void
  onAdresse: (email: string) => void
}) {
  const id = useId()
  /** Ouvert d'ici : le champ prend le clavier. De retour d'une autre vue, il ne le prend plus. */
  const [ouvert, setOuvert] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const nom = nomPersonne(personne) || 'cette personne'
  if (saisie === undefined) {
    return (
      <button type="button" className="cs-ajout" onClick={() => { setOuvert(true); onSaisie(personne.email ?? '') }}>
        <PlusIcon size={14} strokeWidth={2.4} aria-hidden="true" />Mail de {personne.prenom?.trim() || nom}
      </button>
    )
  }
  const enregistrer = async () => {
    const [email, refus] = [normaliserEmail(saisie), erreurAdresse(saisie)]
    if (!email || refus) return setErreur(refus)
    setEnvoi(true)
    setErreur(null)
    try {
      await poserMail(personne.id, email)
      onAdresse(email)
    } catch (err) {
      setErreur(messageErreurClient(err))
      setEnvoi(false)
    }
  }
  return (
    <span className="grid w-full gap-1.5">
      <label htmlFor={id} className="cs-field-label">Mail de {nom}</label>
      <span className="flex gap-2">
        <input
          id={id} type="email" autoFocus={ouvert} autoComplete="off" className="cs-input min-w-0 flex-1" value={saisie} placeholder="prenom.nom@exemple.fr" aria-invalid={erreur ? true : undefined}
          aria-describedby={`${id}-suite`} data-adresse-personne readOnly={envoi} onChange={(e) => { onSaisie(e.target.value); setErreur(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!envoi) void enregistrer() } }}
        />
        <button type="button" className="cs-btn shrink-0" disabled={envoi || !saisie.trim()} onClick={() => void enregistrer()}>{envoi ? 'Enregistrement…' : 'Ajouter'}</button>
      </span>
      <span id={`${id}-suite`} className="text-[13px] font-medium" style={{ color: erreur ? 'var(--cs-neg)' : 'var(--cs-mist)' }} role={erreur ? 'alert' : undefined}>
        {erreur ?? 'Elle sera aussi enregistrée sur la fiche du client.'}
      </span>
    </span>
  )
}

/**
 * Copies : on tape ou on colle une ou plusieurs adresses ; celles de l'équipe sont proposées. Entrée, une virgule ou « Envoyer » les
 * posent. Quitter le champ ne fait rien : une pastille ou une erreur qui apparaît décalerait la page, et le clic suivant tomberait à côté.
 */
export function SaisieCopies({ copies, saisie, refus, equipe, ouverte, onSaisie, onPoser, onRetirer }: {
  copies: string[]
  saisie: string
  /** Pourquoi ce qui reste tapé ne se pose pas. */
  refus: string | null
  equipe: { nom: string; email: string }[]
  /** La ligne vient d'être demandée : elle prend le clavier. */
  ouverte: boolean
  onSaisie: (texte: string) => void
  onPoser: (texte: string) => void
  onRetirer: (copie: string) => void
}) {
  const id = useId()
  /** On vient de demander à poser : le refus se dit, jusqu'à la frappe suivante. */
  const [demande, setDemande] = useState(false)
  const nomDe = (email: string) => equipe.find((c) => c.email === email)?.nom
  const erreur = demande && saisie.trim() ? refus : null
  return (
    <div>
      <Puces libelle="Copies">
        {copies.map((c) => <PuceRetirable key={c} cle={c} titre={c} retrait={`Retirer ${nomDe(c) ?? c} des copies`} onRetirer={() => onRetirer(c)}>{nomDe(c) ?? c}</PuceRetirable>)}
        <input
          id={id} type="email" multiple autoFocus={ouverte} autoComplete="off" list={`${id}-equipe`} className="cs-input min-w-[180px] flex-1" value={saisie}
          aria-label="Adresse en copie" placeholder="notaire@etude.fr" aria-invalid={erreur ? true : undefined} aria-describedby={erreur ? `${id}-erreur` : undefined} data-adresse-copie
          onChange={(e) => {
            const v = e.target.value
            // Choisie dans la liste, ou suivie d'une virgule : posée aussitôt
            const finie = /[,;]\s*$/.test(v) || equipe.some((c) => c.email === v.trim().toLowerCase())
            setDemande(finie)
            if (finie) onPoser(v)
            else onSaisie(v)
          }}
          onKeyDown={(e) => { if (e.key === 'Enter' && saisie.trim()) { e.preventDefault(); setDemande(true); onPoser(saisie) } }}
        />
        <datalist id={`${id}-equipe`}>{equipe.filter((c) => !copies.includes(c.email)).map((c) => <option key={c.email} value={c.email}>{c.nom}</option>)}</datalist>
      </Puces>
      {erreur && <p id={`${id}-erreur`} className="mt-1.5 text-[13px] font-medium" style={{ color: 'var(--cs-neg)' }} role="alert">{erreur}</p>}
    </div>
  )
}
