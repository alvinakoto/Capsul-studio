// Fusion à trois de l'import de Notion (décision d'Alvin du 22 décembre 2026, après l'entretien avec Lucas : « la
// recette fait foi »). Pour chaque colonne d'une ligne déjà importée, trois valeurs :
//   - la base : ce que Notion disait au dernier import (reprise.correspondances.valeurs) ;
//   - Studio : la valeur de la ligne aujourd'hui ;
//   - Notion : ce que dit la lecture du jour.
// Studio n'y a pas touché depuis (Studio = base) : la colonne suit Notion. Studio l'a corrigée : la correction est
// gardée, et si Notion a aussi changé, la ligne est à vérifier. Sans base (ligne d'avant la fusion à trois dont on
// ne retrouve pas les valeurs, ligne créée dans Studio), Studio est gardé. Aucune base ici : l'écriture est dans
// importer.ts.
import { canonique } from './commun'
import { cleDeNom } from './regles'

/** Valeurs normalisées des colonnes d'une ligne (montants à deux décimales, listes triées) : voir importer.ts. */
export type Valeurs = Record<string, unknown>

/**
 * egal : Studio et Notion disent la même chose ; notion : Studio n'y a pas touché, la valeur de Notion est écrite ;
 * studio : corrigée dans Studio, gardée ; les_deux : changée des deux côtés, Studio gardé (à vérifier) ;
 * sans_base : valeur importée inconnue, Studio gardé.
 */
export type Issue = 'egal' | 'notion' | 'studio' | 'les_deux' | 'sans_base'

export interface Champ { champ: string; issue: Issue; studio: unknown; base: unknown; notion: unknown }

export interface Fusion {
  /** Une entrée par colonne : ce qu'en disent Studio, le dernier import et Notion, et l'issue. */
  champs: Champ[]
  /** Colonnes à écrire depuis Notion. */
  aEcrire: string[]
  /** Valeurs attendues dans Studio après l'import : celles de Notion pour les colonnes écrites ou égales, celles de Studio sinon. */
  resultat: Valeurs
  /** Au moins une valeur de Studio gardée alors que Notion dit autre chose. */
  corrige: boolean
  /** Au moins une colonne changée des deux côtés depuis le dernier import. */
  conflit: boolean
}

export const egal = (a: unknown, b: unknown) => canonique(a ?? null) === canonique(b ?? null)

/**
 * Fusion colonne par colonne. `groupes` : colonnes qui ne vont qu'ensemble (étape, statut et motif d'une opération) ;
 * une seule d'entre elles corrigée dans Studio, et tout le groupe garde les valeurs de Studio.
 */
export function fusionner(studio: Valeurs, base: Valeurs | null, notion: Valeurs, groupes: string[][] = []): Fusion {
  const groupees = new Set(groupes.flat())
  const unites = [
    ...groupes.filter((g) => g.some((k) => k in notion)),
    ...Object.keys(notion).filter((k) => !groupees.has(k)).map((k) => [k]),
  ]
  const champs: Champ[] = []
  const aEcrire: string[] = []
  const resultat: Valeurs = {}
  for (const u of unites) {
    const s = u.map((k) => studio[k] ?? null)
    const n = u.map((k) => notion[k] ?? null)
    const b = base ? u.map((k) => base[k] ?? null) : null
    const issue: Issue = egal(s, n) ? 'egal' : !b ? 'sans_base' : egal(s, b) ? 'notion' : egal(n, b) ? 'studio' : 'les_deux'
    for (const k of u) {
      champs.push({ champ: k, issue, studio: studio[k] ?? null, base: base ? base[k] ?? null : null, notion: notion[k] ?? null })
      resultat[k] = issue === 'egal' || issue === 'notion' ? notion[k] ?? null : studio[k] ?? null
    }
    if (issue === 'notion') aEcrire.push(...u)
  }
  return {
    champs, aEcrire, resultat,
    corrige: champs.some((c) => c.issue === 'studio' || c.issue === 'les_deux' || c.issue === 'sans_base'),
    conflit: champs.some((c) => c.issue === 'les_deux'),
  }
}

/** Colonnes qui ne vont qu'ensemble, liées par une contrainte de la base : étape, statut et motif d'une opération ; */
export const AVANCEMENT = ['etape', 'statut', 'motif_abandon']
/** ville du catalogue ou ville libre, jamais les deux ; */
export const LIEU = ['ville_id', 'ville_autre']
/** prénom ou nom d'une personne, jamais aucun des deux. */
export const NOM_PERSONNE = ['prenom', 'nom']

const ABREVIATIONS: Record<string, string> = {
  bd: 'boulevard', bld: 'boulevard', bvd: 'boulevard', av: 'avenue', ave: 'avenue', pl: 'place', ch: 'chemin',
  che: 'chemin', imp: 'impasse', rte: 'route', fbg: 'faubourg', st: 'saint', ste: 'sainte', r: 'rue', all: 'allee',
}

/**
 * Adresse comparable : minuscules, sans accents ni ponctuation, abréviations courantes écrites en entier
 * (« 12, Bd de la Paix » et « 12 boulevard de la paix » se valent). Sert à reconnaître une opération créée dans
 * Studio avant d'apparaître dans Notion : même client et même adresse.
 */
export function cleAdresse(adresse: string | null | undefined): string {
  return (adresse ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean).map((m) => ABREVIATIONS[m] ?? m).join(' ')
}

/** Mots qui ne distinguent pas un bien d'un autre : types de voie, mots de liaison, précisions de lot. */
const MOTS_COURANTS = new Set(('rue avenue boulevard place chemin impasse route faubourg allee quai cours square passage de du des la le les l d et en au aux a sur '
  + 'bis ter france appartement appt apt lot immeuble maison etage eme er').split(' '))

/**
 * Deux adresses qui peuvent désigner le même bien, pour proposer une fiche à une opération : aucun numéro contraire, et les
 * mots de la plus courte sont tous dans l'autre (« 12 rue de Vesle » et « 12 rue de Vesle, Reims, T3 »). `ignores` : noms de
 * ville, qu'une seule des deux porte souvent, sauf quand ils sont le nom de la rue (« 15 avenue de Champagne »). Jamais assez
 * pour relier d'office.
 */
export function adressesProches(a: string | null | undefined, b: string | null | undefined, ignores: string[] = []): boolean {
  const villes = new Set(ignores.flatMap((v) => cleAdresse(v).split(' ')))
  const lire = (x: string | null | undefined) => {
    const mots = cleAdresse(x).split(' ').filter((m) => m && !MOTS_COURANTS.has(m) && !/^\d{5}$/.test(m))
    const noms = mots.filter((m) => !/^\d+$/.test(m))
    const sansVille = noms.filter((m) => !villes.has(m))
    return { numeros: mots.filter((m) => /^\d+$/.test(m)), noms: sansVille.length ? sansVille : noms, villeSeule: !sansVille.length }
  }
  const [x, y] = [lire(a), lire(b)]
  const memeNumero = x.numeros.some((n) => y.numeros.includes(n))
  if (!memeNumero && ((x.numeros.length && y.numeros.length) || x.villeSeule || y.villeSeule)) return false
  const [court, long] = x.noms.length <= y.noms.length ? [x.noms, y.noms] : [y.noms, x.noms]
  return court.length > 0 && court.every((m) => long.includes(m))
}

/** Clé d'une personne (prénom et nom, dans n'importe quel ordre, sans accents) : vide si elle n'a ni l'un ni l'autre. */
export const clePersonne = (prenom: string | null | undefined, nom: string | null | undefined) =>
  cleDeNom(`${prenom ?? ''} ${nom ?? ''}`.trim()).cle
