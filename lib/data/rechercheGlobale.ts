// ============================================================
// Recherche unique : clients, opérations, fiches, partenaires
// ============================================================
// Règles pures de « Rechercher » (lot 3 de la reprise de l'interface, décembre 2026), testées par
// test/aujourdhui.ts. On tape un nom, une adresse, une ville ou un numéro de téléphone, sans se demander dans quel écran
// chercher. Accents, casse et ordre des mots ignorés, comme dans les listes. Importer, ne jamais recopier.

import { slugVille } from './villes'

export type TypeTrouvable = 'operation' | 'client' | 'fiche' | 'partenaire'

export const TITRES_TROUVABLE: Record<TypeTrouvable, string> = {
  operation: 'Opérations', client: 'Clients', fiche: 'Fiches d’analyse', partenaire: 'Partenaires',
}
const ORDRE: TypeTrouvable[] = ['operation', 'client', 'fiche', 'partenaire']

/** Adresse de chaque élément dans l'application. */
export const lienTrouvable = (type: TypeTrouvable, id: string): string =>
  `/${{ operation: 'operations', client: 'clients', fiche: 'projets', partenaire: 'partenaires' }[type]}/${id}`

export interface Trouvable {
  type: TypeTrouvable
  id: string
  titre: string
  /** Sous le titre : « Mélanie Lamotte · Toulouse ». Cherché aussi. */
  detail: string | null
  /** À droite : l'étape d'une opération, le statut d'un client. Pas cherché. */
  marque?: string | null
  /** Cherché sans être affiché : personnes d'un client, leurs mails. */
  autres?: string
  /** Numéros de téléphone, en chiffres, sous leurs formes courantes (chiffresTelephone). */
  telephones?: string[]
  /** Opération terminée ou abandonnée, client terminé ou OFF, partenaire désactivé : après les autres. */
  ancien?: boolean
}

interface Indexe {
  t: Trouvable
  /** Textes comparables, un « - » devant chaque mot : « -76-boulevard-pasteur ». */
  titre: string
  tout: string
}
export type Index = Indexe[]

/** Textes comparables, calculés une fois. */
export function indexer(trouvables: Trouvable[]): Index {
  return trouvables.map((t) => ({ t, titre: `-${slugVille(t.titre)}`, tout: `-${slugVille([t.titre, t.detail, t.autres].filter(Boolean).join(' '))}` }))
}

export interface GroupeTrouve {
  type: TypeTrouvable
  resultats: Trouvable[]
}

/**
 * Rang d'un élément pour ces mots, null s'il ne correspond pas. 0 : son titre commence par ce qui est tapé ; 1 : des mots
 * de son titre commencent ainsi, ou un de ses numéros ; 2 : des mots d'à côté (son client, sa ville, une personne) ;
 * 3 : au milieu d'un mot. « rei » propose donc Reims avant « Bail Serein ».
 */
function rang(e: Indexe, mots: string[], chiffres: string | null): number | null {
  if (mots.length > 0 && mots.every((m) => e.tout.includes(m))) {
    if (e.titre.startsWith(`-${mots.join('-')}`)) return 0
    if (mots.every((m) => e.titre.includes(`-${m}`))) return 1
    return mots.every((m) => e.tout.includes(`-${m}`)) ? 2 : 3
  }
  if (!chiffres) return null
  const numeros = e.t.telephones ?? []
  return numeros.some((n) => n.startsWith(chiffres)) ? 1 : numeros.some((n) => n.includes(chiffres)) ? 3 : null
}

/**
 * Résultats par type, le type qui répond le mieux d'abord (un nom propose le client avant ses opérations, une adresse
 * l'inverse). Rien tant que rien n'est tapé.
 */
export function chercherPartout(index: Index, requete: string): GroupeTrouve[] {
  const mots = slugVille(requete).split('-').filter(Boolean)
  // « 06 12 », « +33 6 12 » : au moins 4 chiffres, et seulement des chiffres et des séparateurs
  const brut = requete.replace(/\D/g, '')
  const chiffres = brut.length >= 4 && !/[^\d\s+.\-/()]/.test(requete) ? brut : null
  if (mots.length === 0 && !chiffres) return []
  const groupes = new Map<TypeTrouvable, { t: Trouvable; rang: number }[]>()
  for (const e of index) {
    const r = rang(e, mots, chiffres)
    if (r === null) continue
    const g = groupes.get(e.t.type)
    if (g) g.push({ t: e.t, rang: r })
    else groupes.set(e.t.type, [{ t: e.t, rang: r }])
  }
  return [...groupes].map(([type, trouves]) => {
    trouves.sort((a, b) => a.rang - b.rang || Number(!!a.t.ancien) - Number(!!b.t.ancien) || a.t.titre.localeCompare(b.t.titre, 'fr', { numeric: true, sensitivity: 'base' }))
    return { type, meilleur: trouves[0].rang, resultats: trouves.map((x) => x.t) }
  })
    .sort((a, b) => a.meilleur - b.meilleur || ORDRE.indexOf(a.type) - ORDRE.indexOf(b.type))
    .map(({ type, resultats }) => ({ type, resultats }))
}

/** Résultats montrés par type avant « Afficher les 60 autres opérations ». */
export const PREMIERS = 5

/** Les premiers résultats d'un groupe, et le nombre des autres : un seul en plus se montre, plutôt qu'un bouton pour lui. */
export function premiers<T>(resultats: T[], deplie: boolean): { montres: T[]; autres: number } {
  if (deplie || resultats.length <= PREMIERS + 1) return { montres: resultats, autres: 0 }
  return { montres: resultats.slice(0, PREMIERS), autres: resultats.length - PREMIERS }
}
