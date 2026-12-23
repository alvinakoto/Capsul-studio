'use client'

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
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
// Au repos, une ligne : le texte et ses boutons côte à côte, le fil commence plus haut. Dès qu'on y écrit, le texte
// prend toute la largeur et les actions passent en dessous ; la saisie ne se referme qu'une fois publiée (se refermer en
// quittant le champ ferait remonter la page sous le clic suivant). La liste des mentions s'ouvre quand on tape (jamais
// seule, en ouvrant ou en parcourant un texte), juste au-dessus de la ligne du curseur : le clavier du téléphone occupe
// le bas de l'écran.

interface Props {
  /** Brouillon gardé sur l'appareil ; null pour la modification d'un commentaire (pas de brouillon). */
  cleBrouillon: string | null
  comptes: CompteMention[]
  moi: string | null
  valeurInitiale?: string
  /** Début déjà écrit (« @Alvin » dans une réponse) : seul, il ne s'envoie pas et n'est pas un brouillon. */
  amorce?: string
  /** Texte saisi (« @Nom » compris) ; rend vrai si la base l'a enregistré. */
  onEnvoyer: (texte: string) => Promise<boolean>
  onAnnuler?: () => void
  pointChantier?: boolean
  libelleEnvoyer?: string
  /** Ce qui s'écrit ici (« Écrire un commentaire ») ; « , @ pour mentionner » suit quand la place le permet. */
  placeholder?: string
  autoFocus?: boolean
}

/** Boutons d'aide à la saisie, à gauche de la barre. */
const OUTIL =
  'inline-flex h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-[9px] px-2 text-[13px] font-semibold text-[var(--cs-mist)] ' +
  'transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)] ' +
  'pointer-coarse:h-11 pointer-coarse:min-w-11'

/** Position de la ligne du curseur dans le champ : le texte qui précède est remis en page dans une copie invisible. */
function ligneDuCurseur(el: HTMLTextAreaElement, curseur: number): { haut: number; ligne: number } {
  const style = getComputedStyle(el)
  const copie = document.createElement('div')
  for (const p of ['font', 'letterSpacing', 'lineHeight', 'padding', 'border', 'boxSizing', 'tabSize'] as const) copie.style[p] = style[p]
  Object.assign(copie.style, {
    position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', width: `${el.offsetWidth}px`,
    whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  })
  copie.textContent = el.value.slice(0, curseur)
  const repere = document.createElement('span')
  repere.textContent = '\u200b'
  copie.appendChild(repere)
  document.body.appendChild(copie)
  const mesure = { haut: repere.offsetTop, ligne: repere.offsetHeight }
  copie.remove()
  return mesure
}

/**
 * L'invite la plus longue qui tient sur une ligne, mesurée avec la police du champ à chaque changement de largeur : au
 * repos, la saisie partage sa ligne avec ses boutons, et une invite coupée au milieu d'un mot se lit mal.
 */
function useInvite(champ: RefObject<HTMLTextAreaElement | null>, invite: string): string {
  const textes = useMemo(() => [`${invite}, @ pour mentionner`, `${invite}…`, 'Commenter…'], [invite])
  const [choix, setChoix] = useState(0)
  useLayoutEffect(() => {
    const el = champ.current
    const mesure = document.createElement('canvas').getContext('2d')
    if (!el || !mesure) return
    const observateur = new ResizeObserver(() => {
      const style = getComputedStyle(el)
      const place = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      if (place <= 0) return   // onglet masqué
      mesure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      const tient = textes.findIndex((t) => mesure.measureText(t).width <= place)
      setChoix(tient < 0 ? textes.length - 1 : tient)
    })
    observateur.observe(el)
    return () => observateur.disconnect()
  }, [champ, textes])
  return textes[choix]
}

/** Après un envoi réussi, une saisie neuve (son brouillon repart de zéro). */
export default function CompositeurCommentaire(props: Props) {
  const [generation, setGeneration] = useState(0)
  return <Saisie key={generation} {...props} onTermine={() => setGeneration((g) => g + 1)} />
}

function Saisie({
  cleBrouillon, comptes, moi, valeurInitiale = '', amorce = '', onEnvoyer, onAnnuler, pointChantier = false, libelleEnvoyer = 'Publier',
  placeholder = 'Écrire un commentaire', autoFocus = false, onTermine,
}: Props & { onTermine: () => void }) {
  const [reprise] = useState<Brouillon<string> | null>(() => (cleBrouillon ? lireBrouillon<string>(cleBrouillon) : null))
  const [texte, setTexte] = useState(() => reprise?.valeurs ?? (valeurInitiale || amorce))
  const [curseur, setCurseur] = useState(0)
  const [choix, setChoix] = useState(0)
  const [fermee, setFermee] = useState<number | null>(null)   // « @ » dont la liste a été fermée (Échap)
  const [frappe, setFrappe] = useState(false)                 // liste demandée : on vient de taper, ou « @ » touché
  const [envoi, setEnvoi] = useState(false)
  const [touchee, setTouchee] = useState(false)               // on y a écrit ou on s'y est placé : elle reste ouverte
  const curseurVoulu = useRef<number | null>(null)
  const champ = useRef<HTMLTextAreaElement | null>(null)
  const invite = useInvite(champ, placeholder)
  const liste = useRef<HTMLUListElement | null>(null)
  const idListe = useId()

  const vide = texte.trim() === '' || texte.trim() === amorce.trim()
  const { effacer } = useBrouillon(cleBrouillon ?? 'commentaire.modification', texte, {
    modifie: cleBrouillon !== null && !vide,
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
  const propositions = frappe && enCours && enCours.debut !== fermee ? comptesProposes(enCours.recherche, comptes, moi) : []
  const ouverte = propositions.length > 0
  const longueur = contenuAvecJetons(texte, comptes).length
  const trop = longueur > MAX_COMMENTAIRE
  const repliee = !touchee && vide && !onAnnuler

  const lireCurseur = (el: HTMLTextAreaElement) => setCurseur(el.selectionStart ?? el.value.length)

  // Liste posée contre la ligne du curseur : au-dessus, ou en dessous quand la place manque en haut
  useLayoutEffect(() => {
    const el = champ.current
    const ul = liste.current
    if (!ouverte || !el || !ul) return
    const { haut, ligne } = ligneDuCurseur(el, curseur)
    const surEcran = el.getBoundingClientRect().top + haut
    const hauteurEcran = window.visualViewport?.height ?? window.innerHeight
    const dessous = surEcran < ul.offsetHeight + 12 && hauteurEcran - surEcran - ligne > surEcran
    ul.style.top = dessous ? `${el.offsetTop + haut + ligne + 4}px` : 'auto'
    ul.style.bottom = dessous ? 'auto' : `calc(100% - ${el.offsetTop + haut - 4}px)`
  }, [ouverte, curseur, texte, propositions.length])

  const choisir = (nom: string) => {
    if (!enCours) return
    const r = insererMention(texte, enCours.debut, curseur, nom)
    curseurVoulu.current = r.curseur
    setTexte(r.texte)
    setCurseur(r.curseur)
    setChoix(0)
    setFrappe(false)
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
    setFrappe(true)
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
    // Publier passe avant la liste : un message qui finit par une mention se publie aussi au clavier
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void envoyer()
      return
    }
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
    if (e.key === 'Escape' && onAnnuler) onAnnuler()
  }

  return (
    <div className="flex flex-wrap items-center rounded-[11px] border border-[var(--cs-line)] bg-white transition-[border-color,box-shadow] focus-within:border-[var(--cs-navy)] focus-within:shadow-[0_0_0_3px_rgba(14,34,64,.08)]">
      <div className={`relative min-w-0 ${repliee ? 'flex-1 py-0.5 pl-2' : 'basis-full px-2 pt-1.5'}`}>
        {ouverte && (
          <ul
            ref={liste}
            id={idListe}
            role="listbox"
            aria-label="Personnes à mentionner"
            className="absolute left-2 z-20 max-h-56 w-[min(260px,calc(100%-16px))] overflow-y-auto rounded-[10px] bg-white py-1 shadow-lg"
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
        <Textarea
          ref={champ}
          minRows={repliee ? 1 : 2}
          // Sur une ligne, l'invite ne passe pas à la suivante quand la place manque
          wrap={repliee ? 'off' : undefined}
          value={texte}
          autoFocus={autoFocus}
          placeholder={invite}
          aria-label="Commentaire"
          onFocus={() => setTouchee(true)}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-controls={ouverte ? idListe : undefined}
          aria-activedescendant={ouverte ? `${idListe}-${Math.min(choix, propositions.length - 1)}` : undefined}
          onChange={(e) => { setTexte(e.target.value); lireCurseur(e.target); setChoix(0); setFrappe(true) }}
          onSelect={(e) => lireCurseur(e.currentTarget)}
          onBlur={() => setFrappe(false)}
          onKeyDown={surTouche}
          className={`min-h-0 border-0 px-1.5 py-1.5 hover:border-0 focus-visible:shadow-none ${repliee ? 'pointer-coarse:py-2.5' : ''}`}
        />
      </div>
      <p className="sr-only" role="status">
        {ouverte && `${propositions.length} personne${propositions.length > 1 ? 's' : ''} : flèches pour choisir, Entrée pour mentionner.`}
      </p>
      <div className={`flex flex-wrap items-center gap-1 ${repliee ? 'p-1.5 max-sm:gap-0' : 'basis-full px-2 pb-2 pt-1'}`}>
        <button type="button" onClick={mentionner} aria-label="Mentionner quelqu’un" title="Mentionner quelqu’un" className={`${OUTIL} ${repliee ? 'sm:hidden' : ''}`}>
          <AtSignIcon size={16} aria-hidden="true" />
        </button>
        {pointChantier && (
          <button type="button" onClick={pointDeChantier} aria-label="Point chantier" title="Point chantier" className={`${OUTIL} ${repliee ? 'max-sm:order-first' : ''}`}>
            <HardHatIcon size={16} aria-hidden="true" /> <span className={repliee ? 'max-sm:hidden' : undefined}>Point chantier</span>
          </button>
        )}
        <div className={`ml-auto flex items-center gap-1.5 ${repliee ? 'max-sm:hidden' : ''}`}>
          {onAnnuler && (
            <button type="button" onClick={onAnnuler} className="cs-btn" disabled={envoi}>Annuler</button>
          )}
          <button type="button" onClick={() => void envoyer()} disabled={vide || trop || envoi} className="cs-btn cs-btn-primary">
            <SendHorizontalIcon size={15} aria-hidden="true" />
            {envoi ? 'Envoi…' : libelleEnvoyer}
          </button>
        </div>
      </div>
      {longueur > MAX_COMMENTAIRE - 500 && (
        <p className="basis-full px-3 pb-2 text-[13px]" style={{ color: trop ? 'var(--cs-neg)' : 'var(--cs-mist)' }} aria-live="polite">
          {longueur.toLocaleString('fr-FR')} / {MAX_COMMENTAIRE.toLocaleString('fr-FR')} caractères
        </p>
      )}
      {reprise && texte === reprise.valeurs && cleBrouillon && (
        <p className="basis-full px-3 pb-2 text-[13px]" style={{ color: 'var(--cs-mist)' }}>Brouillon repris : il n’est pas encore publié.</p>
      )}
    </div>
  )
}
