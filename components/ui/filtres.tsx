import type { ReactNode } from 'react'
import { ChevronDownIcon, SearchIcon, XIcon } from 'lucide-react'

// Recherche et filtres des listes (Clients, Opérations, Partenaires), les mêmes partout : champ de recherche, onglets
// avec leurs nombres, filtres sur une seule ligne (elle défile sous le doigt), nombre de résultats, « Afficher plus ».
// Importer, ne jamais recopier.

const PUCE =
  'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border text-[13px] font-semibold transition-colors pointer-coarse:min-h-11 '
const PUCE_LIBRE = 'border-[var(--cs-line)] bg-white text-[var(--cs-ink)] hover:border-[var(--cs-mist)] '
const PUCE_CHOISIE = 'border-[var(--cs-navy)] bg-[var(--cs-navy)] text-white '

/** Nombre accolé à une puce de filtre (« Mes clients 4 »). */
export function Nombre({ n }: { n: number }) {
  return <span className="cs-compte">{n}</span>
}

/** Bouton d'un groupe de filtres exclusifs, avec son nombre de résultats s'il est donné. */
export function Filtre({ actif, onClick, libelle, nombre }: { actif: boolean; onClick: () => void; libelle: string; nombre?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={`cs-cible inline-flex items-center gap-1.5 rounded-lg px-[11px] py-1.5 text-[13px] font-semibold transition-colors ${actif ? '' : 'hover:text-[var(--cs-navy)]'}`}
      style={{ backgroundColor: actif ? 'var(--cs-navy)' : 'transparent', color: actif ? '#fff' : 'var(--cs-mist)' }}
    >
      {libelle}
      {nombre !== undefined && <Nombre n={nombre} />}
    </button>
  )
}

/** Recherche d'une liste : loupe, texte, bouton d'effacement. */
export function ChampRecherche({ valeur, onChange, placeholder, libelle, className = '' }: {
  valeur: string
  onChange: (v: string) => void
  placeholder: string
  /** Ce que la recherche couvre, lu par les lecteurs d'écran. */
  libelle: string
  className?: string
}) {
  return (
    <div className={`relative w-full min-w-0 lg:min-w-[190px] lg:max-w-[280px] ${className}`}>
      <SearchIcon size={16} strokeWidth={2} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--cs-mist)' }} aria-hidden="true" />
      <input
        type="search"
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={libelle}
        autoComplete="off"
        className="cs-input pl-10 pr-10 font-medium [&::-webkit-search-cancel-button]:hidden"
        style={{ color: 'var(--cs-ink)', borderRadius: 11 }}
      />
      {valeur && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Effacer la recherche"
          className="cs-cible absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--cs-ivory)]"
          style={{ color: 'var(--cs-mist)' }}
        >
          <XIcon size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export interface OptionFiltre { valeur: string; libelle: string; nombre?: number }

/**
 * Filtre à choix unique, en puce : son nom tant que rien n'est choisi (« Ville »), puis la valeur choisie, en
 * marine. La liste est native (sélecteur du téléphone) ; `toutes` retire le filtre. Sans `toutes`, une valeur est
 * toujours choisie (onglets d'une liste sur petit écran).
 */
export function PuceListe({ id, nom, toutes, valeur, onChange, options }: {
  id: string
  nom: string
  toutes?: string
  valeur: string
  onChange: (v: string) => void
  options: OptionFiltre[]
}) {
  const choisie = options.find((o) => o.valeur === valeur)
  return (
    <span className={`${PUCE} relative pl-3.5 pr-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--cs-navy)] ${choisie && toutes ? PUCE_CHOISIE : PUCE_LIBRE}`}>
      <span aria-hidden="true" className="max-w-[200px] truncate">{choisie ? choisie.libelle : nom}</span>
      {choisie?.nombre !== undefined && !toutes && <span aria-hidden="true"><Nombre n={choisie.nombre} /></span>}
      <ChevronDownIcon size={14} strokeWidth={2.2} className="opacity-70" aria-hidden="true" />
      <label htmlFor={id} className="sr-only">{nom}</label>
      <select
        id={id}
        value={choisie ? valeur : ''}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
      >
        {toutes && <option value="">{toutes}</option>}
        {options.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}{o.nombre !== undefined ? ` (${o.nombre})` : ''}</option>)}
      </select>
    </span>
  )
}

/**
 * Onglets d'une liste avec leurs nombres (« En cours 34 ») : texte souligné à partir de 1 024 px, liste native à
 * côté du titre en dessous, pour laisser la place aux premiers éléments.
 */
export function OngletsListe({ id, libelle, valeur, options, onChange }: {
  id: string
  libelle: string
  valeur: string
  options: (OptionFiltre & { nombre: number })[]
  onChange: (v: string) => void
}) {
  return (
    <>
      <div className="lg:hidden">
        <PuceListe id={id} nom={libelle} valeur={valeur} onChange={onChange} options={options} />
      </div>
      <div className="hidden lg:flex items-center gap-4" role="group" aria-label={libelle}>
        {options.map((o) => {
          const actif = o.valeur === valeur
          return (
            <button
              key={o.valeur}
              type="button"
              aria-pressed={actif}
              onClick={() => onChange(o.valeur)}
              className={`cs-cible inline-flex items-center gap-1.5 border-b-2 pb-1 pt-1.5 text-[14px] font-semibold transition-colors hover:text-[var(--cs-navy)] ${actif ? 'border-[var(--cs-gold)] text-[var(--cs-navy)]' : 'border-transparent text-[var(--cs-mist)]'}`}
            >
              {o.libelle} <Nombre n={o.nombre} />
            </button>
          )
        })}
      </div>
    </>
  )
}

/**
 * En-tête d'une liste sur une ligne : titre, onglets, recherche (elle cède de la place quand l'écran est juste), bascule
 * de vue et création (`actionEtroite` à faux : à partir de 1 400 px seulement). Sous 1 024 px : titre et onglets, puis la recherche ; la bascule n'existe pas et la création est dans la barre du bas (« Nouveau »), sauf
 * `actionMobile` quand le menu ne la propose pas.
 */
export function EnteteListe({ titre, onglets, recherche, vue, action, actionEtroite = true, actionMobile }: {
  titre: string
  onglets?: ReactNode
  recherche?: ReactNode
  vue?: ReactNode
  action?: ReactNode
  actionEtroite?: boolean
  actionMobile?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex w-full min-w-0 items-center justify-between gap-3 lg:w-auto lg:justify-start lg:gap-6">
        <h1 className="cs-h1">{titre}</h1>
        {onglets}
        {actionMobile && <div className="lg:hidden">{actionMobile}</div>}
      </div>
      <div className="flex w-full min-w-0 items-center gap-3 lg:w-auto lg:min-w-auto lg:flex-1 lg:justify-end">
        {recherche}
        {vue}
        {action && <div className={actionEtroite ? 'hidden lg:block' : 'hidden min-[87.5rem]:block'}>{action}</div>}
      </div>
    </header>
  )
}

/**
 * Filtres exclusifs toujours visibles, avec leurs nombres (statuts, catégories) : boutons `Filtre`, à partir de 1 024 px.
 * En dessous, la page les propose dans une PuceListe.
 */
export function Segments({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <div className="hidden lg:flex flex-wrap gap-0.5 p-1 rounded-[11px] bg-white w-fit max-w-full" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label={libelle}>
      {children}
    </div>
  )
}

/** Puce qui ouvre un bloc sous les filtres (« Critères », « Compteurs »), avec le nombre de choix qui y sont faits. */
export function PuceDepliante({ libelle, icone, nombre = 0, ouvert, onClick, bloc }: {
  libelle: string
  icone: ReactNode
  nombre?: number
  ouvert: boolean
  onClick: () => void
  /** id du bloc ouvert. */
  bloc: string
}) {
  return (
    <button type="button" onClick={onClick} aria-expanded={ouvert} aria-controls={bloc} className={`${PUCE}px-3.5 ${nombre > 0 ? PUCE_CHOISIE : PUCE_LIBRE}`}>
      {icone}
      {libelle}{nombre > 0 ? ` (${nombre})` : ''}
      <ChevronDownIcon size={14} strokeWidth={2.2} aria-hidden="true" className={`opacity-70 transition-transform ${ouvert ? 'rotate-180' : ''}`} />
    </button>
  )
}

/** Filtres sur une seule ligne : elle défile sous le doigt sous 1 024 px, passe à la ligne au-delà. */
export function RangeeFiltres({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <div className="relative -mx-4 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:-mx-10 md:px-10 lg:mx-0 lg:overflow-visible lg:px-0" role="group" aria-label={libelle}>
      <div className="flex w-max items-center gap-2 lg:w-auto lg:flex-wrap">{children}</div>
    </div>
  )
}

/**
 * Sous les filtres : nombre de résultats, « Effacer les filtres », et ce que la recherche trouve au-delà des
 * filtres (un dossier terminé cherché depuis les dossiers en cours). Rien tant qu'aucun filtre n'est posé.
 */
export function Resultats({ n, horsFiltres = 0, onToutVoir, onEffacer }: {
  n: number
  horsFiltres?: number
  onToutVoir?: () => void
  onEffacer: () => void
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]" style={{ color: 'var(--cs-mist)' }} aria-live="polite">
      {n === 0 ? 'Aucun résultat' : `${n} résultat${n > 1 ? 's' : ''}`}
      {n > 0 && horsFiltres > 0 && onToutVoir && (
        <button type="button" onClick={onToutVoir} className="cs-link cs-cible text-[13px]">
          {horsFiltres} autre{horsFiltres > 1 ? 's' : ''} hors de vos filtres
        </button>
      )}
      <button type="button" onClick={onEffacer} className="cs-link cs-cible text-[13px]">Effacer les filtres</button>
    </p>
  )
}

/** Suite d'une longue liste, par pages : « Afficher 30 de plus ». */
export function AfficherPlus({ restant, pas, onPlus }: { restant: number; pas: number; onPlus: () => void }) {
  if (restant <= 0) return null
  return (
    <div className="mt-6 flex items-center gap-4">
      <div className="h-px flex-1" style={{ backgroundColor: 'var(--cs-line)' }} />
      <button type="button" onClick={onPlus} className="cs-btn">
        {restant > pas ? `Afficher ${pas} de plus` : restant === 1 ? 'Afficher le dernier' : `Afficher les ${restant} derniers`}
      </button>
      <div className="h-px flex-1" style={{ backgroundColor: 'var(--cs-line)' }} />
    </div>
  )
}
