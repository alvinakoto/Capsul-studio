// Fichiers du stockage privé « documents », pour les scripts : reprise des fichiers de Notion, copie de la recette vers
// la production, sauvegarde mensuelle. Avec la clé de service d'un projet, à laquelle la RLS ne s'applique pas : elle
// reste dans .env.local, n'est jamais affichée ni demandée dans une conversation. L'application, elle, passe par
// lib/supabase/documents.ts, avec la session de la personne.
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

export const BUCKET_DOCUMENTS = 'documents'

export interface Stockage {
  /**
   * Échoue si la clé n'ouvre pas ce stockage. À appeler avant de commencer : avec une clé publique ou fausse, le service
   * répond « introuvable » à chaque fichier, comme s'il n'y en avait aucun.
   */
  verifier(): Promise<void>
  /** Contenu d'un fichier, ou null s'il n'y est pas. */
  lire(chemin: string): Promise<Buffer | null>
  /** Vrai si le fichier est bien là, lui et pas seulement sa ligne : un octet en est lu. */
  existe(chemin: string): Promise<boolean>
  /** Dépose un fichier, à la place de celui qui serait déjà à ce chemin. */
  deposer(chemin: string, octets: Buffer, type: string): Promise<void>
  retirer(chemins: string[]): Promise<void>
}

export const empreinteFichier = (octets: Buffer): string => createHash('sha256').update(octets).digest('hex')

const attendre = (ms: number) => new Promise<void>((resoudre) => setTimeout(resoudre, ms))

/** Recommence un appel réseau qui échoue, 4 fois au plus ; `definitive` : l'erreur dont la reprise ne changerait rien. */
export async function avecReprise<T>(appel: () => Promise<T>, definitive: (e: unknown) => boolean = () => false, pause = attendre): Promise<T> {
  for (let essai = 1; ; essai++) {
    try {
      return await appel()
    } catch (e) {
      if (essai >= 4 || definitive(e)) throw e
      await pause(1000 * 2 ** (essai - 1))
    }
  }
}

/**
 * Tâches menées `nombre` à la fois. `ajouter` attend qu'une place se libère ; après une erreur, rien de plus ne part, et
 * elle est rendue par l'appel suivant ou par `fin`, quand ce qui était en cours est terminé.
 */
export function fileDeTaches(nombre: number) {
  const enCours = new Set<Promise<void>>()
  const erreurs: unknown[] = []
  const fin = async () => {
    while (enCours.size) await Promise.race(enCours)
    if (erreurs.length) throw erreurs[0]
  }
  const ajouter = async (tache: () => Promise<void>) => {
    while (enCours.size >= nombre) await Promise.race(enCours)
    if (erreurs.length) await fin()
    const p: Promise<void> = tache().catch((e) => { erreurs.push(e) }).finally(() => { enCours.delete(p) })
    enCours.add(p)
  }
  return { ajouter, fin }
}

/** Applique `tache` à chaque élément, `nombre` à la fois. */
export async function enParallele<T>(elements: readonly T[], nombre: number, tache: (element: T) => Promise<void>): Promise<void> {
  const file = fileDeTaches(nombre)
  for (const e of elements) await file.ajouter(() => tache(e))
  await file.fin()
}

/** Vrai statut d'une erreur : le service répond 400 à presque tout et le donne dans le corps (« 404 », « 503 »…). */
const statutDe = (e: unknown): number => {
  const x = e as { status?: number; statusCode?: string | number }
  return Number(x?.statusCode) || Number(x?.status) || 0
}
const introuvable = (e: { message: string }) => statutDe(e) === 404 || /not.?found/i.test(e.message)
/** Erreur du service sur un fichier : dit de quel document il s'agit, le premier dossier de son chemin. */
const nommer = async <T>(chemin: string, appel: () => Promise<T>): Promise<T> => {
  try { return await appel() } catch (e) {
    throw Object.assign(new Error(`Stockage, document ${chemin.split('/')[0]} : ${(e as Error).message}`), { statusCode: statutDe(e) })
  }
}
/** Refus du service (clé, format, taille) : inutile de recommencer. Une coupure, une erreur du serveur ou un trop-plein passe. */
const refusDefinitif = (e: unknown) => { const s = statutDe(e); return s >= 400 && s < 500 && s !== 408 && s !== 429 }

/**
 * Clé qui ne peut pas être la clé secrète du projet `reference` : clé publique (« anon », « publishable »), ou clé d'un autre
 * projet. Une clé publique lirait un stockage vide sans la moindre erreur. Rend ce qui ne va pas, ou null.
 */
export function clefSuspecte(cle: string, reference: string): string | null {
  // Un caractère de trop (flèche tapée après le collage, espace, tiret d'un document) : dit ici, sinon l'appel réseau
  // échouerait avec la clé en toutes lettres dans son message
  if (/[^A-Za-z0-9_.-]/.test(cle)) return 'elle contient un caractère de trop (espace, flèche, accent) : la copier de nouveau, sans rien taper d\'autre'
  if (cle.startsWith('sb_secret_')) return null
  if (cle.startsWith('sb_publishable_')) return 'c\'est la clé publique : prendre la clé « secret »'
  try {
    const charge = JSON.parse(Buffer.from(cle.split('.')[1], 'base64url').toString()) as { role?: string; ref?: string }
    if (charge.role !== 'service_role') return `c'est la clé « ${charge.role} » : prendre la clé « service_role » (ou « secret »)`
    return charge.ref && charge.ref !== reference ? 'elle appartient à un autre projet Supabase' : null
  } catch { return 'ce n\'est pas une clé Supabase (« sb_secret_… », ou l\'ancienne clé « service_role »)' }
}

/** Stockage d'un projet Supabase ; `reseau` et `pause` : pour les tests. */
export function stockageSupabase(url: string, cle: string, { reseau, pause }: { reseau?: typeof fetch; pause?: (ms: number) => Promise<void> } = {}): Stockage {
  const service = createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, ...(reseau ? { global: { fetch: reseau } } : {}) }).storage
  const seau = service.from(BUCKET_DOCUMENTS)
  return {
    verifier: () => avecReprise(async () => {
      const { data, error } = await service.getBucket(BUCKET_DOCUMENTS)
      if (error) throw Object.assign(new Error(`Stockage privé « ${BUCKET_DOCUMENTS} » inaccessible sur ${new URL(url).host} avec cette clé (${error.message})`), { status: statutDe(error) })
      if (data.public) throw Object.assign(new Error(`Le stockage « ${BUCKET_DOCUMENTS} » de ${new URL(url).host} est public : il doit être privé`), { status: 400 })
    }, refusDefinitif, pause),
    lire: (chemin) => nommer(chemin, () => avecReprise(async () => {
      const { data, error } = await seau.download(chemin)
      if (error) {
        if (introuvable(error)) return null
        throw error
      }
      return Buffer.from(await data.arrayBuffer())
    }, refusDefinitif, pause)),
    existe: (chemin) => nommer(chemin, () => avecReprise(async () => {
      // La demande « HEAD » du service ne lit que la ligne ; un octet demandé va jusqu'au fichier
      const r = await (reseau ?? fetch)(`${url}/storage/v1/object/authenticated/${BUCKET_DOCUMENTS}/${chemin}`, { headers: { apikey: cle, authorization: `Bearer ${cle}`, range: 'bytes=0-0' } })
      if (r.ok) { await r.body?.cancel(); return true }
      const corps = await r.json().catch(() => ({})) as { statusCode?: string; message?: string }
      const erreur = Object.assign(new Error(corps.message ?? `réponse ${r.status}`), { status: r.status, statusCode: corps.statusCode })
      if (introuvable(erreur)) return false
      throw erreur
    }, refusDefinitif, pause)),
    deposer: (chemin, octets, type) => nommer(chemin, () => avecReprise(async () => {
      const { error } = await seau.upload(chemin, octets, { contentType: type, upsert: true })
      if (error) throw error
    }, refusDefinitif, pause)),
    retirer: async (chemins) => {
      for (let i = 0; i < chemins.length; i += 100) {
        await avecReprise(async () => {
          const { error } = await seau.remove(chemins.slice(i, i + 100))
          if (error) throw error
        }, refusDefinitif, pause)
      }
    },
  }
}

/**
 * Dépose un fichier puis le relit : ce qui est rangé doit être, octet pour octet, ce qui a été envoyé. Un fichier déjà à
 * sa place (passage précédent interrompu) n'est pas renvoyé. Rend vrai si le fichier a été envoyé.
 */
export async function deposerEtRelire(stockage: Stockage, chemin: string, octets: Buffer, type: string, sha256: string, dejaLa = false): Promise<boolean> {
  if (dejaLa) {
    const present = await stockage.lire(chemin)
    if (present && empreinteFichier(present) === sha256) return false
  }
  await stockage.deposer(chemin, octets, type)
  const relu = await stockage.lire(chemin)
  if (!relu || empreinteFichier(relu) !== sha256) throw new Error(`Fichier rangé différent de celui envoyé (${chemin.split('/')[0]}) : relancer.`)
  return true
}
