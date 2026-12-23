'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { SearchIcon, XIcon } from 'lucide-react'
import { decritPar, styleErreur } from './champs'
import { chercherParNom } from './recherche'

// Choix d'un client par son nom (lot 2 de la reprise de l'interface, décembre 2026) : on tape quelques lettres au lieu
// de parcourir une liste de près de deux cents lignes. Nouvelle opération, rattachement d'une opération, parrain d'un
// client. Les résultats s'affichent sous le champ, dans la page (et non par-dessus) : même rendu dans un formulaire,
// une fenêtre ou une feuille, et rien ne bouge en quittant le champ. Flèches et Entrée au clavier.
// Importer, ne jamais recopier.

const MAX_RESULTATS = 6

export interface ClientPropose {
  id: string
  nom: string
  /** À droite du nom, pour distinguer deux homonymes (chargé). */
  detail?: string | null
}

export default function ChoixClient({ id, valeur, clients, onChange, erreur, aide, facultatif = false, desactive = false }: {
  id: string
  /** Identifiant du client choisi ; vide : aucun. */
  valeur: string
  clients: ClientPropose[]
  onChange: (id: string) => void
  erreur?: string | null
  aide?: string | null
  /** Un bouton « Retirer » vide le choix. */
  facultatif?: boolean
  desactive?: boolean
}) {
  const [requete, setRequete] = useState('')
  const [choix, setChoix] = useState(0)
  // « Changer » rouvre la recherche sans perdre le client choisi tant qu'un autre ne l'a pas remplacé
  const [ouverte, setOuverte] = useState(false)
  const champ = useRef<HTMLInputElement | null>(null)
  const bouton = useRef<HTMLButtonElement | null>(null)
  const focusVoulu = useRef<'champ' | 'bouton' | null>(null)
  const choisi = clients.find((c) => c.id === valeur) ?? null
  const recherche = ouverte || !choisi
  const trouves = useMemo(() => chercherParNom(clients, requete), [clients, requete])
  const montres = trouves.slice(0, MAX_RESULTATS)
  const actif = Math.min(choix, montres.length - 1)
  const idListe = `${id}-resultats`

  // Le champ et le bouton se remplacent l'un l'autre : le clavier suit
  useEffect(() => {
    const cible = focusVoulu.current
    if (!cible) return
    focusVoulu.current = null
    ;(cible === 'champ' ? champ.current : bouton.current)?.focus()
  }, [recherche])

  const choisir = (c: ClientPropose) => {
    focusVoulu.current = 'bouton'
    setRequete('')
    setChoix(0)
    setOuverte(false)
    onChange(c.id)
  }

  if (!recherche && choisi) {
    return (
      <div className="flex min-h-[42px] items-center gap-2 rounded-[9px] border border-[var(--cs-line)] bg-white pl-3 pr-1.5 pointer-coarse:min-h-12" style={styleErreur(erreur)}>
        <span className="min-w-0 flex-1 py-1 text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{choisi.nom}</span>
        <button
          ref={bouton} id={id} type="button" className="cs-btn !h-[30px] shrink-0 px-2.5" disabled={desactive} aria-label={`Changer de client : ${choisi.nom}`}
          onClick={() => { focusVoulu.current = 'champ'; setOuverte(true) }}
        >
          Changer
        </button>
        {facultatif && (
          <button
            type="button" aria-label={`Retirer ${choisi.nom}`} disabled={desactive} onClick={() => onChange('')}
            className="cs-cible flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg text-[var(--cs-mist)] hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-neg)]"
          >
            <XIcon size={15} strokeWidth={2.1} aria-hidden="true" />
          </button>
        )}
      </div>
    )
  }

  const tape = requete.trim() !== ''
  return (
    <div>
      <div className="relative">
        <SearchIcon size={16} strokeWidth={2.1} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--cs-mist)]" aria-hidden="true" />
        <input
          ref={champ} id={id} type="text" role="combobox" value={requete} disabled={desactive}
          placeholder={desactive ? 'Chargement des clients…' : 'Tapez le nom du client'}
          autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-expanded={montres.length > 0 && tape} aria-controls={idListe} aria-autocomplete="list"
          aria-activedescendant={tape && montres.length > 0 ? `${idListe}-${actif}` : undefined}
          aria-invalid={erreur ? true : undefined} aria-describedby={decritPar(id, erreur, aide)}
          className="cs-input !pl-9 !pr-9" style={styleErreur(erreur)}
          onChange={(e) => { setRequete(e.target.value); setChoix(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (montres.length === 0) return
              e.preventDefault()
              setChoix((actif + (e.key === 'ArrowDown' ? 1 : -1) + montres.length) % montres.length)
            } else if (e.key === 'Enter') {
              // Jamais l'envoi du formulaire, ni la fermeture de la fenêtre : Entrée choisit
              e.preventDefault()
              if (tape && montres[actif]) choisir(montres[actif])
            } else if (e.key === 'Escape' && (tape || ouverte)) {
              e.preventDefault()
              e.stopPropagation()
              if (tape) setRequete('')
              else { focusVoulu.current = 'bouton'; setOuverte(false) }
            }
          }}
        />
        {(tape || ouverte) && (
          <button
            type="button" aria-label={tape ? 'Effacer la recherche' : 'Annuler'}
            onClick={() => {
              if (tape) { setRequete(''); champ.current?.focus() }
              else { focusVoulu.current = 'bouton'; setOuverte(false) }
            }}
            className="cs-cible absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--cs-mist)] hover:text-[var(--cs-navy)]"
          >
            <XIcon size={15} strokeWidth={2.1} aria-hidden="true" />
          </button>
        )}
      </div>

      <ul id={idListe} role="listbox" aria-label="Clients trouvés" className={montres.length > 0 && tape ? 'mt-1.5 overflow-hidden rounded-[11px] border border-[var(--cs-line)] bg-white py-1' : undefined}>
        {tape && montres.map((c, i) => (
          <li
            key={c.id} id={`${idListe}-${i}`} role="option" aria-selected={i === actif}
            onClick={() => choisir(c)} onMouseMove={() => { if (i !== actif) setChoix(i) }}
            className="flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-[13.5px] pointer-coarse:py-3"
            style={{ backgroundColor: i === actif ? 'var(--cs-ivory)' : undefined }}
          >
            <span className="min-w-0 font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{c.nom}</span>
            {c.detail && <span className="cs-hint shrink-0">{c.detail}</span>}
          </li>
        ))}
      </ul>
      <p className="cs-hint mt-1.5" role="status">
        {!tape
          ? desactive ? '' : clients.length === 0 ? 'Aucun autre client pour l’instant.' : `${clients.length} client${clients.length > 1 ? 's' : ''} : les premières lettres suffisent.`
          : trouves.length === 0
            ? 'Aucun client à ce nom.'
            : trouves.length > MAX_RESULTATS
              ? `${trouves.length} clients trouvés : précisez le nom pour voir les autres.`
              : `${trouves.length} client${trouves.length > 1 ? 's' : ''} trouvé${trouves.length > 1 ? 's' : ''}.`}
      </p>
    </div>
  )
}
