'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { PlusIcon, SearchIcon, XIcon } from 'lucide-react'
import { decritPar, styleErreur } from '@/components/clients/champs'
import { Nom } from '@/components/ui/nom'

// Choix d'un élément par son nom (lot 2 de la reprise de l'interface, décembre 2026) : on tape quelques lettres au lieu de
// parcourir une liste de près de deux cents lignes. Un client (components/clients/ChoixClient.tsx), le dossier d'une tâche
// (components/taches/NouvelleTache.tsx). Les résultats s'affichent sous le champ, dans la page (et non par-dessus) : même
// rendu dans un formulaire, une fenêtre ou une feuille, et rien ne bouge en quittant le champ. Flèches et Entrée au
// clavier. Importer, ne jamais recopier.

const MAX_RESULTATS = 6

export interface Propose {
  id: string
  nom: string
  /** À droite du nom, pour distinguer deux homonymes (chargé d'un client, client d'une opération). */
  detail?: string | null
}

/** Ce que le champ dit de ce qu'il propose. */
export interface TextesChoix {
  /** « Tapez le nom du client ». */
  invite: string
  chargement: string
  /** Rien à proposer. */
  vide: string
  /** « 168 clients ». */
  nombre: (n: number) => string
  aucun: string
  /** Nom de la liste, pour les lecteurs d'écran. */
  liste: string
  /** « Changer de client ». */
  changer: string
  /** « Créer le client « Dupont » », avec `onCreer`. */
  creer?: (nom: string) => string
}

export function ChoixParNom<T extends Propose>({ id, valeur, elements, chercher, textes, onChange, onCreer, erreur, aide, facultatif = false, desactive = false, autoFocus = false }: {
  id: string
  /** Identifiant de l'élément choisi ; vide : aucun. */
  valeur: string
  elements: T[]
  /** Éléments qui répondent à ce qui est tapé, les meilleurs d'abord. */
  chercher: (elements: T[], requete: string) => T[]
  textes: TextesChoix
  onChange: (id: string) => void
  /** Propose de créer ce qui est tapé, sous les résultats : un nom proche existe peut-être déjà. */
  onCreer?: (nom: string) => void
  erreur?: string | null
  aide?: string | null
  /** Un bouton « Retirer » vide le choix. */
  facultatif?: boolean
  desactive?: boolean
  autoFocus?: boolean
}) {
  const [requete, setRequete] = useState('')
  const [choix, setChoix] = useState(0)
  // « Changer » rouvre la recherche sans perdre l'élément choisi tant qu'un autre ne l'a pas remplacé
  const [ouverte, setOuverte] = useState(false)
  const champ = useRef<HTMLInputElement | null>(null)
  const bouton = useRef<HTMLButtonElement | null>(null)
  const focusVoulu = useRef<'champ' | 'bouton' | null>(null)
  const choisi = elements.find((c) => c.id === valeur) ?? null
  const recherche = ouverte || !choisi
  const trouves = useMemo(() => chercher(elements, requete), [chercher, elements, requete])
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

  const choisir = (c: Propose) => {
    focusVoulu.current = 'bouton'
    setRequete('')
    setChoix(0)
    setOuverte(false)
    onChange(c.id)
  }

  if (!recherche && choisi) {
    return (
      <div className="flex min-h-[42px] items-center gap-2 rounded-[9px] border border-[var(--cs-line)] bg-white pl-3 pr-1.5 pointer-coarse:min-h-12" style={styleErreur(erreur)}>
        <span className="min-w-0 flex-1 py-1 text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}><Nom>{choisi.nom}</Nom></span>
        <button
          ref={bouton} id={id} type="button" className="cs-btn !h-[30px] shrink-0 px-2.5" disabled={desactive} aria-label={`${textes.changer} : ${choisi.nom}`}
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
          placeholder={desactive ? textes.chargement : textes.invite} autoFocus={autoFocus}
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

      <ul id={idListe} role="listbox" aria-label={textes.liste} className={montres.length > 0 && tape ? 'mt-1.5 overflow-hidden rounded-[11px] border border-[var(--cs-line)] bg-white py-1' : undefined}>
        {tape && montres.map((c, i) => (
          <li
            key={c.id} id={`${idListe}-${i}`} role="option" aria-selected={i === actif}
            onClick={() => choisir(c)} onMouseMove={() => { if (i !== actif) setChoix(i) }}
            className="flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-[13.5px] pointer-coarse:py-3"
            style={{ backgroundColor: i === actif ? 'var(--cs-ivory)' : undefined }}
          >
            <span className="min-w-0 font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}><Nom>{c.nom}</Nom></span>
            {c.detail && <span className="cs-hint shrink-0">{c.detail}</span>}
          </li>
        ))}
      </ul>
      <p className="cs-hint mt-1.5" role="status">
        {!tape
          ? desactive ? '' : elements.length === 0 ? textes.vide : `${textes.nombre(elements.length)} : les premières lettres suffisent.`
          : trouves.length === 0
            ? textes.aucun
            : trouves.length > MAX_RESULTATS
              ? `${textes.nombre(trouves.length)} trouvés : précisez pour voir les autres.`
              : `${textes.nombre(trouves.length)} trouvé${trouves.length > 1 ? 's' : ''}.`}
      </p>
      {tape && onCreer && textes.creer && (
        <button type="button" className="cs-ajout mt-1.5 text-left" onClick={() => onCreer(requete.trim())}>
          <PlusIcon size={14} strokeWidth={2.4} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{textes.creer(requete.trim())}</span>
        </button>
      )}
    </div>
  )
}
