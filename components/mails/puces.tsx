import type { MouseEvent, ReactNode } from 'react'
import { FileTextIcon, LockIcon, XIcon } from 'lucide-react'
import { prendreClavier } from './clavier'

// Briques de la fenêtre d'un mail : une ligne et son libellé, une pastille qu'on retire (destinataire, copie, pièce jointe).

/** Reçoit le clavier de Studio (clavier.ts), et le montre à qui s'en sert. */
const CLAVIER_ICI = 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--cs-navy)]'

/** « À », « Modèle », « Objet » : le libellé à gauche ; sur téléphone, seul celui qu'il faut lire reste. */
export function Rang({ libelle, pour, bord = false, children }: {
  libelle: string
  /** Champ que le libellé nomme. */
  pour?: string
  /** Sans libellé sur téléphone : la ligne prend toute la largeur (modèles, qui défilent). */
  bord?: boolean
  children: ReactNode
}) {
  const classe = `text-[13.5px] font-semibold text-[var(--cs-mist)] pt-[8px] pointer-coarse:pt-[11px] ${bord ? 'max-sm:sr-only' : ''}`
  return (
    <div className={`grid items-start gap-x-3 border-t border-[var(--cs-line-soft)] py-2 first:border-t-0 sm:grid-cols-[70px_minmax(0,1fr)] ${bord ? 'grid-cols-1' : 'grid-cols-[48px_minmax(0,1fr)]'}`}>
      {pour ? <label htmlFor={pour} className={classe}>{libelle}</label> : <span className={classe} aria-hidden="true">{libelle}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** Pastilles d'une même ligne : retirée, l'une laisse le clavier à la suivante ; la dernière, à la ligne. */
export function Puces({ libelle, className = '', children }: { libelle: string; className?: string; children: ReactNode }) {
  return <div role="group" aria-label={libelle} data-puces tabIndex={-1} className={`flex min-h-9 flex-wrap items-center gap-2 rounded-[18px] ${CLAVIER_ICI} ${className}`}>{children}</div>
}

function garderClavier(e: MouseEvent<HTMLButtonElement>, retirer: () => void) {
  const groupe = e.currentTarget.closest<HTMLElement>('[data-puces]')
  const puces = () => [...(groupe?.querySelectorAll<HTMLElement>('[data-puce]') ?? [])]
  const rang = puces().findIndex((p) => p.contains(e.currentTarget))
  retirer()
  requestAnimationFrame(() => {
    if (!groupe || (document.activeElement !== document.body && groupe.contains(document.activeElement))) return
    const restantes = puces()
    prendreClavier(restantes[rang] ?? restantes.at(-1) ?? groupe)
  })
}

/** Une personne, une adresse ou un fichier, avec sa croix. `href` : un appui sur le nom ouvre le fichier. Elle peut avoir le clavier. */
export function PuceRetirable({ cle, children, detail, signale, refus, action, titre, href, piece = false, confidentiel = false, retrait, onRetirer }: {
  /** Pour la retrouver (rendreClavier). */
  cle: string
  children: ReactNode
  /** En gris, après le nom : « 0,9 Mo », « préparation… ». */
  detail?: string
  /** En doré : à savoir avant d'envoyer (« déjà envoyée hier »). */
  signale?: string | null
  /** Pourquoi elle ne peut pas partir (« simulation à terminer ») : en rouge, et le mail attend qu'on tranche. */
  refus?: string | null
  /** Bouton avant la croix : « Réessayer ». */
  action?: ReactNode
  titre?: string
  href?: string
  /** Un fichier : son pictogramme, ou un cadenas s'il est confidentiel. */
  piece?: boolean
  confidentiel?: boolean
  /** Ce que fait la croix : « Retirer Fiche 14 rue … ». */
  retrait: string
  onRetirer: () => void
}) {
  const Icone = confidentiel ? LockIcon : FileTextIcon
  const contenu = (
    <>
      {piece && <Icone size={15} strokeWidth={2} className="shrink-0" style={{ color: confidentiel && !refus ? 'var(--cs-gold-ink)' : undefined }} aria-hidden="true" />}
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {children}{confidentiel && <span className="sr-only">, confidentiel</span>}{refus && <span className="font-medium"> : {refus}</span>}
        {detail && <span className="whitespace-nowrap font-medium text-[var(--cs-mist)]"> {detail}</span>}
        {signale && <span className="whitespace-nowrap font-medium text-[var(--cs-gold-ink)]"> {signale}</span>}
      </span>
    </>
  )
  const classe = 'flex min-w-0 items-center gap-1.5 py-1.5 pointer-coarse:min-h-11'
  return (
    <span
      data-puce={cle} data-refus={refus ? '' : undefined} role={refus ? 'alert' : undefined} tabIndex={-1}
      className={`inline-flex min-h-9 max-w-full items-center gap-1 rounded-[18px] border pl-3 pr-1 text-[13px] font-semibold leading-snug ${CLAVIER_ICI} pointer-coarse:text-[14px] ${
        refus ? 'border-[#EBC3BC] bg-[var(--cs-neg-wash)] text-[var(--cs-neg)]' : 'border-[var(--cs-line)] bg-white text-[var(--cs-navy)]'}`}
    >
      {href
        ? <a href={href} target="_blank" rel="noopener" title={titre} className={`${classe} rounded underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)]`}>{contenu}</a>
        : <span className={classe} title={titre}>{contenu}</span>}
      {action}
      <button
        type="button" aria-label={retrait} title={retrait} onClick={(e) => garderClavier(e, onRetirer)}
        className={`cs-cible grid h-7 w-7 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)] disabled:opacity-0 ${
          refus ? 'text-[var(--cs-neg)] hover:bg-white' : 'text-[var(--cs-mist)] hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)]'}`}
      >
        <XIcon size={14} strokeWidth={2.3} aria-hidden="true" />
      </button>
    </span>
  )
}
