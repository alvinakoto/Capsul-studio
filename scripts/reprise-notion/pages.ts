// Page Notion -> ligne de reprise.notion_brut : propriétés telles que l'API les rend (relues en entier si
// tronquées), fichiers listés à part, texte des blocs et des sous-pages, empreinte stable.
import type { CodeBase, Colonne, TypeNotion } from './bases'
import { canonique, sha256 } from './commun'
import type { ClientNotion, ObjetNotion } from './notion'

export interface FichierLu {
  /** Propriété de fichiers, « (contenu) » pour un fichier du texte de la page, « (sous-page) Titre » sinon. */
  propriete: string
  rang: number
  nom: string
  type: 'file' | 'external'
  /** Lien externe seulement : le lien d'un fichier hébergé par Notion expire au bout d'une heure. */
  url?: string
}

/**
 * Reçoit chaque fichier au moment où il est lu, avec son lien : signé et valable une heure pour un fichier hébergé
 * par Notion. Le lien n'est jamais gardé dans la page (fichiers.ts s'en sert pour télécharger aussitôt).
 */
export type SurLien = (fichier: FichierLu, lien: string | null) => void

export interface PageLue {
  base: CodeBase
  page_id: string
  titre: string | null
  /** Sans les liens signés des fichiers hébergés par Notion ni les avatars. */
  proprietes: Record<string, unknown>
  fichiers: FichierLu[]
  contenu: string | null
  cree_le: string
  modifie_le: string
  dans_corbeille: boolean
  url: string | null
  empreinte: string
}

type Propriete = { id: string; type: string; has_more?: boolean } & Record<string, unknown>

/** Types dont la valeur, dans une page, s'arrête à 25 éléments (titre, texte, personnes, relation). */
const TRONQUABLES = new Set(['title', 'rich_text', 'people', 'relation'])
const LIMITE_REFERENCES = 25
const BLOCS_FICHIERS = new Set(['image', 'file', 'pdf', 'video', 'audio'])
const PROFONDEUR_MAX = 4

/** Texte brut d'un tableau de texte enrichi de Notion. */
export function texte(elements: unknown): string {
  if (!Array.isArray(elements)) return ''
  return elements.map((e) => (e as { plain_text?: string }).plain_text ?? '').join('')
}

/**
 * Retire ce qui change d'une lecture à l'autre sans que la page change : lien signé et date d'expiration des
 * fichiers hébergés par Notion, avatar des personnes. Le reste est gardé tel quel.
 */
export function sansVolatil(valeur: unknown): unknown {
  if (Array.isArray(valeur)) return valeur.map(sansVolatil)
  if (valeur && typeof valeur === 'object') {
    const copie: Record<string, unknown> = {}
    for (const [cle, v] of Object.entries(valeur as Record<string, unknown>)) {
      if (cle === 'avatar_url') continue
      if (cle === 'file' && v && typeof v === 'object') {
        const reste = { ...(v as Record<string, unknown>) }
        delete reste.url
        delete reste.expiry_time
        copie[cle] = sansVolatil(reste)
        continue
      }
      copie[cle] = sansVolatil(v)
    }
    return copie
  }
  return valeur
}

/** Dernier segment d'un lien (nom du fichier), décodé, sans les paramètres. */
export function nomDepuisLien(lien: unknown): string {
  if (typeof lien !== 'string') return ''
  try {
    const segments = new URL(lien).pathname.split('/').filter(Boolean)
    return decodeURIComponent(segments[segments.length - 1] ?? '')
  } catch {
    return ''
  }
}

function fichierDepuis(corps: Record<string, unknown>, propriete: string, rang: number, repli: string, surLien?: SurLien): FichierLu {
  const type = corps.type === 'external' ? 'external' : 'file'
  const lien = ((corps[type] as Record<string, unknown> | undefined)?.url) as string | undefined
  const nom = (typeof corps.name === 'string' && corps.name) || texte(corps.caption) || nomDepuisLien(lien) || repli
  const fichier: FichierLu = type === 'external' ? { propriete, rang, nom, type, url: lien } : { propriete, rang, nom, type }
  surLien?.(fichier, lien ?? null)
  return fichier
}

/** Page lue par l'API -> ligne de notion_brut. Le texte des blocs n'est lu que si `contenu` est vrai. */
export async function lirePage(
  client: ClientNotion,
  base: CodeBase,
  page: ObjetNotion,
  { contenu = true, surLien }: { contenu?: boolean; surLien?: SurLien } = {},
): Promise<PageLue> {
  const brutes = (page.properties ?? {}) as Record<string, Propriete>
  const proprietes: Record<string, unknown> = {}
  const fichiers: FichierLu[] = []
  let titre: string | null = null

  for (const [nom, prop] of Object.entries(brutes)) {
    let valeur: Propriete = prop
    const elements = prop[prop.type]
    const tronquee = TRONQUABLES.has(prop.type)
      && ((Array.isArray(elements) && elements.length >= LIMITE_REFERENCES) || prop.has_more === true)
    if (tronquee) {
      const items = await client.elementsDePropriete(page.id, prop.id)
      valeur = { id: prop.id, type: prop.type, [prop.type]: items.map((i) => i[prop.type]), relue_en_entier: true }
    }
    if (prop.type === 'title') titre = texte(valeur.title) || null
    if (prop.type === 'files' && Array.isArray(prop.files)) {
      prop.files.forEach((f, rang) => fichiers.push(fichierDepuis(f as Record<string, unknown>, nom, rang, `fichier ${rang + 1}`, surLien)))
    }
    proprietes[nom] = sansVolatil(valeur)
  }

  let texteDesBlocs: string | null = null
  if (contenu) {
    const lignes: string[] = []
    await lireBlocs(client, page.id, 0, '(contenu)', lignes, fichiers, surLien)
    texteDesBlocs = lignes.length ? lignes.join('\n') : null
  }

  const empreinte = sha256(canonique({ titre, proprietes, fichiers, contenu: texteDesBlocs }))
  return {
    base,
    page_id: page.id,
    titre,
    proprietes,
    fichiers,
    contenu: texteDesBlocs,
    cree_le: String(page.created_time),
    modifie_le: String(page.last_edited_time),
    dans_corbeille: Boolean(page.in_trash ?? page.archived),
    url: typeof page.url === 'string' ? page.url : null,
    empreinte,
  }
}

const PREFIXES: Record<string, string> = {
  heading_1: '# ', heading_2: '## ', heading_3: '### ', bulleted_list_item: '- ', numbered_list_item: '1. ', quote: '> ',
}

async function lireBlocs(
  client: ClientNotion, parent: string, profondeur: number, source: string, lignes: string[], fichiers: FichierLu[], surLien?: SurLien,
): Promise<void> {
  if (profondeur > PROFONDEUR_MAX) {
    lignes.push('[contenu plus profond non lu]')
    return
  }
  const blocs = await client.blocsEnfants(parent)
  for (const bloc of blocs) {
    const type = String(bloc.type)
    const corps = (bloc[type] ?? {}) as Record<string, unknown>
    if (BLOCS_FICHIERS.has(type)) {
      const rang = fichiers.filter((f) => f.propriete === source).length
      const fichier = fichierDepuis(corps, source, rang, type, surLien)
      fichiers.push(fichier)
      lignes.push(`[${type} : ${fichier.nom}]`)
    } else if (type === 'child_page') {
      const titreSousPage = String(corps.title ?? 'Sous-page')
      lignes.push(`## ${titreSousPage}`)
      await lireBlocs(client, bloc.id, profondeur + 1, `(sous-page) ${titreSousPage}`, lignes, fichiers, surLien)
    } else if (type === 'child_database') {
      lignes.push(`[base de données incluse : ${String(corps.title ?? bloc.id)}, non lue]`)
    } else {
      let ligne = ''
      if (type === 'to_do') ligne = `[${corps.checked ? 'x' : ' '}] ${texte(corps.rich_text)}`
      else if (type === 'table_row' && Array.isArray(corps.cells)) ligne = corps.cells.map((c) => texte(c)).join(' | ')
      else if ('rich_text' in corps) ligne = (PREFIXES[type] ?? '') + texte(corps.rich_text)
      if (ligne.trim()) lignes.push(ligne)
      if (bloc.has_children) await lireBlocs(client, bloc.id, profondeur + 1, source, lignes, fichiers, surLien)
    }
  }
}

// ─── Schéma de la source comparé à l'inventaire attendu ─────────────────────────────────────────────────────────

export interface EcartSchema {
  colonne: string
  ecart: 'non_inventoriee' | 'absente' | 'type_change'
  attendu?: TypeNotion
  trouve?: string
}

/** Colonnes ajoutées, retirées ou changées de type dans Notion depuis l'inventaire (bases.ts). Une colonne marquée absenteAdmise peut manquer. */
export function comparerSchema(schema: ObjetNotion, attendues: Record<string, Colonne>): EcartSchema[] {
  const proprietes = (schema.properties ?? {}) as Record<string, { type: string }>
  const ecarts: EcartSchema[] = []
  for (const [colonne, p] of Object.entries(proprietes)) {
    const attendue = attendues[colonne]
    if (!attendue) ecarts.push({ colonne, ecart: 'non_inventoriee', trouve: p.type })
    else if (attendue.type !== p.type) ecarts.push({ colonne, ecart: 'type_change', attendu: attendue.type, trouve: p.type })
  }
  for (const [colonne, attendue] of Object.entries(attendues)) {
    if (!(colonne in proprietes) && !attendue.absenteAdmise) ecarts.push({ colonne, ecart: 'absente', attendu: attendue.type })
  }
  return ecarts.sort((a, b) => a.colonne.localeCompare(b.colonne, 'fr'))
}
