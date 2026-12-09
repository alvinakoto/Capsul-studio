// Règles de reprise partagées par l'inventaire et, aux sprints suivants, par l'import (spécification v2,
// section 10). Importer, ne jamais recopier : une règle recopiée diverge dès qu'elle change ailleurs.
import { EMAIL_VALIDE } from '../../lib/supabase/clients'

const sansAccents = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** « Prénom et nom » → personnes, découpées sur « et », « / », « & », « , » et « + » (« Steve/Damien/Nathaniel » = 3). */
export function personnesDuNom(nom: string): string[] {
  return nom.split(/\s+et\s+|[/&,+]/i).map((p) => p.trim()).filter(Boolean)
}

export interface AdressesDuChamp {
  /** Adresses valides, en minuscules, dans l'ordre du champ, sans doublon. */
  adresses: string[]
  /** Morceaux qui ne sont pas des adresses valides : anomalie bloquante pour tout le champ. */
  invalides: string[]
}

/**
 * Champ mail de Notion → adresses. Un champ peut en porter plusieurs (décision d'Alvin du 9 décembre 2026),
 * séparées par une espace, « / », « ; », « , » ou « et » ; un tiret isolé (« a@x.fr - b@y.fr ») est ignoré.
 * Un mot qui n'est pas une adresse (« mme a@x.fr ») rend le champ invalide plutôt que d'être écarté en silence :
 * ce peut être une adresse coupée par une espace.
 */
export function adressesDuChamp(champ: string | null | undefined): AdressesDuChamp {
  const adresses: string[] = []
  const invalides: string[] = []
  for (const morceau of (champ ?? '').trim().toLowerCase().split(/\s+et\s+|\s*[;,/]\s*|\s+/)) {
    if (!morceau || /^[-–—]+$/.test(morceau)) continue
    if (!EMAIL_VALIDE.test(morceau)) invalides.push(morceau)
    else if (!adresses.includes(morceau)) adresses.push(morceau)
  }
  return { adresses, invalides }
}

/**
 * Prénom de chaque personne pour la répartition : le premier mot d'au moins 3 lettres, sans accents, qui
 * n'appartient qu'à elle dans le nom. C'est en général le prénom, même écrit après un nom de famille commun
 * (« Dupont Jean / Dupont Marie »). Aucun mot propre : null.
 */
function prenoms(personnes: string[]): (string | null)[] {
  const mots = personnes.map((p) => sansAccents(p).split(/[^a-z]+/).filter((m) => m.length >= 3))
  return mots.map((liste, i) => liste.find((m) => mots.every((autres, j) => j === i || !autres.includes(m))) ?? null)
}

export interface Repartition {
  /** Adresse de chaque personne, au même rang que les personnes du nom ; null : personne sans mail (à vérifier). */
  parPersonne: (string | null)[]
  /** Adresses plus nombreuses que les personnes : dans les notes, à vérifier. */
  enTrop: string[]
  /** Adresses attribuées par le prénom lu dans l'adresse ; les autres le sont dans l'ordre. */
  parPrenom: number
}

/**
 * Répartit les adresses d'un champ entre les personnes du nom (décision d'Alvin du 9 décembre 2026). Chaque
 * adresse va à la personne dont le prénom se lit avant le @, si ce prénom est le seul reconnu dans l'adresse et
 * l'adresse la seule à le contenir ; les adresses restantes vont dans l'ordre aux personnes restantes. Une adresse
 * seule va à la première personne, la personne principale, comme avant la décision.
 */
export function repartirAdresses(personnes: string[], adresses: string[]): Repartition {
  const parPersonne: (string | null)[] = personnes.map(() => null)
  const parLePrenom = new Set<number>()
  if (adresses.length > 1) {
    const reperes = prenoms(personnes)
    const cibles = adresses.map((a) => {
      const avantArobase = sansAccents(a.slice(0, a.indexOf('@')))
      const reconnues = reperes.flatMap((p, i) => (p && avantArobase.includes(p) ? [i] : []))
      return reconnues.length === 1 ? reconnues[0] : -1
    })
    cibles.forEach((cible, i) => {
      if (cible >= 0 && cibles.indexOf(cible) === cibles.lastIndexOf(cible)) {
        parPersonne[cible] = adresses[i]
        parLePrenom.add(i)
      }
    })
  }
  const enTrop: string[] = []
  adresses.forEach((a, i) => {
    if (parLePrenom.has(i)) return
    const libre = parPersonne.indexOf(null)
    if (libre >= 0) parPersonne[libre] = a
    else enTrop.push(a)
  })
  return { parPersonne, enTrop, parPrenom: parLePrenom.size }
}
