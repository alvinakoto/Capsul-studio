// Personnes Notion → comptes Studio (spécification v2, section 10, « membres.json »).
//
// Le fichier relie l'identifiant de chaque personne Notion à l'adresse de son compte, par base cible (« recette »,
// « production »), ou la marque comme ancien collaborateur, sans compte. Les adresses sont converties en
// identifiants au moment de l'import, dans la base visée. Il porte des adresses de l'équipe : il se range avec
// decisions.csv (scripts/reprise-notion/donnees/, ignoré par git, et SharePoint), jamais dans le dépôt.
//
//   {
//     "d2acb0a5-ae5f-4123-88f8-06fc80cfec01": { "nom": "Lucas Ulmann", "comptes": { "recette": "lucas.test@capsul-france.com", "production": null } },
//     "aef04335-00a2-4fd0-b88a-45f29ede293a": { "nom": null, "ancien": true }
//   }
//
// « production »: null (ou absente) n'est pas encore renseignée : l'import refuse alors cette base. Pour une base
// où la personne n'a pas de compte (Enzo dans la recette), écrire "aucun".
import type { CompteStudio } from './regles'

export interface MembreNotion {
  /** Nom affiché dans Notion, pour la lecture humaine (null : Notion ne le donne plus). */
  nom: string | null
  /** Ancien collaborateur : jamais de compte, quelle que soit la base. */
  ancien?: boolean
  /** Base cible → adresse du compte, « aucun » (pas de compte dans cette base) ou null (pas encore renseignée). */
  comptes?: Record<string, string | null>
}

export type Membres = Record<string, MembreNotion>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Lit membres.json et vérifie sa forme ; une erreur dit quelle entrée corriger. */
export function lireMembres(contenu: string): Membres {
  let brut: unknown
  try { brut = JSON.parse(contenu) } catch (e) { throw new Error(`membres.json illisible : ${(e as Error).message}`) }
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) throw new Error('membres.json : un objet { identifiant Notion: personne } est attendu')
  for (const [id, m] of Object.entries(brut as Record<string, unknown>)) {
    if (!UUID.test(id)) throw new Error(`membres.json : « ${id} » n'est pas un identifiant de personne Notion`)
    const p = m as MembreNotion
    if (!p || typeof p !== 'object') throw new Error(`membres.json, ${id} : objet attendu`)
    if (p.nom !== null && typeof p.nom !== 'string') throw new Error(`membres.json, ${id} : « nom » doit être un texte ou null`)
    if (p.ancien !== undefined && typeof p.ancien !== 'boolean') throw new Error(`membres.json, ${id} : « ancien » doit valoir true ou false`)
    if (p.ancien && p.comptes) throw new Error(`membres.json, ${id} : un ancien collaborateur n'a pas de compte`)
    if (!p.ancien && (!p.comptes || typeof p.comptes !== 'object')) throw new Error(`membres.json, ${id} : « comptes » attendu (ou « ancien »: true)`)
    for (const [cible, adresse] of Object.entries(p.comptes ?? {})) {
      if (adresse !== null && (typeof adresse !== 'string' || (adresse !== 'aucun' && !adresse.includes('@')))) {
        throw new Error(`membres.json, ${id}, ${cible} : adresse, « aucun » ou null attendu`)
      }
    }
  }
  return brut as Membres
}

export interface PersonneNotion {
  notionId: string
  nom: string | null
  /** Compte dans la base visée ; null : ancien collaborateur ou pas de compte dans cette base. */
  compte: CompteStudio | null
  ancien: boolean
}

export interface ProblemeMembre { notionId: string; code: 'compte_non_renseigne' | 'compte_introuvable'; message: string }

/**
 * Personnes de membres.json → comptes de la base visée. Une adresse non renseignée pour cette base, ou absente de
 * ses comptes, est un problème bloquant : on ne devine jamais un compte.
 */
export function resoudreMembres(membres: Membres, cible: string, comptes: CompteStudio[]): { personnes: Map<string, PersonneNotion>; problemes: ProblemeMembre[] } {
  const parAdresse = new Map(comptes.map((c) => [c.email.toLowerCase(), c]))
  const personnes = new Map<string, PersonneNotion>()
  const problemes: ProblemeMembre[] = []
  for (const [notionId, m] of Object.entries(membres)) {
    if (m.ancien) { personnes.set(notionId, { notionId, nom: m.nom, compte: null, ancien: true }); continue }
    const adresse = m.comptes?.[cible]
    if (adresse === undefined || adresse === null) {
      problemes.push({ notionId, code: 'compte_non_renseigne', message: `${m.nom ?? notionId} : compte « ${cible} » non renseigné dans membres.json` })
      continue
    }
    if (adresse === 'aucun') { personnes.set(notionId, { notionId, nom: m.nom, compte: null, ancien: false }); continue }
    const compte = parAdresse.get(adresse.toLowerCase())
    if (!compte) {
      problemes.push({ notionId, code: 'compte_introuvable', message: `${m.nom ?? notionId} : aucun compte ${adresse} dans la base « ${cible} »` })
      continue
    }
    personnes.set(notionId, { notionId, nom: m.nom, compte, ancien: false })
  }
  return { personnes, problemes }
}
