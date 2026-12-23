'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { AtSignIcon, HardHatIcon, SendHorizontalIcon } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import {
  MAX_COMMENTAIRE, MODELE_POINT_CHANTIER, comptesProposes, contenuAvecJetons, insererMention, mentionEnCours,
  type CompteMention,
} from '@/lib/data/mentions'
import { lireBrouillon, useBrouillon, type Brouillon } from '@/lib/hooks/brouillon'

// Saisie d'un commentaire du fil (v2, sprint 3, spécification section 4) : texte brut, liens rendus cliquables
// à l'affichage, mentions par « @ » (liste des comptes actifs, sans soi), bouton « Point chantier » qui
// préremplit Avancement, Observations et Avis du client. Le brouillon est gardé sur l'appareil (par opération ou
// par client) et n'est effacé qu'une fois le commentaire enregistré par la base. Ctrl ou ⌘ + Entrée publie.
// La liste des mentions s'ouvre au-dessus du champ : le clavier du téléphone occupe le bas de l'écran.

interface Props {
  /** Brouillon gardé sur l'appareil ; null pour la modification d'un commentaire (pas de brouillon). */
  cleBrouillon: string | null
  comptes: CompteMention[]
  moi: string | null
  valeurInitiale?: string
  /** Texte saisi (« @Nom » compris) ; rend vrai si la base l'a enregistré. */
  onEnvoyer: (texte: string) => Promise<boolean>
  onAnnuler?: () => void
  pointChantier?: boolean
  libelleEnvoyer?: string
  placeholder?: string
  autoFocus?: boolean
}

/** Après un envoi réussi, une saisie neuve (son brouillon repart de zéro). */
export default function CompositeurCommentaire(props: Props) {
  const [generation, setGeneration] = useState(0)
  return <Saisie key={generation} {...props} onTermine={() => setGeneration((g) => g + 1)} />
}

function Saisie({
  cleBrouillon, comptes, moi, valeurInitiale = '', onEnvoyer, onAnnuler, pointChantier = false, libelleEnvoyer = 'Publier',
  placeholder = 'Écrire un commentaire, @ pour mentionner quelqu’un', autoFocus = false, onTermine,
}: Props & { onTermine: () => void }) {
  const [reprise] = useState<Brouillon<string> | null>(() => (cleBrouillon ? lireBrouillon<string>(cleBrouillon) : null))
  const [texte, setTexte] = useState(() => reprise?.valeurs ?? valeurInitiale)
  const [curseur, setCurseur] = useState(0)
  const [choix, setChoix] = useState(0)
  const [fermee, setFermee] = useState<number | null>(null)   // « @ » dont la liste a été fermée (Échap)
  const [envoi, setEnvoi] = useState(false)
  const curseurVoulu = useRef<number | null>(null)
  const champ = useRef<HTMLTextAreaElement | null>(null)
  const idListe = useId()

  const { effacer } = useBrouillon(cleBrouillon ?? 'commentaire.modification', texte, {
    modifie: cleBrouillon !== null && texte.trim() !== '',
    reprise,
  })

  // Modification d'un commentaire : le curseur part de la fin du texte
  useEffect(() => {
    const el = champ.current
    if (!autoFocus || !el) return
    el.setSelectionRange(el.value.length, el.value.length)
  }, [autoFocus])

  // Curseur posé après une insertion (mention, point chantier), une fois le texte rendu
  useEffect(() => {
    const position = curseurVoulu.current
    if (position === null || !champ.current) return
    curseurVoulu.current = null
    champ.current.focus()
    champ.current.setSelectionRange(position, position)
  }, [texte])

  const enCours = mentionEnCours(texte, curseur)
  const propositions = enCours && enCours.debut !== fermee ? comptesProposes(enCours.recherche, comptes, moi) : []
  const ouverte = propositions.length > 0
  const longueur = contenuAvecJetons(texte, comptes).length
  const trop = longueur > MAX_COMMENTAIRE
  const vide = texte.trim() === ''

  const lireCurseur = (el: HTMLTextAreaElement) => setCurseur(el.selectionStart ?? el.value.length)

  const choisir = (nom: string) => {
    if (!enCours) return
    const r = insererMention(texte, enCours.debut, curseur, nom)
    curseurVoulu.current = r.curseur
    setTexte(r.texte)
    setCurseur(r.curseur)
    setChoix(0)
  }

  const inserer = (morceau: string, placerApres?: string) => {
    const el = champ.current
    const debut = el?.selectionStart ?? texte.length
    const fin = el?.selectionEnd ?? texte.length
    const nouveau = texte.slice(0, debut) + morceau + texte.slice(fin)
    const repere = placerApres ? nouveau.indexOf(placerApres, debut) : -1
    const position = repere >= 0 ? repere + placerApres!.length : debut + morceau.length
    curseurVoulu.current = position
    setTexte(nouveau)
    setCurseur(position)
    setFermee(null)
  }

  const mentionner = () => {
    const el = champ.current
    const debut = el?.selectionStart ?? texte.length
    const avant = texte.slice(0, debut)
    inserer(avant === '' || /\s$/.test(avant) ? '@' : ' @')
  }

  const pointDeChantier = () => {
    const el = champ.current
    const debut = el?.selectionStart ?? texte.length
    const avant = texte.slice(0, debut)
    const separation = avant === '' ? '' : avant.endsWith('\n\n') ? '' : avant.endsWith('\n') ? '\n' : '\n\n'
    inserer(separation + MODELE_POINT_CHANTIER, 'Avancement : ')
  }

  const envoyer = async () => {
    if (vide || trop || envoi) return
    setEnvoi(true)
    const ok = await onEnvoyer(texte)
    setEnvoi(false)
    if (ok) {
      effacer()
      onTermine()
    }
  }

  const surTouche = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (ouverte) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const n = propositions.length
        setChoix((c) => (e.key === 'ArrowDown' ? (c + 1) % n : (c - 1 + n) % n))
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        choisir(propositions[Math.min(choix, propositions.length - 1)].nom)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setFermee(enCours?.debut ?? null)
        return
      }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void envoyer()
    }
    if (e.key === 'Escape' && onAnnuler) onAnnuler()
  }

  return (
    <div className="rounded-[11px] border border-[var(--cs-line)] bg-white transition-[border-color,box-shadow] focus-within:border-[var(--cs-navy)] focus-within:shadow-[0_0_0_3px_rgba(14,34,64,.08)]">
      <div className="flex flex-wrap items-center gap-1 px-2 pt-1.5">
        <button type="button" onClick={mentionner} className="cs-cible inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold hover:bg-[var(--cs-ivory)]" style={{ color: 'var(--cs-mist)' }}>
          <AtSignIcon size={14} aria-hidden="true" /> Mentionner
        </button>
        {pointChantier && (
          <button type="button" onClick={pointDeChantier} className="cs-cible inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold hover:bg-[var(--cs-ivory)]" style={{ color: 'var(--cs-mist)' }}>
            <HardHatIcon size={14} aria-hidden="true" /> Point chantier
          </button>
        )}
      </div>
      <div className="relative">
        {ouverte && (
          <ul
            id={idListe}
            role="listbox"
            aria-label="Personnes à mentionner"
            className="absolute bottom-full left-2 right-2 z-20 mb-1 max-h-56 overflow-y-auto rounded-[10px] bg-white py-1 shadow-lg"
            style={{ border: '1px solid var(--cs-line)' }}
          >
            {propositions.map((p, i) => (
              <li
                key={p.id}
                id={`${idListe}-${i}`}
                role="option"
                aria-selected={i === choix}
                // mousedown : le champ garde le focus (et son curseur) pendant le choix
                onMouseDown={(e) => { e.preventDefault(); choisir(p.nom) }}
                className="flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 pointer-coarse:py-3 text-[13px]"
                style={{ backgroundColor: i === choix ? 'var(--cs-ivory)' : undefined, color: 'var(--cs-ink)' }}
              >
                <span className="font-semibold">@{p.nom}</span>
                {p.nomComplet !== p.nom && <span className="cs-hint truncate">{p.nomComplet}</span>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2 px-2 pb-2 pt-1">
          <Textarea
            ref={champ}
            minRows={2}
            value={texte}
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-label="Commentaire"
            role="combobox"
            aria-expanded={ouverte}
            aria-controls={ouverte ? idListe : undefined}
            aria-activedescendant={ouverte ? `${idListe}-${Math.min(choix, propositions.length - 1)}` : undefined}
            aria-autocomplete="list"
            onChange={(e) => { setTexte(e.target.value); lireCurseur(e.target); setChoix(0) }}
            onSelect={(e) => lireCurseur(e.currentTarget)}
            onKeyDown={surTouche}
            className="min-h-0 min-w-0 flex-1 basis-[18rem] border-0 px-1.5 py-1.5 hover:border-0 focus-visible:shadow-none"
          />
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {onAnnuler && (
              <button type="button" onClick={onAnnuler} className="cs-btn" disabled={envoi}>Annuler</button>
            )}
            <button type="button" onClick={() => void envoyer()} disabled={vide || trop || envoi} className="cs-btn cs-btn-primary">
              <SendHorizontalIcon size={15} aria-hidden="true" />
              {envoi ? 'Envoi…' : libelleEnvoyer}
            </button>
          </div>
        </div>
      </div>
      {longueur > MAX_COMMENTAIRE - 500 && (
        <p className="px-3 pb-2 text-[12px]" style={{ color: trop ? 'var(--cs-neg)' : 'var(--cs-mist)' }} aria-live="polite">
          {longueur.toLocaleString('fr-FR')} / {MAX_COMMENTAIRE.toLocaleString('fr-FR')} caractères
        </p>
      )}
      {reprise && texte === reprise.valeurs && cleBrouillon && (
        <p className="px-3 pb-2 text-[12px]" style={{ color: 'var(--cs-mist)' }}>Brouillon repris : il n’est pas encore publié.</p>
      )}
    </div>
  )
}
