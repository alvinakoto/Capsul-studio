'use client'

import { useCallback, useSyncExternalStore } from 'react'

// États gardés (décembre 2026, retour d'Alvin : « les pages reviennent à un état initial à chaque
// rechargement »). Un seul mécanisme pour ce qu'un écran doit retrouver après un rechargement, un retour
// depuis une fiche ou un passage par le menu : importer, ne jamais recopier.
//
// Deux portées :
// - « appareil » (localStorage) : préférences d'affichage (capsul.pref.*, et les clés plus anciennes
//   capsul.vue-*, capsul.tri.*, capsul.colonnes-repliees, capsul.gantt), gardées à la déconnexion ; filtres
//   et onglets des listes (capsul.filtre.*), brouillons (capsul.brouillon.*), effacés à la déconnexion et
//   au changement de compte.
// - « onglet » (sessionStorage) : recherche tapée, « Afficher plus », position dans la liste, chemin du lien
//   retour ; retrouvés au rechargement et au retour, oubliés à la fermeture de l'onglet.
//
// Chaque onglet travaille de son côté : une valeur est lue une fois dans le navigateur, puis l'onglet garde
// la sienne (un filtre changé dans un autre onglet ne bouge pas celui-ci) ; la dernière écriture sert à la
// prochaine ouverture. Navigation privée ou stockage plein : l'écran marche, sans rien garder.
//
// Valeur par défaut et validation : des constantes (ou mémorisées), jamais recréées à chaque rendu.

export type Portee = 'appareil' | 'onglet'

/** Valide une valeur relue du navigateur : la valeur (éventuellement corrigée), ou undefined pour l'écarter. */
export type Valider<T> = (v: unknown) => T | undefined

const PREFIXE_FILTRE = 'capsul.filtre.'
const PREFIXE_BROUILLON = 'capsul.brouillon.'
const CLE_COMPTE = 'capsul.compte'

type Entree = { readonly present: boolean; readonly valeur: unknown }
const ABSENTE: Entree = { present: false, valeur: undefined }

/** Valeurs de l'onglet, par portée et clé : lues une fois dans le navigateur, puis tenues ici. */
const memoire = new Map<string, Entree>()
const abonnes = new Map<string, Set<() => void>>()
const ident = (portee: Portee, cle: string) => `${portee}|${cle}`

export function stockage(portee: Portee): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return portee === 'appareil' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

/** Valeur brute (JSON) d'une clé du navigateur, sans passer par la mémoire de l'onglet. */
export function lireBrut(portee: Portee, cle: string): unknown {
  const s = stockage(portee)
  if (!s) return undefined
  try {
    const brut = s.getItem(cle)
    if (brut === null) return undefined
    // Anciennes préférences (capsul.vue-*) écrites en texte brut, sans JSON
    try { return JSON.parse(brut) } catch { return brut }
  } catch {
    return undefined
  }
}

/** Écrit une clé du navigateur (undefined l'efface). false si le navigateur refuse. */
export function ecrireBrut(portee: Portee, cle: string, valeur: unknown): boolean {
  const s = stockage(portee)
  if (!s) return false
  try {
    if (valeur === undefined) s.removeItem(cle)
    else s.setItem(cle, JSON.stringify(valeur))
    return true
  } catch {
    return false
  }
}

function entree<T>(portee: Portee, cle: string, valider?: Valider<T>): Entree {
  const id = ident(portee, cle)
  let e = memoire.get(id)
  if (!e) {
    const brut = lireBrut(portee, cle)
    const v = brut === undefined ? undefined : valider ? valider(brut) : brut
    e = v === undefined ? ABSENTE : { present: true, valeur: v }
    memoire.set(id, e)
  }
  return e
}

function prevenir(id: string) {
  abonnes.get(id)?.forEach((rappel) => rappel())
}

/** Écrit une valeur gardée et prévient les écrans qui la lisent ; la valeur par défaut efface la clé. */
export function ecrireEtat<T>(portee: Portee, cle: string, valeur: T, defaut: T) {
  const id = ident(portee, cle)
  const parDefaut = JSON.stringify(valeur) === JSON.stringify(defaut)
  ecrireBrut(portee, cle, parDefaut ? undefined : valeur)
  memoire.set(id, parDefaut ? ABSENTE : { present: true, valeur })
  prevenir(id)
}

/**
 * useState gardé : même usage (valeur ou fonction de mise à jour), valeur retrouvée au prochain affichage.
 * `defaut` et `valider` doivent être stables (constantes du module, ou mémorisés).
 */
export function useEtatGarde<T>(
  cle: string,
  defaut: T,
  { portee = 'appareil', valider }: { portee?: Portee; valider?: Valider<T> } = {},
): [T, (v: T | ((avant: T) => T)) => void] {
  const id = ident(portee, cle)
  const abonner = useCallback((rappel: () => void) => {
    let s = abonnes.get(id)
    if (!s) {
      s = new Set()
      abonnes.set(id, s)
    }
    s.add(rappel)
    return () => { s.delete(rappel) }
  }, [id])
  // Rendu serveur et hydratation : la valeur par défaut ; le navigateur prend le relais juste après
  const e = useSyncExternalStore(abonner, () => entree(portee, cle, valider), () => ABSENTE)
  const valeur = (e.present ? e.valeur : defaut) as T
  const changer = useCallback((v: T | ((avant: T) => T)) => {
    const courante = entree(portee, cle, valider)
    const avant = (courante.present ? courante.valeur : defaut) as T
    const suivante = typeof v === 'function' ? (v as (a: T) => T)(avant) : v
    ecrireEtat(portee, cle, suivante, defaut)
  }, [portee, cle, defaut, valider])
  return [valeur, changer]
}

// ─── Validations courantes (à appeler au niveau du module, pour qu'elles restent stables) ─────────────

export const parmi = <T extends string>(liste: readonly T[]): Valider<T> =>
  (v) => (typeof v === 'string' && (liste as readonly string[]).includes(v) ? (v as T) : undefined)

export const booleen: Valider<boolean> = (v) => (typeof v === 'boolean' ? v : undefined)

/** Texte court (recherche, nom de ville) ; au-delà de 200 caractères, la valeur est écartée. */
export const texte: Valider<string> = (v) => (typeof v === 'string' && v.length <= 200 ? v : undefined)

export const nombrePositif: Valider<number> = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)

/** Liste de textes, éventuellement limitée à des valeurs permises (les autres sont retirées). */
export const listeDe = <T extends string>(permises?: readonly T[]): Valider<T[]> => (v) => {
  if (!Array.isArray(v)) return undefined
  return v.filter((x): x is T => typeof x === 'string' && (!permises || (permises as readonly string[]).includes(x)))
}

// ─── Compte ───────────────────────────────────────────────────────────────────────────────────────────

/** Efface les clés visées, dans le navigateur et dans la mémoire de l'onglet : les écrans reviennent à leur valeur par défaut. */
function effacer(portee: Portee, vise: (cle: string) => boolean) {
  const s = stockage(portee)
  if (s) {
    const cles: string[] = []
    try {
      for (let i = 0; i < s.length; i++) {
        const cle = s.key(i)
        if (cle && vise(cle)) cles.push(cle)
      }
    } catch { /* stockage illisible : rien à effacer */ }
    for (const cle of cles) ecrireBrut(portee, cle, undefined)
  }
  for (const id of [...memoire.keys()]) {
    const [p, cle] = id.split('|') as [Portee, string]
    if (p === portee && vise(cle)) {
      memoire.delete(id)
      prevenir(id)
    }
  }
}

/**
 * Avant d'ouvrir une liste sur un filtre précis (« Clients sans chargé » depuis « Aujourd'hui ») : ses filtres et sa
 * recherche repartent de zéro, sinon un critère oublié cacherait une partie de ce qui vient d'être annoncé. Les
 * préférences d'affichage (vue, tri) restent.
 */
export function remettreListeAZero(ecran: 'clients' | 'operations') {
  effacer('appareil', (cle) => cle.startsWith(`${PREFIXE_FILTRE}${ecran}.`))
  effacer('onglet', (cle) => cle.startsWith(`capsul.${ecran}.`))
}

/**
 * Déconnexion ou changement de compte : filtres, brouillons et tout ce qui est gardé pour l'onglet. Les
 * préférences d'affichage restent (aucune donnée de client).
 */
export function effacerEtatsDuCompte() {
  effacer('appareil', (cle) => cle.startsWith(PREFIXE_FILTRE) || cle.startsWith(PREFIXE_BROUILLON))
  effacer('onglet', (cle) => cle.startsWith('capsul.'))
}

/** Compte de cet onglet, tel que lu à l'ouverture de la page. */
let compteOnglet: string | null = null

/**
 * Faux : un autre compte s'est connecté depuis, dans un autre onglet. Ce qui est à l'écran ici n'est pas à lui : ne plus rien
 * garder. Rien d'écrit : le navigateur ne garde rien, on ne sait pas, et l'écran doit pouvoir dire qu'il ne garde rien.
 */
export const memeCompte = (): boolean => {
  const dernier = lireBrut('appareil', CLE_COMPTE)
  return compteOnglet === null || dernier === undefined || dernier === compteOnglet
}

/** Compte connecté connu (UtilisateurProvider) : un autre compte que le dernier efface ce qui lui était gardé. */
export function verifierCompte(idCompte: string) {
  compteOnglet = idCompte
  const dernier = lireBrut('appareil', CLE_COMPTE)
  if (dernier === idCompte) return
  if (dernier !== undefined) effacerEtatsDuCompte()
  ecrireBrut('appareil', CLE_COMPTE, idCompte)
}
