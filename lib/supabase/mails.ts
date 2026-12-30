import { createClient } from './client'
import { lireErreur } from './clients'
import { prevenirDocuments } from './documents'
import { ecritureVerifiee } from './ecriture'
import {
  COLONNES_ENVOI, CORPS_MODELE_MAX, ENTETE_COMPTE, ligneVersEtat, raisonPourAdmin, type CodeModele, type EtatEnvoi, type LigneEnvoi, type ModeleMail, type StatutMail, type TexteModele,
} from '@/lib/data/mails'
import type { ImageSignature, Signataire } from '@/lib/data/signature'
import { memeCompte } from '@/lib/hooks/etatGarde'
import type { ModeMails } from '@/lib/serveur/modeMails'
import { jourParis } from '@/lib/utils/dates'

// Mails aux clients (v2, sprint 5, étape 3), sur le modèle de lib/supabase/documents.ts. Schéma et droits : *_v2_mails.sql.
// Un mail part du serveur (app/api/mails/route.ts), depuis la boîte Outlook de la personne ; ici, ce que l'écran demande et
// ce qu'il relit. Un mail se lit par le chargé du client, les référents de ses opérations, les admins et son auteur : la base
// ne rend rien aux autres.

export interface MailDossier {
  id: string
  clientId: string
  operationId: string | null
  auteurId: string
  destinataires: string[]
  copies: string[]
  objet: string
  corps: string
  pieces: { id: string; nom: string }[]
  statut: StatutMail
  /** Raison d'un échec. */
  code: string | null
  /** Rien n'est parti au client (recette, boîte d'essai). */
  simule: boolean
  creeLe: string
  envoyeLe: string | null
}

interface LigneMail {
  id: string
  client_id: string
  operation_id: string | null
  utilisateur_id: string
  destinataires: string[]
  copies: string[]
  objet: string
  corps: string
  pieces_jointes: string[]
  pieces_noms: string[]
  statut: StatutMail
  erreur: string | null
  simule: boolean
  created_at: string
  envoye_le: string | null
}

const COLONNES = 'id, client_id, operation_id, utilisateur_id, destinataires, copies, objet, corps, pieces_jointes, pieces_noms, statut, erreur, simule, created_at, envoye_le'

const ligneVersMail = (l: LigneMail): MailDossier => ({
  id: l.id, clientId: l.client_id, operationId: l.operation_id, auteurId: l.utilisateur_id, destinataires: l.destinataires, copies: l.copies, objet: l.objet, corps: l.corps,
  pieces: l.pieces_jointes.map((id, i) => ({ id, nom: l.pieces_noms[i] ?? 'Pièce jointe' })), statut: l.statut, code: l.statut === 'echec' ? l.erreur : null, simule: l.simule, creeLe: l.created_at, envoyeLe: l.envoye_le,
})

/** Base où v2_mails n'est pas encore appliquée : ni colonnes, ni tables. L'écran s'en passe. */
const sansMigration = (e: { code?: string }) => ['42703', '42P01', 'PGRST200', 'PGRST204', 'PGRST205'].includes(e.code ?? '')

/** Un autre compte s'est connecté depuis, dans un autre onglet : ce qui est à cette personne ne s'écrit pas chez lui. */
function exigerMonCompte() {
  if (!memeCompte()) throw new Error('autre_compte')
}

// ─── Lecture ──────────────────────────────────────────────────────────────────

/** Mails lisibles d'un client, opérations comprises, ou d'une opération, les plus récents d'abord. */
export async function listerMails({ clientId, operationId }: { clientId: string; operationId: string | null }): Promise<MailDossier[]> {
  const requete = createClient().from('emails').select(COLONNES)
  const { data, error } = await (operationId ? requete.eq('operation_id', operationId) : requete.eq('client_id', clientId)).order('created_at', { ascending: false }).limit(300)
  if (error) {
    if (sansMigration(error)) return []
    throw error
  }
  return (data as LigneMail[]).map(ligneVersMail)
}

/**
 * Ce que l'auteur doit dire de ses propres mails : un envoi sans réponse ; et, pendant une heure, celui qu'il a dit ne pas être
 * parti (Outlook a pu le ranger après coup), sauf s'il l'a renvoyé depuis.
 */
export const aTrancher = (siens: MailDossier[], maintenant: number): MailDossier[] => siens.filter((m) => {
  const age = maintenant - Date.parse(m.creeLe)
  return m.statut === 'incertain' || (m.statut === 'en_cours' && age > DELAI_RESULTAT)
    || (m.code === 'non_parti' && age < 60 * 60_000 && !siens.some((s) => s.statut === 'envoye' && s.objet === m.objet && s.creeLe > m.creeLe))
})

interface LigneNonPartie extends Pick<LigneMail, 'id' | 'client_id' | 'operation_id' | 'utilisateur_id' | 'objet' | 'statut' | 'erreur' | 'created_at'> { clients: { nom: string } | null }
export interface MailNonParti { id: string; auteurId: string; client: string; lien: string; raison: string; creeLe: string }

/** Échec, incertain, ou sans réponse depuis 10 minutes ; sauf si le même mail est parti ensuite : le compte de pannes_du_matin. */
export function nonPartis(lignes: LigneNonPartie[], maintenant = Date.now()): MailNonParti[] {
  return lignes
    .filter((l) => (l.statut === 'echec' || l.statut === 'incertain' || (l.statut === 'en_cours' && maintenant - Date.parse(l.created_at) > 10 * 60_000))
      && !lignes.some((s) => s.statut === 'envoye' && s.client_id === l.client_id && s.utilisateur_id === l.utilisateur_id && s.objet === l.objet && s.created_at > l.created_at))
    .map((l) => ({
      id: l.id, auteurId: l.utilisateur_id, client: l.clients?.nom ?? 'un client', lien: l.operation_id ? `/operations/${l.operation_id}` : `/clients/${l.client_id}`,
      raison: raisonPourAdmin(l.statut, l.erreur), creeLe: l.created_at,
    }))
}

/** Admins : mails à des clients qui ne sont pas partis depuis 7 jours, ou dont on ne sait rien. */
export async function mailsNonPartis(): Promise<MailNonParti[]> {
  const { data, error } = await createClient().from('emails').select('id, client_id, operation_id, utilisateur_id, objet, statut, erreur, created_at, clients(nom)')
    .eq('sens', 'sortant').gte('created_at', new Date(Date.now() - 7 * 86400_000).toISOString()).order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  return nonPartis(data as unknown as LigneNonPartie[])
}

const abonnes = new Set<() => void>()
/** Un mail vient de partir, ici ou chez un collègue (événement du fil reçu en temps réel). */
export const prevenirMails = () => abonnes.forEach((f) => f())
export function surMailsModifies(f: () => void): () => void {
  abonnes.add(f)
  return () => { abonnes.delete(f) }
}

// ─── Envoi ────────────────────────────────────────────────────────────────────

export interface MailAEcrire {
  /** Compte dont la fenêtre est ouverte : le serveur refuse si un autre s'est connecté depuis (ENTETE_COMPTE). */
  moi: string
  /** Ce que la fenêtre annonce (simulé, essai, vrai envoi) : le serveur refuse s'il ferait autre chose. */
  mode: ModeMails
  cle: string
  clientId: string
  operationId: string | null
  destinataires: string[]
  copies: string[]
  objet: string
  corps: string
  pieces: string[]
}

/** Pas de réponse du serveur : le mail est peut-être parti, il faut le demander à la base (etatEnvoi) avant de recommencer. */
export class ReponsePerdue extends Error {
  /** `panne` : la connexion est là, c'est Studio qui n'a pas su répondre. */
  constructor(readonly panne = false) {
    super(panne ? 'panne' : 'reseau')
    this.name = 'ReponsePerdue'
  }
}

/**
 * Réponse de Studio en JSON ; une page (connexion) à la place : la session a expiré. `patience` : au-delà, la réponse est
 * comptée comme perdue, sans que le serveur s'arrête pour autant.
 */
async function demander<T>(chemin: string, moi: string, corps: BodyInit, patience: number, type = 'application/json'): Promise<{ ok: boolean; json: T }> {
  let reponse: Response
  try {
    reponse = await fetch(chemin, { method: 'POST', headers: { 'content-type': type, [ENTETE_COMPTE]: moi }, body: corps, signal: AbortSignal.timeout(patience) })
  } catch (err) {
    throw new ReponsePerdue(err instanceof Error && err.name === 'TimeoutError')
  }
  if (reponse.redirected) throw new Error('session_perdue')
  const json = await reponse.json().catch(() => null) as T | null
  if (json === null) throw reponse.status >= 500 ? new ReponsePerdue(true) : new Error('session_perdue')
  return { ok: reponse.ok, json }
}

/** Un envoi prend quelques secondes ; au bout de vingt, la base en sait plus que la réponse qui ne vient pas. */
export const envoyerMail = async ({ moi, ...m }: MailAEcrire): Promise<EtatEnvoi> => (await demander<EtatEnvoi>('/api/mails', moi, JSON.stringify(m), 20_000)).json

/**
 * Où en est le mail de cette clé ; null : il n'a jamais été inscrit, rien n'est parti. `insister` : la bibliothèque réessaie
 * d'elle-même, sept secondes, quand la connexion manque ; inutile dans une boucle qui réessaie déjà.
 */
export async function etatEnvoi(cle: string, insister = false): Promise<EtatEnvoi | null> {
  const { data, error } = await createClient().from('emails').select(COLONNES_ENVOI).eq('cle_idempotence', cle).retry(insister).abortSignal(AbortSignal.timeout(15_000)).maybeSingle()
  if (error) {
    if (sansMigration(error)) return null
    throw new ReponsePerdue()
  }
  return data && ligneVersEtat(data as unknown as LigneEnvoi)
}

/** Le serveur rend son résultat en moins de deux minutes : au-delà, il s'est arrêté en route. */
const DELAI_RESULTAT = 2 * 60_000
/** Attentes entre deux questions à la base, en millisecondes : une minute et demie en tout, plus que la route n'en prend. */
const ATTENTES = [1500, 2000, 2500, 3000, ...Array<number>(20).fill(4000)]
/** Le serveur inscrit un mail dans la seconde : introuvable aussi longtemps, il n'est jamais arrivé jusqu'à lui. */
const ABSENCES = 4
/** Base injoignable autant de fois de suite : la connexion manque, autant le dire que faire attendre. */
const MUETTES = 5
const patienter = (ms: number) => new Promise<void>((suite) => setTimeout(suite, ms))

/**
 * Envoie, et sait toujours quoi répondre : réponse perdue en route ou envoi encore en cours, la base est interrogée jusqu'au
 * résultat. Toujours en cours au bout du compte : incertain. ReponsePerdue : la base non plus ne répond pas. La même clé peut
 * resservir sans risque : un mail déjà inscrit n'est jamais renvoyé.
 */
export async function envoyerEtSuivre(m: MailAEcrire, envoyer = envoyerMail, lire: (cle: string) => Promise<EtatEnvoi | null> = etatEnvoi, attendre = patienter): Promise<EtatEnvoi> {
  let etat: EtatEnvoi | null = null
  let panne = false
  try {
    etat = await envoyer(m)
  } catch (err) {
    if (!(err instanceof ReponsePerdue)) throw err
    panne = err.panne
  }
  let [absences, muettes] = [0, 0]
  for (const ms of ATTENTES) {
    if (etat && etat.statut !== 'en_cours') return etat
    await attendre(ms)
    const lu = await lire(m.cle).catch(() => undefined)
    muettes = lu === undefined ? muettes + 1 : 0
    if (muettes >= MUETTES) throw new ReponsePerdue()
    if (lu) etat = lu
    if (lu === null && ++absences >= ABSENCES) return { id: null, statut: 'echec', code: panne ? null : 'reseau', simule: false }
  }
  if (!etat) throw new ReponsePerdue()
  return etat.statut === 'en_cours' ? { ...etat, statut: 'incertain' } : etat
}

/**
 * Ce qu'est devenu un envoi resté sans réponse, la fenêtre rouverte ; null : jamais inscrit, rien n'est parti. Encore en cours (page
 * rechargée pendant l'envoi) : on attend qu'il finisse, avant de dire qu'on ne sait pas.
 */
export async function suiteEnvoi(cle: string, lire: (cle: string, insister?: boolean) => Promise<EtatEnvoi | null> = etatEnvoi, attendre = patienter, maintenant = Date.now): Promise<EtatEnvoi | null> {
  let etat = await lire(cle, true)
  for (const ms of ATTENTES) {
    if (etat?.statut !== 'en_cours' || maintenant() - Date.parse(etat.inscritLe ?? '') > DELAI_RESULTAT) break
    await attendre(ms)
    etat = await lire(cle).catch(() => etat)
  }
  return etat?.statut === 'en_cours' ? { ...etat, statut: 'incertain' } : etat
}

/** « Il est parti » ou « Il n'est pas parti », dit par l'auteur d'un mail incertain. Rend le statut gardé. */
export async function trancherEnvoi(id: string, parti: boolean): Promise<StatutMail> {
  const { data, error } = await createClient().rpc('trancher_envoi_mail', { p_id: id, p_parti: parti })
  if (error) throw error
  prevenirMails()
  prevenirDocuments()
  return data as StatutMail
}

/** Le PDF d'une fiche, prêt à joindre : ce que la fiche était au moment de le faire (versionFiche), et quand. */
export interface FichePreparee { id: string; taille: number; version: string; faiteLe: number }

/**
 * La fiche a changé depuis, ou ce PDF est d'un autre jour : jamais envoyé, il s'efface la nuit suivante, et la fiche se dirait
 * « Envoyée hier » dans un mail d'aujourd'hui.
 */
export const fichePerimee = (pdf: Pick<FichePreparee, 'version' | 'faiteLe'>, version: string, maintenant: number): boolean =>
  version !== pdf.version || jourParis(pdf.faiteLe) !== jourParis(maintenant)

/** Prépare la fiche d'analyse à joindre : son PDF allégé attend, visible de la personne seule, que le mail parte. */
export async function preparerFiche({ moi, ...d }: {
  moi: string
  clientId: string
  operationId: string | null
  ficheId: string
  allegement: 'legere' | 'serree'
  /** Seconde fiche à la même adresse : « Fiche 14 rue … (2).pdf ». */
  rang: number
}): Promise<FichePreparee> {
  const { ok, json } = await demander<Omit<FichePreparee, 'faiteLe'> | { code: string }>('/api/mails/fiches', moi, JSON.stringify(d), 75_000)
  if (!ok || !('id' in json)) throw new Error('code' in json ? json.code : 'fiche_impossible')
  return { id: json.id, taille: json.taille, version: json.version, faiteLe: Date.now() }
}

// ─── Modèles de la personne ───────────────────────────────────────────────────

const COLONNES_MODELE = 'id, base, nom, objet, corps'

export async function listerModeles(): Promise<ModeleMail[]> {
  const { data, error } = await createClient().from('modeles_mails').select(COLONNES_MODELE)
  if (error) {
    if (sansMigration(error)) return []
    throw error
  }
  return data as ModeleMail[]
}

const REFUS_MODELE = 'Ce modèle n’existe plus. Rechargez la page.'
const TROP_LONG = `Ce texte est trop long pour un modèle : ${CORPS_MODELE_MAX.toLocaleString('fr-FR')} caractères au plus.`

/** Au-delà, l'écran le dit : la personne attend devant la fenêtre. */
const patienceModele = () => AbortSignal.timeout(20_000)

/** Garde un modèle de `moi` : sa version d'un texte de base, ou un modèle à soi. `existe` faux : `id` lui est donné, il s'ajoute. */
export async function enregistrerModele(moi: string, { id, existe, base, ...texte }: TexteModele & { id: string; existe: boolean; base: CodeModele | null }): Promise<ModeleMail> {
  if (texte.corps.length > CORPS_MODELE_MAX) throw new Error(TROP_LONG)   // un mail peut être deux fois plus long
  exigerMonCompte()
  const remplacer = async (colonne: 'id' | 'base', valeur: string) =>
    (await ecritureVerifiee(createClient().from('modeles_mails').update(texte).eq('user_id', moi).eq(colonne, valeur).select(COLONNES_MODELE).abortSignal(patienceModele()), REFUS_MODELE))[0] as ModeleMail
  if (existe) return remplacer('id', id)
  const { data, error } = await createClient().from('modeles_mails').insert({ id, user_id: moi, base, ...texte }).select(COLONNES_MODELE).abortSignal(patienceModele()).single()
  // Sa version écrite dans un autre onglet, ou ce modèle enregistré par un premier essai resté sans réponse
  if (error?.code === '23505') return base ? remplacer('base', base) : remplacer('id', id)
  if (error) throw error
  return data as ModeleMail
}

/** Retire un modèle à soi, ou revient au texte de base. */
export async function supprimerModele(moi: string, id: string): Promise<void> {
  exigerMonCompte()
  await ecritureVerifiee(createClient().from('modeles_mails').delete().eq('user_id', moi).eq('id', id).select('id').abortSignal(patienceModele()), REFUS_MODELE)
}

// ─── Signature de la personne ─────────────────────────────────────────────────

export async function lireSignature(utilisateur: string): Promise<{ signataire: Signataire; image: ImageSignature | null }> {
  const supabase = createClient()
  const [compte, signature] = await Promise.all([
    supabase.from('users').select('full_name, email, phone').eq('id', utilisateur).single(),
    supabase.from('signatures_mails').select('type_mime, contenu, largeur, hauteur').eq('user_id', utilisateur).maybeSingle(),
  ])
  if (compte.error) throw compte.error
  if (signature.error && !sansMigration(signature.error)) throw signature.error
  const { full_name: nom, email, phone: telephone } = compte.data as { full_name: string | null; email: string; phone: string | null }
  const s = signature.data as { type_mime: ImageSignature['type']; contenu: string; largeur: number; hauteur: number } | null
  return { signataire: { nom: nom?.trim() || email, email, telephone }, image: s && { type: s.type_mime, contenu: s.contenu, largeur: s.largeur, hauteur: s.hauteur } }
}

/** L'image choisie, refaite par le serveur à la bonne taille puis gardée ; rendue telle qu'elle partira. */
export async function envoyerSignature(moi: string, fichier: File): Promise<ImageSignature> {
  const { ok, json } = await demander<ImageSignature | { code: string }>('/api/mails/signature', moi, fichier, 60_000, fichier.type || 'image/png')
  if (!ok || !('contenu' in json)) throw new Error('code' in json ? json.code : 'refus')
  return json
}

export async function retirerSignature(utilisateur: string): Promise<void> {
  exigerMonCompte()
  const { error } = await createClient().from('signatures_mails').delete().eq('user_id', utilisateur)
  if (error) throw error
}

// ─── Traduction des erreurs ───────────────────────────────────────────────────

const ERREURS: Record<string, string> = {
  session_perdue: 'Vous n’êtes plus connecté. Reconnectez-vous dans un autre onglet, puis réessayez.',
  autre_compte: 'Un autre compte s’est connecté dans ce navigateur. Reconnectez-vous avec le vôtre, puis réessayez.',
  reseau: 'Pas de connexion. Réessayez une fois le réseau revenu.',
  panne: 'Studio n’a pas répondu. Réessayez dans un instant.',
  image_illisible: 'Cette image ne se lit pas. Choisissez un PNG ou un JPEG.',
  image_trop_lourde: 'Cette image dépasse 4 Mo. Choisissez-en une plus légère.',
  fiche_impossible: 'La fiche n’a pas pu être préparée. Réessayez.',
  fiche_introuvable: 'Cette fiche d’analyse n’existe plus, ou n’est plus liée à ce client.',
  fiche_d_un_autre_client: 'Cette fiche d’analyse n’est plus liée à ce client.',
}

/** Erreur d'un modèle, d'une signature ou d'une fiche à préparer → phrase pour l'écran. L'envoi a les siennes (messageErreurMail). */
export function messageErreurMails(err: unknown): string {
  const { code, message } = lireErreur(err)
  if (ERREURS[message.trim()]) return ERREURS[message.trim()]
  if (message === TROP_LONG) return TROP_LONG
  if (code === '42501') return 'Refusé : votre compte n’est pas actif.'
  if (code === '23514') return 'Un modèle a un nom et un texte.'
  if (/timeout|timed out|abort/i.test(message)) return ERREURS.panne
  if (/fetch|network|load failed/i.test(message)) return ERREURS.reseau
  return 'Enregistrement impossible. Réessayez.'
}
