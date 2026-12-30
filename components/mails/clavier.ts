import { Component, type KeyboardEvent, type RefObject } from 'react'
import { suivrePlace } from '@/lib/data/mails'

// Où va le clavier dans la fenêtre d'un mail, et ce qu'elle montre alors. Il ne quitte un champ où l'on écrit que si la personne le
// demande : une réponse arrivée tard (adresse enregistrée, dossier relu) ne le prend jamais, et le curseur reste à sa place. Il ne
// va jamais sur une croix, mais sur sa pastille : une phrase tapée après un envoi refusé y retirerait une pièce à chaque espace.

const dansLaFenetre = (selecteur: string) => [...document.querySelectorAll<HTMLElement>(`[data-ecrire-mail] ${selecteur}`)].find((x) => x.offsetParent !== null)

/** Ce qui avait le clavier a disparu, ou vient d'être grisé : il n'est plus nulle part (la page), ou sur la fenêtre entière. */
export const clavierPerdu = (): boolean => document.activeElement === document.body || !!document.activeElement?.matches('[role=dialog]')

/** Ce qui vient de recevoir le clavier sans que la personne l'y ait mis, et quand. */
let donne: { a: EventTarget; le: number } | null = null
const donner = (el: HTMLElement) => { donne = { a: el, le: performance.now() }; el.focus({ preventScroll: true }) }

/** Où la touche a été enfoncée. */
let enfoncee: EventTarget | null = null
/** Entre deux appuis nerveux sur la même touche. */
const DEUX_APPUIS = 400
/**
 * Pour toute la fenêtre (onKeyDownCapture) : Entrée tenue un peu longtemps, ou pressée deux fois de suite, n'agit pas sur ce qui a
 * pris le clavier entre-temps. Elle effacerait le passage à compléter, sélectionné par l'envoi refusé.
 */
export function retenirTouche(e: KeyboardEvent) {
  if (!e.repeat) enfoncee = e.target
  if (e.key !== 'Enter' && e.key !== ' ') return
  if (e.repeat ? e.target !== enfoncee : e.target === donne?.a && performance.now() - donne.le < DEUX_APPUIS) {
    e.preventDefault()
    e.stopPropagation()
  }
}

/** Une fois l'écran à jour : à l'image suivante, un peu plus tard si l'élément n'y est pas encore, ou reste grisé. */
function bientot(selecteur: string, faire: (el: HTMLElement) => void, essais = 12) {
  requestAnimationFrame(() => {
    const el = dansLaFenetre(selecteur)
    if (el && !el.matches(':disabled')) faire(el)
    else if (essais > 0) bientot(selecteur, faire, essais - 1)
  })
}
/** « Envoyer » refusé : le clavier va à ce qui manque, et l'écran le montre. */
export const donnerClavier = (selecteur: string) => bientot(selecteur, (el) => { donner(el); el.scrollIntoView({ block: 'center' }) })
/** Ce qui avait le clavier vient de disparaître : il passe à cet élément, le premier qui se voit (certains n'existent que sur téléphone). */
export const rendreClavier = (selecteur: string) => bientot(selecteur, (el) => { if (clavierPerdu()) donner(el) })
/** Tout de suite, à cet élément ; aussi la ref d'un élément qui prend le clavier en apparaissant. */
export const prendreClavier = (el: HTMLElement | null) => { if (el) donner(el) }

type ChampTexte = HTMLInputElement | HTMLTextAreaElement
interface Curseur { texte: string; debut: number; fin: number }

/**
 * Posé à côté d'un champ dont Studio peut changer le texte pendant qu'on y écrit : le navigateur renverrait le curseur à la fin, et
 * la phrase se finirait ailleurs. Une classe : lire la page juste avant que React ne la change n'a pas d'équivalent en hook.
 */
export class CurseurTenu extends Component<{ champ: RefObject<ChampTexte | null>; texte: string }> {
  getSnapshotBeforeUpdate(): Curseur | null {
    const c = this.props.champ.current
    return c && document.activeElement === c ? { texte: c.value, debut: c.selectionStart ?? 0, fin: c.selectionEnd ?? 0 } : null
  }

  componentDidUpdate(_avant: unknown, _etat: unknown, vu: Curseur | null) {
    const { champ, texte } = this.props
    if (!vu || vu.texte === texte) return   // tapé par la personne : le curseur est déjà bien placé
    champ.current?.setSelectionRange(suivrePlace(vu.texte, texte, vu.debut), suivrePlace(vu.texte, texte, vu.fin))
  }

  render() {
    return null
  }
}

/** Sélectionne un passage à compléter et l'amène au milieu de l'écran : dans un texte long, ou clavier ouvert, il serait caché. */
export function montrerPassage(champ: ChampTexte, { debut, fin }: { debut: number; fin: number }) {
  champ.setSelectionRange(debut, fin)
  const montrer = () => {
    const zone = champ.closest('.overflow-y-auto')
    if (!zone) return
    const [cadre, place] = [zone.getBoundingClientRect(), champ.getBoundingClientRect()]
    zone.scrollBy({ top: place.top + (champ instanceof HTMLTextAreaElement ? hauteurAvant(champ, debut) : 0) - cadre.top - cadre.height / 2 })
  }
  // Une fois le message affiché, puis une fois le clavier du téléphone monté : chacun réduit la place
  requestAnimationFrame(montrer)
  window.setTimeout(montrer, 450)
}

/** Hauteur d'un texte jusqu'à cette position, mesurée dans une copie de même largeur et de même style. */
function hauteurAvant(champ: HTMLTextAreaElement, position: number): number {
  const copie = document.createElement('div')
  const style = getComputedStyle(champ)
  for (const c of ['font', 'letterSpacing', 'lineHeight', 'padding', 'width', 'boxSizing', 'overflowWrap'] as const) copie.style[c] = style[c]
  Object.assign(copie.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap' })
  copie.append(champ.value.slice(0, position))
  const repere = copie.appendChild(document.createElement('span'))
  repere.textContent = '['
  champ.after(copie)
  const haut = repere.offsetTop
  copie.remove()
  return haut
}
