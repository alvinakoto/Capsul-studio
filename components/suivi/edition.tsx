'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Popover } from 'radix-ui'
import { ArrowUpRightIcon, LockIcon, PencilIcon } from 'lucide-react'
import { EtatBloc, useInscriptions, type Inscrire } from './blocs'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { useEcran } from '@/components/ui/tableau'
import type { StatutEnregistrement } from '@/lib/hooks/enregistrementAuto'

// Modification rapide des listes (Clients, Opérations ; docs/v2/modification-rapide) :
// une info d'une carte ou d'une ligne se modifie sur place, sans ouvrir la fiche.
// - À partir de 640 px : un clic ouvre une fenêtre ancrée au champ (ChampModifiable).
// - En dessous : un appui ouvre le panneau du bas de la carte, placé sur ce champ
//   (PanneauModification), qui réunit toutes les infos de la carte.
// Chaque éditeur s'enregistre seul (useBloc, comme les blocs des fiches) et
// s'inscrit auprès de sa fenêtre ou de son panneau : fermer enregistre d'abord ce
// qui reste en attente, et une écriture en échec garde la fenêtre ouverte avec son
// message. Importer, ne jamais recopier.

export type ModeEdition = 'fenetre' | 'panneau'

interface ContexteEdition {
  mode: ModeEdition
  inscrire: Inscrire
  /** Vide ce qui attend d'être enregistré dans cette fenêtre ou ce panneau ; vrai si tout est parti. */
  toutEnregistrer: () => Promise<boolean>
  /** Enregistre ce qui reste, puis ferme la fenêtre ou le panneau. */
  fermer: () => Promise<boolean>
}

const Contexte = createContext<ContexteEdition | null>(null)

export function useEdition(): ContexteEdition {
  const c = useContext(Contexte)
  if (!c) throw new Error('Éditeur rendu hors d’une fenêtre ou d’un panneau de modification')
  return c
}

/**
 * Choix unique (statut, motif) dans une fenêtre : elle se ferme une fois le choix enregistré. Appeler ce hook
 * APRÈS useBloc : son effet passe après celui qui met à jour la valeur à enregistrer, sinon la fenêtre
 * enregistrerait l'ancienne. Dans le panneau, rien ne se ferme.
 */
export function useFermetureApresChoix(valeur: unknown): () => void {
  const { mode, fermer } = useEdition()
  const demande = useRef(false)
  useEffect(() => {
    if (!demande.current) return
    demande.current = false
    void fermer()
  }, [valeur, fermer])
  return useCallback(() => { if (mode === 'fenetre') demande.current = true }, [mode])
}

/** Vrai à partir de 640 px : les champs s'ouvrent en fenêtre ancrée ; en dessous, dans le panneau du bas. */
export function useFenetres(): boolean {
  return useEcran('(min-width: 40rem)')
}

/** Fermeture précédée d'un enregistrement (une seule à la fois) ; la fenêtre reste ouverte si une écriture échoue. */
function useFermeture(toutEnregistrer: () => Promise<boolean>, fermerVraiment: () => void) {
  const enCours = useRef<Promise<boolean> | null>(null)
  return useCallback(() => {
    if (!enCours.current) {
      enCours.current = toutEnregistrer().then((ok) => {
        if (ok) fermerVraiment()
        return ok
      }).finally(() => { enCours.current = null })
    }
    return enCours.current
  }, [toutEnregistrer, fermerVraiment])
}

/**
 * Une info d'une carte ou d'une ligne, modifiable sur place. Sans droit de
 * modification, la valeur seule. Sur petit écran, `surPetitEcran` ouvre le
 * panneau de la carte (sans lui, la fenêtre s'ouvre aussi sur petit écran).
 */
export function ChampModifiable({ libelle, valeur, contenu, surPetitEcran, onOuvert, lectureSeule = false, largeur = 340, bloc = false, className = '' }: {
  /** « Statut », « Chargé »… : annoncé avec la valeur, et nom de la fenêtre. */
  libelle: string
  /** Ce qu'affiche la carte ou la cellule. */
  valeur: ReactNode
  /** L'éditeur, rendu à l'ouverture seulement. */
  contenu: () => ReactNode
  surPetitEcran?: () => void
  /** Ouverture et fermeture de la fenêtre : la page garde l'élément affiché pendant qu'on le modifie. */
  onOuvert?: (ouvert: boolean) => void
  lectureSeule?: boolean
  /** Largeur de la fenêtre, en px (bornée par l'écran). */
  largeur?: number
  /** Toute la largeur disponible (ligne d'une carte, cellule) plutôt que la largeur du texte. */
  bloc?: boolean
  className?: string
}) {
  const fenetres = useFenetres()
  const [ouvert, setOuvertLocal] = useState(false)
  const signaler = useRef(onOuvert)
  useEffect(() => { signaler.current = onOuvert }, [onOuvert])
  const setOuvert = useCallback((o: boolean) => { setOuvertLocal(o); signaler.current?.(o) }, [])
  // Passé en lecture seule fenêtre ouverte (client confié à un collègue) : la fenêtre se ferme pour de bon
  const [lectureAvant, setLectureAvant] = useState(lectureSeule)
  if (lectureSeule !== lectureAvant) {
    setLectureAvant(lectureSeule)
    if (lectureSeule && ouvert) setOuvertLocal(false)
  }
  // Démonté ou passé en lecture seule fenêtre ouverte : la page ne garde plus l'élément affiché malgré les filtres.
  // L'effet de la lecture seule passe avant celui qui recopie `ouvert` : il lit encore l'état d'avant.
  const ouvertRef = useRef(false)
  useEffect(() => {
    if (lectureSeule && ouvertRef.current) {
      ouvertRef.current = false
      signaler.current?.(false)
    }
  }, [lectureSeule])
  useEffect(() => { ouvertRef.current = ouvert }, [ouvert])
  useEffect(() => () => { if (ouvertRef.current) signaler.current?.(false) }, [])
  const { inscrire, toutEnregistrer } = useInscriptions()
  const fermerVraiment = useCallback(() => setOuvert(false), [setOuvert])
  const fermer = useFermeture(toutEnregistrer, fermerVraiment)
  const classes = `cs-modifiable ${bloc ? 'cs-modifiable-bloc' : ''} ${className}`

  if (lectureSeule) return <span className={`min-w-0 ${className}`}>{valeur}</span>

  const interieur = (
    <>
      <span className="sr-only">{libelle} : </span>
      <span className="min-w-0">{valeur}</span>
      {/* Crayon sur les lignes pleine largeur seulement : sur un mot ou une pastille, sa place (même invisible)
          décalerait le texte qui suit */}
      {bloc && <PencilIcon size={12} strokeWidth={2.2} className="cs-modifiable-icone" aria-hidden="true" />}
      <span className="sr-only">, modifier</span>
    </>
  )

  if (!fenetres && surPetitEcran) {
    return <button type="button" className={classes} aria-haspopup="dialog" onClick={surPetitEcran}>{interieur}</button>
  }

  return (
    <Popover.Root open={ouvert} onOpenChange={(o) => { if (o) setOuvert(true); else void fermer() }}>
      <Popover.Trigger asChild>
        <button type="button" className={classes}>{interieur}</button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={libelle}
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="cs-fenetre duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-[0.98] data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none"
          style={{ width: `min(${largeur}px, calc(100vw - 24px))` }}
          onKeyDown={(e) => {
            // Entrée dans un champ d'une ligne : la saisie est finie (comme une cellule de tableur)
            const cible = e.target as HTMLElement
            if (e.key === 'Enter' && !e.defaultPrevented && cible.tagName === 'INPUT') {
              e.preventDefault()
              void fermer()
            }
          }}
        >
          <Contexte.Provider value={{ mode: 'fenetre', inscrire, toutEnregistrer, fermer }}>
            {contenu()}
          </Contexte.Provider>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** En-tête d'un éditeur : son nom, une aide, et l'état de son enregistrement. */
export function EnteteEditeur({ titre, aide, statut, aCorriger = false, onReessayer }: {
  titre: string
  aide?: ReactNode
  statut?: StatutEnregistrement
  aCorriger?: boolean
  onReessayer?: () => void
}) {
  const { mode } = useEdition()
  return (
    <div className="mb-3 flex items-start justify-between gap-x-3 gap-y-1">
      <div className="min-w-0">
        <p className={mode === 'panneau' ? 'cs-h3' : 'cs-label'}>{titre}</p>
        {aide && <p className="cs-hint mt-0.5">{aide}</p>}
      </div>
      {statut && (
        <div className="flex min-h-[18px] shrink-0 items-center">
          <EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={false} onReessayer={() => onReessayer?.()} />
        </div>
      )}
    </div>
  )
}

const CLASSE_ICONE_TITRE =
  'cs-cible inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--cs-navy)]'

/**
 * Titre d'une carte ou d'une ligne : le lien vers la fiche, puis le crayon qui ouvre le panneau de toutes
 * ses infos, ou le cadenas de la lecture seule. Côte à côte : le crayon suit un titre d'une ligne, et se
 * place en haut à droite d'un titre plus long. Il ne part jamais seul à la ligne (un crayon en ligne après
 * le texte le faisait, Chrome coupant avant lui même avec un gluon de mots).
 */
export function TitreModifiable({ href, titre, balise: Balise = 'h2', modifiable, libellePanneau, onPanneau, raisonLecture, actionLecture }: {
  href: string
  titre: string
  balise?: 'h2' | 'h3' | 'span'
  modifiable: boolean
  libellePanneau: string
  onPanneau: () => void
  raisonLecture: string
  actionLecture?: ReactNode
}) {
  return (
    <div className="flex min-w-0 items-start gap-0.5">
      <Balise className="cs-h3 min-w-0 pt-[3px] [overflow-wrap:anywhere]">
        <Link href={href} className="hover:underline underline-offset-2" style={{ color: 'var(--cs-navy)' }}>{titre}</Link>
      </Balise>
      {modifiable ? (
        <button type="button" onClick={onPanneau} aria-haspopup="dialog" aria-label={libellePanneau} title={libellePanneau} className={CLASSE_ICONE_TITRE}>
          <PencilIcon size={13} strokeWidth={2.1} aria-hidden="true" />
        </button>
      ) : (
        <CadenasLecture raison={raisonLecture} action={actionLecture} />
      )}
    </div>
  )
}

/** Cadenas d'un élément en lecture seule : un clic dit pourquoi (et propose une action, comme « Rejoindre »). */
export function CadenasLecture({ raison, action }: { raison: string; action?: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label={`Lecture seule. ${raison}`} title="Lecture seule" className={CLASSE_ICONE_TITRE}>
          <LockIcon size={12} strokeWidth={2.1} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label="Lecture seule" align="end" sideOffset={6} collisionPadding={12} className="cs-fenetre" style={{ width: 'min(300px, calc(100vw - 24px))' }}>
          <p className="cs-label">Lecture seule</p>
          <p className="mt-1.5 text-[13px] leading-snug" style={{ color: 'var(--cs-ink)' }}>{raison}</p>
          {action && <div className="mt-3">{action}</div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Section d'un panneau : repérée par `champ` pour que le panneau s'ouvre dessus. */
export function SectionPanneau({ champ, children }: { champ: string; children: ReactNode }) {
  return (
    <section data-champ={champ} tabIndex={-1} className="scroll-mt-3 border-b border-[var(--cs-line-soft)] py-4 outline-none first:pt-1 last:border-b-0">
      {children}
    </section>
  )
}

/**
 * Panneau de toutes les infos d'une carte : en bas de l'écran sur téléphone, au
 * centre au-delà de 640 px (components/ui/feuille.tsx). Il s'ouvre sur `champ`.
 * « Ouvrir la fiche » et « Retour à la liste » enregistrent d'abord ce qui reste (« Terminé » serait
 * ambigu : c'est aussi un statut de client).
 */
export function PanneauModification({ ouvert, onOuvert, titre, description, lienFiche, libelleFiche = 'Ouvrir la fiche', champ, children }: {
  ouvert: boolean
  onOuvert: (o: boolean) => void
  titre: string
  description?: ReactNode
  lienFiche: string
  libelleFiche?: string
  /** Section sur laquelle le panneau s'ouvre (SectionPanneau) ; sans lui, en haut. */
  champ?: string | null
  children: ReactNode
}) {
  const router = useRouter()
  const { inscrire, toutEnregistrer } = useInscriptions()
  const fermerVraiment = useCallback(() => onOuvert(false), [onOuvert])
  const fermer = useFermeture(toutEnregistrer, fermerVraiment)
  const contenu = useRef<HTMLDivElement>(null)

  return (
    <Feuille open={ouvert} onOpenChange={(o) => { if (o) onOuvert(true); else void fermer() }}>
      {ouvert && (
        <FeuilleContenu
          titre={titre}
          description={description}
          surOuverture={(e) => {
            const section = champ ? contenu.current?.querySelector<HTMLElement>(`[data-champ="${champ}"]`) : null
            if (!section) return
            // La section touchée, sans ouvrir le clavier : le focus va sur elle, pas sur son premier champ
            e.preventDefault()
            section.scrollIntoView({ block: 'start' })
            section.focus({ preventScroll: true })
          }}
          pied={(
            <>
              <button
                type="button"
                className="cs-btn cs-btn-lg mr-auto px-4"
                onClick={async () => { if (await toutEnregistrer()) router.push(lienFiche) }}
              >
                {libelleFiche}
                <ArrowUpRightIcon size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" className="cs-btn cs-btn-primary cs-btn-lg px-5" onClick={() => void fermer()}>Retour à la liste</button>
            </>
          )}
        >
          <div ref={contenu}>
            <Contexte.Provider value={{ mode: 'panneau', inscrire, toutEnregistrer, fermer }}>
              {children}
            </Contexte.Provider>
          </div>
        </FeuilleContenu>
      )}
    </Feuille>
  )
}
