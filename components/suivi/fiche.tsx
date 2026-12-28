'use client'

import { Children, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { PlusIcon } from 'lucide-react'
import { ChampModifiable, PanneauModification } from './edition'
import { LienRetour } from '@/components/layout/retour'

// Ossature commune aux fiches d'une opération et d'un client (lot 2 de la reprise de l'interface, décembre 2026,
// docs/v2/interface) : en-tête avec un seul bouton principal, bandeau de l'essentiel, puis le fil au centre et, à droite,
// les documents (sprint 5) et les infos, en lecture. Un clic sur une info la modifie sur place ; ce qui manque est une
// action en or. Sous 1 120 px (seuil `fiche:`, app/globals.css), le fil, les documents et les infos passent en onglets.
// Importer, ne jamais recopier.

/** Conteneur des deux fiches : même largeur, la page ne saute plus quand on passe de l'une à l'autre. */
export const LARGEUR_FICHE = 'mx-auto max-w-[1220px] px-4 md:px-10'

/** Pendant le chargement : la place de l'en-tête, du bandeau et des deux colonnes. */
export function SqueletteFiche() {
  const bloc = (h: number, classe = '') => <div className={`animate-pulse rounded-xl ${classe}`} style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />
  return (
    <div className={`${LARGEUR_FICHE} py-8`} aria-hidden="true">
      {bloc(64, 'max-w-[420px]')}
      {bloc(190, 'mt-5')}
      <div className="mt-5 grid gap-5 fiche:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[minmax(0,1fr)_368px]">{bloc(320)}{bloc(420, 'max-fiche:hidden')}</div>
    </div>
  )
}

// ─── En-tête ──────────────────────────────────────────────────────────────────

export function EnTeteFiche({ retour, titre, infos, actions, menu }: {
  retour: { href: string; libelle: string }
  titre: ReactNode
  /** Sous le titre : client, ville, chargé… */
  infos: ReactNode
  /** Boutons, à droite du titre (masqués sur téléphone, où la fiche les place sous l'échéance). */
  actions: ReactNode
  /** Menu « … » : avec les boutons, et à côté du titre sur téléphone. */
  menu: ReactNode
}) {
  return (
    <header>
      <div className="max-sm:hidden"><LienRetour href={retour.href} libelle={retour.libelle} /></div>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <div className="flex items-start gap-1 max-sm:-ml-3 max-sm:-mr-1">
            <span className="sm:hidden"><LienRetour href={retour.href} libelle={retour.libelle} icone /></span>
            <h1 className="cs-h1 min-w-0 flex-1 [overflow-wrap:anywhere] max-sm:pt-2 max-sm:text-[21px]">{titre}</h1>
            <span className="shrink-0 empty:hidden sm:hidden">{menu}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]" style={{ color: 'var(--cs-mist)' }}>{infos}</div>
        </div>
        <div className="flex max-w-full flex-wrap gap-2 max-sm:hidden">{actions}</div>
      </div>
    </header>
  )
}

// ─── Bandeau de l'essentiel ───────────────────────────────────────────────────

/** Trois ou quatre cellules côte à côte ; la première, plus large, dit le plus important. `entier` : le bandeau est toute la carte. */
export function Bandeau({ children, entier = false }: { children: ReactNode; entier?: boolean }) {
  const nombre = Children.toArray(children).length
  return (
    <div
      className={`grid gap-px overflow-hidden bg-[var(--cs-line-soft)] sm:grid-cols-2 fiche:[grid-template-columns:var(--colonnes)] ${entier ? '' : 'rounded-b-[13px] border-t border-[var(--cs-line-soft)]'}`}
      style={{ '--colonnes': `${entier ? '1.2fr' : '1.55fr'} repeat(${Math.max(nombre - 1, 1)}, 1fr)` } as CSSProperties}
    >
      {children}
    </div>
  )
}

export function CelluleBandeau({ libelle, valeur, detail, alerte = false, ajout = 'Ajouter', contenu, lectureSeule, largeur, nom, complement, onOuvert }: {
  libelle: string
  /** null : à compléter (« + Ajouter »), ou « Non renseigné » en lecture seule. */
  valeur: ReactNode | null
  detail?: ReactNode
  /** En rouge : dépassé, ou trop proche. */
  alerte?: boolean
  /** Texte de l'action quand la valeur manque. */
  ajout?: string
  /** Éditeur ouvert par un clic ; sans lui, la cellule se lit seulement. */
  contenu?: () => ReactNode
  lectureSeule: boolean
  largeur?: number
  /** Nom de la fenêtre, s'il diffère du libellé affiché. */
  nom?: string
  /** Action en plus, sous la valeur (« Financement obtenu »). */
  complement?: ReactNode
  onOuvert?: (ouvert: boolean) => void
}) {
  const vide = valeur === null
  return (
    <div className="bg-white px-5 py-3 sm:max-fiche:last:odd:col-span-2">
      <ChampModifiable
        fiche bloc libelleVisible libelle={nom ?? libelle} largeur={largeur} lectureSeule={lectureSeule || !contenu} contenu={contenu ?? (() => null)} onOuvert={onOuvert}
        valeur={(
          <span className="block">
            <span className="cs-label block">{libelle}</span>
            {vide ? (
              lectureSeule || !contenu
                ? <span className="mt-0.5 block text-[14px] font-medium" style={{ color: 'var(--cs-mist)' }}>Non renseigné</span>
                : <span className="mt-1 block text-[15px] font-semibold leading-snug" style={{ color: 'var(--cs-gold-ink)' }}>+ {ajout}</span>
            ) : (
              <span className="mt-0.5 block text-[18px] font-bold leading-snug tabular-nums [overflow-wrap:anywhere]" style={{ color: alerte ? 'var(--cs-neg)' : 'var(--cs-navy)' }}>{valeur}</span>
            )}
            {detail && <span className="mt-0.5 block text-[13px] font-medium leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-mist)' }}>{detail}</span>}
          </span>
        )}
      />
      {complement && <div className="mt-1.5">{complement}</div>}
    </div>
  )
}

// ─── Onglets sur petit écran ──────────────────────────────────────────────────

export type OngletFiche = 'taches' | 'fil' | 'documents' | 'infos'

const LIBELLES_ONGLET: Record<OngletFiche, string> = { taches: 'À faire', fil: 'Fil', documents: 'Documents', infos: 'Infos' }

export function OngletsFiche({ onglets, actif, onChange, libelle, aFaire = 0, documents = 0, aCompleter = 0 }: {
  /** Dans l'ordre affiché : la fiche d'une opération commence par « À faire ». */
  onglets: OngletFiche[]
  actif: OngletFiche
  onChange: (o: OngletFiche) => void
  libelle: string
  /** Tâches à faire et documents, sur leur onglet. */
  aFaire?: number
  documents?: number
  /** Nombre d'infos qui manquent, rappelé sur l'onglet Infos (téléphone). */
  aCompleter?: number
}) {
  return (
    <div
      className="flex border-b border-[var(--cs-line)] max-md:-mx-4 fiche:hidden" role="tablist" aria-label={libelle}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        const autre = onglets[(onglets.indexOf(actif) + (e.key === 'ArrowRight' ? 1 : -1) + onglets.length) % onglets.length]
        onChange(autre)
        document.getElementById(`onglet-${autre}`)?.focus()
      }}
    >
      {onglets.map((id) => (
        <button
          key={id} type="button" role="tab" id={`onglet-${id}`} aria-controls={`panneau-${id}`} aria-selected={actif === id} tabIndex={actif === id ? 0 : -1} onClick={() => onChange(id)}
          className={`-mb-px h-11 flex-auto whitespace-nowrap border-b-[3px] px-1.5 text-[14.5px] font-bold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)] ${
            actif === id ? 'border-[var(--cs-gold)] text-[var(--cs-navy)]' : 'border-transparent text-[var(--cs-mist)] hover:text-[var(--cs-navy)]'
          }`}
        >
          {LIBELLES_ONGLET[id]}
          {id === 'taches' && aFaire > 0 && <> <span className="cs-compte">{aFaire}</span></>}
          {id === 'documents' && documents > 0 && <> <span className="cs-compte">{documents}</span></>}
          {id === 'infos' && aCompleter > 0 && (
            <span className="ml-1.5 inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-full px-1 text-[12px] font-bold tabular-nums sm:hidden" style={{ backgroundColor: 'var(--cs-gold)', color: 'var(--cs-navy)' }}>
              {aCompleter}<span className="sr-only"> à compléter</span>
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

/** Les tâches puis le fil à gauche, les documents puis les infos à droite ; un seul des quatre à la fois sur petit écran. */
export function CorpsFiche({ onglet, taches, fil, documents, infos }: { onglet: OngletFiche; taches?: ReactNode; fil: ReactNode; documents: ReactNode; infos: ReactNode }) {
  const aDroite = onglet === 'documents' || onglet === 'infos'
  return (
    <div className="mt-4 grid gap-5 fiche:mt-5 fiche:grid-cols-[minmax(0,1fr)_330px] fiche:items-start xl:grid-cols-[minmax(0,1fr)_368px]">
      <div className={`min-w-0 space-y-5 ${aDroite ? 'max-fiche:hidden' : ''}`}>
        {taches && <div id="panneau-taches" className={onglet === 'taches' ? '' : 'max-fiche:hidden'}>{taches}</div>}
        <div id="panneau-fil" className={`min-w-0 space-y-5 ${onglet === 'fil' ? '' : 'max-fiche:hidden'}`}>{fil}</div>
      </div>
      <div className={`min-w-0 space-y-5 ${aDroite ? '' : 'max-fiche:hidden'}`}>
        <div id="panneau-documents" className={onglet === 'documents' ? '' : 'max-fiche:hidden'}>{documents}</div>
        <div id="panneau-infos" className={onglet === 'infos' ? '' : 'max-fiche:hidden'}>{infos}</div>
      </div>
    </div>
  )
}

// ─── Infos, en lecture ────────────────────────────────────────────────────────

/** Carte des infos : ses sections, séparées d'un trait. */
export function CarteInfos({ children }: { children: ReactNode }) {
  return <div className="cs-card divide-y divide-[var(--cs-line-soft)]">{children}</div>
}

export function SectionInfos({ titre, action, id, className = '', children }: {
  titre: string
  /** « Modifier », à droite du titre. */
  action?: ReactNode
  id: string
  className?: string
  children?: ReactNode
}) {
  return (
    <section className={`px-[18px] py-3.5 ${className}`} aria-labelledby={`infos-${id}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`infos-${id}`} className="cs-h3">{titre}</h2>
        {action}
      </div>
      {children && <div className="mt-1.5">{children}</div>}
    </section>
  )
}

const CLASSE_LIGNE = 'grid grid-cols-[124px_minmax(0,1fr)] gap-x-3 text-[13.5px] leading-snug'
// 44 px au doigt, comme toute cible de l'application
const HAUTEUR_LIGNE = 'py-[5px] pointer-coarse:py-[13px]'

/**
 * Garde à l'écran l'info dont la saisie est ouverte : enregistrée au fil de la frappe, une info qui ne « manque » plus,
 * ou qu'on vient de vider, disparaîtrait de la liste et fermerait la fenêtre sous les doigts.
 * `gardee(cle)` : à montrer même vide ; `suivre(cle)` : à passer en `onOuvert`.
 */
export function useSaisieGardee<T extends string>() {
  const [ouverte, setOuverte] = useState<T | null>(null)
  const suivre = (cle: T) => (o: boolean) => setOuverte((c) => (o ? cle : c === cle ? null : c))
  return { gardee: (cle: T) => ouverte === cle, suivre }
}

/** Une info : son libellé, sa valeur (null : « + Ajouter »), et sa saisie au clic. Sans `contenu`, elle se lit seulement (lien, nom). */
export function LigneInfo({ libelle, nom = libelle, valeur, contenu, lectureSeule = false, largeur, alerte = false, onOuvert, className = '' }: {
  libelle: string
  /** Nom complet, pour la fenêtre de saisie, quand la ligne montre un libellé court. */
  nom?: string
  valeur: ReactNode | null
  contenu?: () => ReactNode
  lectureSeule?: boolean
  largeur?: number
  alerte?: boolean
  onOuvert?: (ouvert: boolean) => void
  className?: string
}) {
  const modifiable = !!contenu && !lectureSeule
  const interieur = (
    <span className={CLASSE_LIGNE}>
      <span style={{ color: 'var(--cs-mist)' }}>{libelle}</span>
      {valeur === null ? (
        <span className="font-semibold" style={{ color: modifiable ? 'var(--cs-gold-ink)' : 'var(--cs-mist)' }}>{modifiable ? '+ Ajouter' : 'Non renseigné'}</span>
      ) : (
        // Au doigt, le crayon reste visible au bout de la ligne : la valeur ne passe pas dessous
        <span className={`font-semibold [overflow-wrap:anywhere] ${modifiable ? 'pointer-coarse:pr-6' : ''}`} style={{ color: alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>{valeur}</span>
      )}
    </span>
  )
  if (!modifiable) return <div className={`${HAUTEUR_LIGNE} ${className}`}>{interieur}</div>
  return (
    <ChampModifiable
      fiche bloc crayon={valeur !== null} libelleVisible libelle={nom} largeur={largeur} valeur={interieur} contenu={contenu} onOuvert={onOuvert}
      className={`!my-0 ${HAUTEUR_LIGNE} ${className}`}
    />
  )
}

/** Texte d'une action en or : « + Budget ». */
export const TexteAjout = ({ children }: { children: ReactNode }) => (
  <>
    <PlusIcon size={14} strokeWidth={2.4} className="shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </>
)

/** « + Autre personne », « + Budget » : ce qui manque, saisi sur place. */
export function Ajouter({ libelle, texte, contenu, largeur, onOuvert, className = '' }: {
  /** Nom de la fenêtre. */
  libelle: string
  /** Texte du bouton, s'il diffère. */
  texte?: ReactNode
  contenu: () => ReactNode
  largeur?: number
  onOuvert?: (ouvert: boolean) => void
  className?: string
}) {
  return (
    <ChampModifiable
      fiche libelleVisible apparence={`cs-ajout ${className}`} libelle={libelle} largeur={largeur} onOuvert={onOuvert}
      valeur={<TexteAjout>{texte ?? libelle}</TexteAjout>} contenu={contenu}
    />
  )
}

/** « + Nouvelle fiche » : un autre écran de l'application. */
export function LienAjout({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="cs-ajout"><TexteAjout>{children}</TexteAjout></Link>
}

/** « + … » qui ouvre un panneau ou une feuille de la page plutôt qu'une saisie sur place. */
export function BoutonAjout({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-haspopup="dialog" className="cs-ajout" onClick={onClick}><TexteAjout>{children}</TexteAjout></button>
}

/** « Modifier », à droite du titre d'une section : ouvre son panneau. En gris, l'or est gardé pour ce qui manque. */
export function BoutonSection({ titre, libelle = 'Modifier', onClick }: { titre: string; libelle?: string; onClick: () => void }) {
  return (
    <button
      type="button" aria-haspopup="dialog" aria-label={`${libelle} : ${titre}`} onClick={onClick}
      className="cs-ajout shrink-0 !text-[var(--cs-mist)] hover:!bg-[var(--cs-ivory)] hover:!text-[var(--cs-navy)]"
    >
      {libelle}
    </button>
  )
}

/** Contenu d'un panneau de plusieurs infos (« Tout modifier »). */
export interface DefinitionPanneau {
  titre: string
  description?: ReactNode
  contenu: () => ReactNode
}

/**
 * Panneaux d'une colonne d'infos, un seul ouvert à la fois. Tenus par la colonne et non par leur bouton : ajouter un
 * premier lien fait disparaître « + Lien », pas la fenêtre où on le colle.
 */
export function PanneauxInfos<T extends string>({ ouvert, onFermer, panneaux }: { ouvert: T | null; onFermer: () => void; panneaux: Record<T, DefinitionPanneau> }) {
  const p = ouvert ? panneaux[ouvert] : null
  return (
    <PanneauModification ouvert={!!p} onOuvert={(o) => { if (!o) onFermer() }} titre={p?.titre ?? ''} description={p?.description}>
      {p?.contenu()}
    </PanneauModification>
  )
}
