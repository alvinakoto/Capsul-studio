// Client minimal de l'API officielle de Notion (spécification v2, section 10), sans dépendance : fetch de Node.
// - 3 requêtes par seconde au plus (limite moyenne de Notion) ;
// - nouvel essai sur 429 (délai Retry-After) et sur erreur serveur ou réseau, 5 fois au plus ;
// - pagination de toutes les listes (requêtes de source, blocs, éléments de propriété).
// Le jeton vient de NOTION_TOKEN (intégration interne, lecture seule du contenu).

export const API_NOTION = 'https://api.notion.com/v1'
export const VERSION_NOTION = '2025-09-03'

const INTERVALLE_MS = 340
const ESSAIS = 6

export class ErreurNotion extends Error {
  constructor(message: string, readonly statut: number, readonly code?: string) {
    super(message)
    this.name = 'ErreurNotion'
  }
}

export interface OptionsClient {
  jeton: string
  fetchImpl?: typeof fetch
  attendre?: (ms: number) => Promise<void>
  journal?: (message: string) => void
}

/** Réponse paginée de Notion. */
interface Liste<T> {
  object: 'list'
  results: T[]
  has_more: boolean
  next_cursor: string | null
}

export type ObjetNotion = Record<string, unknown> & { id: string; object: string }

export interface ClientNotion {
  /** Nombre d'appels faits depuis la création du client. */
  appels(): number
  sourceDeDonnees(id: string): Promise<ObjetNotion>
  pagesDeLaSource(id: string): Promise<ObjetNotion[]>
  /** Une page, avec ses propriétés du moment : les liens signés de ses fichiers valent une heure. */
  page(id: string): Promise<ObjetNotion>
  blocsEnfants(id: string): Promise<ObjetNotion[]>
  /** Propriété relue en entier (titre, texte, personnes, relation tronqués à 25 éléments dans la page). */
  elementsDePropriete(pageId: string, proprieteId: string): Promise<ObjetNotion[]>
}

export function clientNotion({
  jeton,
  fetchImpl = fetch,
  attendre = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms)),
  journal = () => {},
}: OptionsClient): ClientNotion {
  let dernierAppel = 0
  let appels = 0

  async function appeler<T>(methode: 'GET' | 'POST', chemin: string, corps?: unknown): Promise<T> {
    for (let essai = 1; ; essai++) {
      const attente = dernierAppel + INTERVALLE_MS - Date.now()
      if (attente > 0) await attendre(attente)
      dernierAppel = Date.now()
      appels++

      let reponse: Response
      try {
        reponse = await fetchImpl(API_NOTION + chemin, {
          method: methode,
          headers: {
            Authorization: `Bearer ${jeton}`,
            'Notion-Version': VERSION_NOTION,
            'Content-Type': 'application/json',
          },
          body: corps === undefined ? undefined : JSON.stringify(corps),
        })
      } catch (err) {
        if (essai >= ESSAIS) throw err
        const ms = 1000 * 2 ** (essai - 1)
        journal(`réseau : ${(err as Error).message} ; nouvel essai dans ${ms / 1000} s`)
        await attendre(ms)
        continue
      }

      if (reponse.ok) return (await reponse.json()) as T

      const texte = await reponse.text()
      let code: string | undefined
      let message = texte
      try {
        const json = JSON.parse(texte) as { code?: string; message?: string }
        code = json.code
        message = json.message ?? texte
      } catch {
        // corps non JSON : gardé tel quel
      }
      if ((reponse.status === 429 || reponse.status >= 500) && essai < ESSAIS) {
        const retryAfter = Number(reponse.headers.get('retry-after'))
        const ms = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** (essai - 1)
        journal(`Notion ${reponse.status}${code ? ` (${code})` : ''} ; nouvel essai dans ${Math.round(ms / 1000)} s`)
        await attendre(ms)
        continue
      }
      throw new ErreurNotion(`Notion ${reponse.status}${code ? ` ${code}` : ''} sur ${methode} ${chemin} : ${message}`, reponse.status, code)
    }
  }

  async function tout<T>(lire: (curseur?: string) => Promise<Liste<T>>): Promise<T[]> {
    const elements: T[] = []
    let curseur: string | undefined
    do {
      const page = await lire(curseur)
      elements.push(...page.results)
      curseur = page.has_more && page.next_cursor ? page.next_cursor : undefined
    } while (curseur)
    return elements
  }

  const parametre = (curseur?: string) => (curseur ? `&start_cursor=${encodeURIComponent(curseur)}` : '')

  return {
    appels: () => appels,
    sourceDeDonnees: (id) => appeler<ObjetNotion>('GET', `/data_sources/${id}`),
    pagesDeLaSource: (id) =>
      tout((curseur) => appeler<Liste<ObjetNotion>>('POST', `/data_sources/${id}/query`,
        curseur ? { page_size: 100, start_cursor: curseur } : { page_size: 100 })),
    page: (id) => appeler<ObjetNotion>('GET', `/pages/${id}`),
    blocsEnfants: (id) =>
      tout((curseur) => appeler<Liste<ObjetNotion>>('GET', `/blocks/${id}/children?page_size=100${parametre(curseur)}`)),
    async elementsDePropriete(pageId, proprieteId) {
      const chemin = `/pages/${pageId}/properties/${encodeURIComponent(proprieteId)}?page_size=100`
      const premiere = await appeler<Liste<ObjetNotion> | ObjetNotion>('GET', chemin)
      // Propriété simple (nombre, date...) : un seul élément, pas de liste
      if (premiere.object !== 'list') return [premiere as ObjetNotion]
      const liste = premiere as Liste<ObjetNotion>
      const elements = [...liste.results]
      let curseur = liste.has_more && liste.next_cursor ? liste.next_cursor : undefined
      while (curseur) {
        const suite = await appeler<Liste<ObjetNotion>>('GET', `${chemin}${parametre(curseur)}`)
        elements.push(...suite.results)
        curseur = suite.has_more && suite.next_cursor ? suite.next_cursor : undefined
      }
      return elements
    },
  }
}
