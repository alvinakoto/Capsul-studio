import { createClient } from './client'
import type { Compte } from './charge'
import { lireErreur } from './clients'
import { EcritureRefusee, ecritureVerifiee } from './ecriture'
import { messageErreurOperation } from './operations'
import { FORMATS_LISIBLES, TAILLE_MAX_DOCUMENT, nettoyerNom, nomStockage, tailleFichier, type CategorieDocument, type DocumentDossier } from '@/lib/data/documents'

// Documents d'un client ou d'une opération (v2, sprint 5, spécification section 5), sur le modèle de lib/supabase/taches.ts.
// Schéma, droits et stockage : *_v2_documents.sql.
//
// Dépôt en trois temps : la ligne, visible de son auteur seulement ; le fichier, envoyé du navigateur au stockage privé sans
// passer par Vercel (4,5 Mo au plus par requête) ; puis confirmerDocument, qui vérifie qu'il est arrivé et le montre à
// l'équipe. Abandonné en route, l'envoi est effacé après 24 heures (capsul-menage) et ne laisse rien dans le fil.
// Lecture : /documents/<id> (app/documents/[id]/route.ts), avec les droits de la personne.

interface LigneDocument {
  id: string
  client_id: string
  operation_id: string | null
  categorie: string
  nom: string
  type_mime: string | null
  taille_octets: number | null
  confidentiel: boolean
  ajoute_par: string | null
  created_at: string
  supprime_le: string | null
  supprime_par: string | null
  email_id?: string | null
  fiche_id?: string | null
}

const COLONNES_SANS_MAILS = 'id, client_id, operation_id, categorie, nom, type_mime, taille_octets, confidentiel, ajoute_par, created_at, supprime_le, supprime_par'
/** Avec le mail et la fiche d'analyse d'origine ; une base où v2_mails n'est pas encore appliquée ne les connaît pas. */
let colonnes = `${COLONNES_SANS_MAILS}, email_id, fiche_id`

/** Demande avec les colonnes des mails, puis sans elles si la base ne les a pas (42703), pour le reste de la visite. */
async function avecColonnes<R extends { error: { code?: string } | null }>(demander: (colonnes: string) => PromiseLike<R>): Promise<R> {
  const reponse = await demander(colonnes)
  if (reponse.error?.code !== '42703' || colonnes === COLONNES_SANS_MAILS) return reponse
  colonnes = COLONNES_SANS_MAILS
  return demander(colonnes)
}

const ligneVersDocument = (l: LigneDocument): DocumentDossier => ({
  id: l.id,
  clientId: l.client_id,
  operationId: l.operation_id,
  categorie: l.categorie as CategorieDocument,
  nom: l.nom,
  mime: l.type_mime,
  taille: l.taille_octets,
  confidentiel: l.confidentiel,
  ajoutePar: l.ajoute_par,
  creeLe: l.created_at,
  supprimeLe: l.supprime_le,
  supprimePar: l.supprime_par,
  emailId: l.email_id ?? null,
  ficheId: l.fiche_id ?? null,
})

// ─── Droits, tels que la base les applique ────────────────────────────────────

/** Prévision de la policy documents_modifier : renommer, ranger, supprimer, rétablir. `peutModifierClient` : droit sur le dossier. */
export const peutModifierDocument = (d: Pick<DocumentDossier, 'ajoutePar'>, moi: Compte | null, peutModifierClient: boolean): boolean =>
  !!moi?.actif && (peutModifierClient || d.ajoutePar === moi.id)

/** Rendre visible à toute l'équipe un document confidentiel : la personne qui l'a ajouté, et les admins. */
export const peutDeclasser = (d: Pick<DocumentDossier, 'ajoutePar'>, moi: Compte | null): boolean =>
  !!moi?.actif && (moi.admin || d.ajoutePar === moi.id)

// ─── Lecture ──────────────────────────────────────────────────────────────────

/** Dossier où se range un document : une opération, ou le client lui-même (operationId null). */
export interface CibleDocument {
  clientId: string
  operationId: string | null
}

/**
 * Documents visibles d'un dossier, corbeille comprise : ceux de l'opération et du client, ou tous ceux du client (ses
 * opérations comprises) quand `operationId` est null.
 */
export async function listerDocuments({ clientId, operationId }: CibleDocument): Promise<DocumentDossier[]> {
  const { data, error } = await avecColonnes((c) => {
    let requete = createClient().from('documents').select(c).eq('client_id', clientId).eq('statut', 'disponible')
    if (operationId) requete = requete.or(`operation_id.eq.${operationId},operation_id.is.null`)
    return requete.order('created_at', { ascending: false })
  })
  if (error) throw error
  return (data as unknown as LigneDocument[]).map(ligneVersDocument)
}

// ─── Dépôt ────────────────────────────────────────────────────────────────────

/** Envoi coupé en route (réseau, veille du téléphone) : le même fichier peut repartir. */
export class EnvoiInterrompu extends Error {
  constructor() {
    super('Envoi interrompu : vérifiez la connexion, puis réessayez.')
    this.name = 'EnvoiInterrompu'
  }
}
/** Envoi arrêté par la personne. */
export class EnvoiArrete extends Error {
  constructor() {
    super('Envoi arrêté.')
    this.name = 'EnvoiArrete'
  }
}
/** Fichier refusé par le stockage. */
export class EnvoiRefuse extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EnvoiRefuse'
  }
}

/** Sans nouvelle du réseau pendant ce temps, l'envoi est tenu pour coupé (un téléphone passé en veille ne le signale pas toujours). */
const SILENCE_MAX = 60_000
/** Une écriture dans la base répond en une seconde : au-delà, c'est le réseau. */
const reponseAttendue = () => AbortSignal.timeout(20_000)

export interface Depot extends CibleDocument {
  /** Identifiant du document, choisi par le navigateur : un nouvel essai garde le même. */
  id: string
  fichier: File
  extension: string
  mime: string
}

/**
 * Envoie un fichier dans le stockage privé : pose sa ligne en attente (une seule fois), puis l'envoie. Un fichier déjà
 * arrivé (réponse perdue à l'essai précédent) compte comme envoyé. Lève EnvoiInterrompu, EnvoiArrete ou EnvoiRefuse.
 */
export async function envoyerFichier(d: Depot, { onAvancement, signal }: { onAvancement: (part: number) => void; signal: AbortSignal }): Promise<void> {
  const supabase = createClient()
  const chemin = `${d.id}/${nomStockage(d.fichier.name, d.extension)}`
  const { error } = await supabase.from('documents').insert({
    id: d.id, client_id: d.clientId, operation_id: d.operationId, categorie: 'autre', nom: nettoyerNom(d.fichier.name) || 'Document',
    storage_path: chemin, type_mime: d.mime, taille_octets: d.fichier.size,
  }).abortSignal(reponseAttendue())
  if (signal.aborted) throw new EnvoiArrete()
  // 23505 : la ligne est déjà là, posée par l'essai précédent
  if (error && error.code !== '23505') throw estCoupure(error) ? new EnvoiInterrompu() : error
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new EnvoiRefuse('Votre session a expiré : reconnectez-vous, puis ajoutez le fichier de nouveau.')
  if (signal.aborted) throw new EnvoiArrete()
  await televerser(chemin, d.fichier, d.mime, session.access_token, onAvancement, signal)
}

/** Panne du réseau plutôt que réponse de la base : supabase-js la rend sans code (« Failed to fetch », « Load failed », « TimeoutError »). */
const estCoupure = (err: unknown): boolean => {
  const { code, message } = lireErreur(err)
  return !code && /fetch|load failed|network|time(d )?out|abort/i.test(message)
}

/** Le fichier n'est pas, ou plus, au stockage (fenêtre laissée ouverte plus de 24 heures) : il doit repartir. */
export const estEnvoiPerdu = (err: unknown): boolean => ['document_introuvable', 'fichier_absent'].includes(lireErreur(err).message.trim())

/** XMLHttpRequest et non fetch : lui seul donne l'avancement d'un envoi dans tous les navigateurs. */
function televerser(chemin: string, fichier: File, mime: string, jeton: string, onAvancement: (part: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    let garde: number | undefined
    const veiller = () => {
      window.clearTimeout(garde)
      garde = window.setTimeout(() => xhr.abort(), SILENCE_MAX)
    }
    const arreter = () => xhr.abort()
    const finir = (suite: () => void) => {
      window.clearTimeout(garde)
      signal.removeEventListener('abort', arreter)
      suite()
    }
    xhr.open('POST', `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/documents/${chemin}`)
    xhr.setRequestHeader('apikey', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    xhr.setRequestHeader('Authorization', `Bearer ${jeton}`)
    xhr.setRequestHeader('Content-Type', mime)
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => {
      veiller()
      // Tout est parti, mais le stockage range encore : jamais « 100 % » avant sa réponse
      if (e.lengthComputable && e.total > 0) onAvancement(Math.min(e.loaded / e.total, 0.99))
    }
    xhr.onload = () => finir(() => {
      const refus = xhr.status >= 200 && xhr.status < 300 ? null : lireRefus(xhr.responseText, xhr.status)
      if (!refus || refus.code === 409) resolve()
      else reject(refus.code >= 500 ? new EnvoiInterrompu() : new EnvoiRefuse(messageRefus(refus.code)))
    })
    xhr.onerror = () => finir(() => reject(new EnvoiInterrompu()))
    xhr.onabort = () => finir(() => reject(signal.aborted ? new EnvoiArrete() : new EnvoiInterrompu()))
    signal.addEventListener('abort', arreter)
    veiller()
    xhr.send(fichier)
  })
}

/** Le stockage répond souvent 400, le vrai code étant dans le corps : {"statusCode": "413", …}. */
function lireRefus(corps: string, statut: number): { code: number } {
  try {
    const lu = Number((JSON.parse(corps) as { statusCode?: unknown }).statusCode)
    return { code: Number.isInteger(lu) && lu > 0 ? lu : statut }
  } catch {
    return { code: statut }
  }
}

const messageRefus = (code: number): string =>
  code === 413 ? `Ce fichier dépasse ${tailleFichier(TAILLE_MAX_DOCUMENT)}.`
    : code === 415 ? `Format non accepté. ${FORMATS_LISIBLES}.`
      : 'Envoi refusé : votre session a peut-être expiré. Rechargez la page, puis réessayez.'

/**
 * Le fichier est arrivé : montre le document à l'équipe, avec son nom et son type. Rend faux quand la personne ne le verra
 * plus elle-même (pièce confidentielle déposée pour le chargé du client).
 */
export async function confirmerDocument(id: string, { nom, categorie, confidentiel }: { nom: string; categorie: CategorieDocument; confidentiel: boolean }): Promise<boolean> {
  const { data, error } = await createClient().rpc('confirmer_document', { p_id: id, p_nom: nettoyerNom(nom), p_categorie: categorie, p_confidentiel: confidentiel })
    .abortSignal(reponseAttendue())
  if (error) throw estCoupure(error) ? new EnvoiInterrompu() : error
  return data as boolean
}

// ─── Écriture ─────────────────────────────────────────────────────────────────

// La carte Documents et le fil se relisent après chaque écriture d'un document, d'où qu'elle vienne
const abonnes = new Set<() => void>()
/** Un document vient de changer, ici ou chez un collègue (événement du fil reçu en temps réel). */
export const prevenirDocuments = () => abonnes.forEach((f) => f())
export function surDocumentsModifies(f: () => void): () => void {
  abonnes.add(f)
  return () => { abonnes.delete(f) }
}

const REFUS = 'Modification refusée : seuls la personne qui a ajouté ce document, ceux qui interviennent sur le dossier et les admins le modifient. Rechargez la page.'

/** Colonnes modifiables d'un document, telles que la base les nomme. */
export type ColonnesDocument = Partial<{ nom: string; categorie: CategorieDocument; operation_id: string | null; confidentiel: boolean }>

const ecrire = async (id: string, modifiees: ColonnesDocument | { supprime_le: string | null }): Promise<DocumentDossier> => {
  const [l] = await ecritureVerifiee(avecColonnes((c) => createClient().from('documents').update(modifiees).eq('id', id).select(c).abortSignal(reponseAttendue())), REFUS)
  prevenirDocuments()
  return ligneVersDocument(l as unknown as LigneDocument)
}

/** Renomme, change de type, range ailleurs dans le dossier, rend confidentiel ou visible. */
export const modifierDocument = (id: string, modifiees: ColonnesDocument) =>
  ecrire(id, modifiees.nom === undefined ? modifiees : { ...modifiees, nom: nettoyerNom(modifiees.nom) })

/** Met à la corbeille : l'heure et la personne sont posées par la base. */
export const supprimerDocument = (id: string) => ecrire(id, { supprime_le: new Date().toISOString() })
export const retablirDocument = (id: string) => ecrire(id, { supprime_le: null })

// ─── Fiche d'analyse gardée en PDF ────────────────────────────────────────────

/** Range dans les documents d'une opération sa fiche d'analyse, telle qu'elle est aujourd'hui (app/api/operations/[id]/fiche). */
export async function garderFicheEnPdf(operationId: string): Promise<void> {
  const reponse = await fetch(`/api/operations/${operationId}/fiche`, { method: 'POST' })
  const corps = await reponse.json().catch(() => null) as { documentId?: string; erreur?: string } | null
  if (!corps?.documentId) throw new Error(corps?.erreur ?? 'echec')
  prevenirDocuments()
}

// ─── Traduction des erreurs ───────────────────────────────────────────────────

const ERREURS: Record<string, string> = {
  document_client_fige: 'Un document ne change pas de client : ajoutez-le chez l’autre client, puis supprimez celui-ci.',
  document_a_la_corbeille: 'Ce document est à la corbeille : rétablissez-le d’abord.',
  declassement_reserve: 'Seuls la personne qui a ajouté ce document et les admins peuvent le montrer à toute l’équipe.',
  document_introuvable: 'Cet envoi a expiré : réessayez.',
  fichier_absent: 'Le fichier n’est pas arrivé jusqu’au bout : réessayez.',
  acces_refuse: 'Votre compte n’est pas actif : il ne peut pas ajouter de document.',
  sans_fiche: 'Cette opération n’a plus de fiche d’analyse : choisissez-en une, puis réessayez.',
  fiche_introuvable: 'La fiche d’analyse de cette opération ne vous est pas visible.',
  operation_introuvable: 'Cette opération n’existe plus. Rechargez la page.',
  echec: 'La fiche n’a pas pu être gardée en PDF.',
}

/** Erreur levée par ce module (ou par la base) → message en français pour l'écran. */
export function messageErreurDocument(err: unknown): string {
  if (err instanceof EcritureRefusee || err instanceof EnvoiInterrompu || err instanceof EnvoiRefuse) return err.message
  if (estCoupure(err)) return 'Connexion impossible : vérifiez le réseau, puis réessayez.'
  const { code, message } = lireErreur(err)
  if (ERREURS[message.trim()]) return ERREURS[message.trim()]
  if (code === '42501') {
    return 'Refusé : votre compte n’est pas actif, ou vous ne verriez plus ce document une fois confidentiel. Dans ce cas, demandez au chargé du client de le faire.'
  }
  if (code === '23514') return message.includes('nom') ? 'Le nom fait de 1 à 200 caractères.' : `Ce fichier dépasse ${tailleFichier(TAILLE_MAX_DOCUMENT)}, ou son nom n’est pas accepté.`
  return messageErreurOperation(err)
}
