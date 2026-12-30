import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ModeMails } from './modeMails'
import { nomTelecharge } from '@/lib/data/documents'
import { COLONNES_ENVOI, TAILLE_MAX_MAIL, corpsHtml, ligneVersEtat, type EtatEnvoi, type LigneEnvoi } from '@/lib/data/mails'
import { CID_SIGNATURE, signatureHtml, type ImageSignature } from '@/lib/data/signature'
import { corpsDemande, envoyerParGraph, presenter, type MessageGraph, type PieceGraph, type ResultatEnvoi } from '@/lib/microsoft/graph'
import { clientService } from '@/lib/supabase/admin'

// Envoi d'un mail à un client (v2, sprint 5, étape 3), appelé par app/api/mails/route.ts. Le mail est d'abord inscrit avec
// les droits de la personne : la base pose l'expéditeur et vérifie les destinataires, les pièces et la limite par heure
// (private.emails_avant). Puis il part, une seule fois, et le résultat est noté avec la clé de service
// (noter_envoi_mail) : les fiches préparées rejoignent alors le dossier, et le fil garde la ligne.

export interface DemandeMail {
  /** Ce que la fenêtre annonce à la personne : simulé, essai, vrai envoi. */
  mode: string
  /** Créée à l'ouverture de la fenêtre : la même demande, répétée, n'envoie qu'un mail. */
  cle: string
  clientId: string
  operationId: string | null
  destinataires: string[]
  copies: string[]
  objet: string
  corps: string
  pieces: string[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const estUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const textes = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')

/** Forme de la demande ; ce qu'elle contient est jugé par la base. */
export function lireDemande(v: unknown): DemandeMail | null {
  const d = v as Partial<DemandeMail> | null
  if (!d || typeof d !== 'object' || !estUuid(d.cle) || !estUuid(d.clientId) || !(d.operationId === null || estUuid(d.operationId))) return null
  if (typeof d.mode !== 'string' || !textes(d.destinataires) || !textes(d.copies) || typeof d.objet !== 'string' || typeof d.corps !== 'string' || !Array.isArray(d.pieces) || !d.pieces.every(estUuid)) return null
  if (!d.objet.trim() || !d.corps.trim()) return null
  return { mode: d.mode, cle: d.cle, clientId: d.clientId, operationId: d.operationId, destinataires: d.destinataires, copies: d.copies, objet: d.objet, corps: d.corps, pieces: d.pieces }
}

/** Refus de la base, en un code de lib/data/mails.ts : ses exceptions portent déjà ces noms. */
const codeBase = (e: { code?: string; message?: string }): string => (e.code === '42501' ? 'acces_refuse' : e.code === 'P0001' ? e.message ?? 'refus' : 'refus')

/** Le mail ne part pas ; `code` : une phrase de lib/data/mails.ts, le message : pour le journal. */
class Refus extends Error {
  constructor(readonly code: string, detail: string) {
    super(detail)
  }
}

/** Les pièces, dans l'ordre choisi, lues avec les droits de la personne. */
async function lirePieces(supabase: SupabaseClient, ids: string[]): Promise<PieceGraph[]> {
  if (ids.length === 0) return []
  const { data, error } = await supabase.from('documents').select('id, nom, type_mime, taille_octets, storage_path').in('id', ids)
  if (error) throw new Refus('piece_jointe_invalide', error.message)
  // Avant de charger quoi que ce soit : un document du dossier peut peser 50 Mo
  const annonce = data.reduce((s, d) => s + (d.taille_octets ?? 0), 0)
  if (annonce > TAILLE_MAX_MAIL) throw new Refus('mail_trop_lourd', `${annonce} octets annoncés`)
  return Promise.all(ids.map(async (id) => {
    const d = data.find((x) => x.id === id)
    if (!d) throw new Refus('piece_jointe_invalide', 'ligne absente')
    const { data: fichier, error: refus } = await supabase.storage.from('documents').download(d.storage_path)
    if (refus || !fichier) throw new Refus('piece_jointe_invalide', refus?.message ?? 'fichier absent')
    return { nom: nomTelecharge(d.nom, d.type_mime), type: d.type_mime ?? 'application/octet-stream', contenu: Buffer.from(await fichier.arrayBuffer()) }
  }))
}

async function lireSignataire(supabase: SupabaseClient, utilisateur: string) {
  const [compte, signature] = await Promise.all([
    supabase.from('users').select('full_name, email, phone').eq('id', utilisateur).single(),
    supabase.from('signatures_mails').select('type_mime, contenu, largeur, hauteur').eq('user_id', utilisateur).maybeSingle(),
  ])
  if (compte.error) throw compte.error
  if (signature.error) throw signature.error
  const { full_name: nom, email, phone: telephone } = compte.data
  const s = signature.data
  const image: ImageSignature | null = s && { type: s.type_mime, contenu: s.contenu, largeur: s.largeur, hauteur: s.hauteur }
  return { signataire: { nom: nom?.trim() || email, email: email as string, telephone: telephone as string | null }, image }
}

/** Envoi selon le mode : simulé, à la boîte d'essai, ou pour de vrai. */
async function partir(mode: ModeMails, preuve: string | null, m: MessageGraph): Promise<ResultatEnvoi> {
  if (mode === 'simulation') {
    // Ce que Studio présenterait à Microsoft : se compare au guide avant tout réglage (docs/v2/sprint-5/reglage-outlook.md)
    console.info(`[mails] simulé : ${m.id}, ${m.pieces.length} pièce(s), demande de ${Math.round(corpsDemande(m).length / 1024)} Ko ; ${presenter(preuve)}`)
    return { statut: 'envoye', reference: null }
  }
  if (!preuve) return { statut: 'echec', code: 'liaison_en_panne', detail: presenter(null), reference: null }
  const acces = {
    tenant: process.env.GRAPH_TENANT_ID!, client: process.env.GRAPH_CLIENT_ID!, preuve,
    // Faux Microsoft des essais, sur une machine de développement seulement : jamais lu sur Vercel
    ...(process.env.VERCEL ? {} : { connexion: process.env.MICROSOFT_ESSAI_URL, graph: process.env.MICROSOFT_ESSAI_URL }),
  }
  if (mode !== 'essai') return envoyerParGraph(acces, m)
  const boite = process.env.MAILS_BOITE_ESSAI!
  return envoyerParGraph(acces, { ...m, boite, destinataires: [{ adresse: boite }], copies: [], objet: `[Essai] ${m.objet}` })
}

const ESSAIS_NOTE = 3

/** Résultat noté, même si la base hésite : un mail parti qui resterait « en cours » serait renvoyé. */
async function noter(id: string, r: ResultatEnvoi, simule: boolean): Promise<void> {
  const service = clientService()
  for (let essai = 1; ; essai++) {
    const { error } = await service.rpc('noter_envoi_mail', {
      p_id: id, p_statut: r.statut, p_erreur: r.statut === 'echec' ? r.code : r.statut === 'incertain' ? r.detail : null, p_simule: simule, p_reference: r.reference,
    })
    if (!error) return
    if (essai === ESSAIS_NOTE) {
      console.error(`[mails] résultat non noté : ${id}, ${r.statut} :`, error.message)
      return
    }
    await new Promise((suite) => setTimeout(suite, 400 * essai))
  }
}

/** Le mail déjà inscrit sous cette clé, avec son contenu : l'écran le compare à ce qu'il voulait envoyer. */
async function dejaInscrit(supabase: SupabaseClient, cle: string): Promise<EtatEnvoi | null> {
  const { data, error } = await supabase.from('emails').select(COLONNES_ENVOI).eq('cle_idempotence', cle).maybeSingle()
  if (error) throw new Error(error.message)   // on ne sait pas : la route ne dit rien, l'écran interroge la base
  return data && ligneVersEtat(data as unknown as LigneEnvoi)
}

/** La clé de service doit marcher avant l'envoi : un mail parti dont le résultat ne peut pas s'écrire resterait « en cours ». */
async function verifierService(id: string): Promise<void> {
  const { error } = await clientService().from('emails').select('id').eq('id', id).single()
  if (error) throw new Refus('refus', `clé de service : ${error.message}`)
}

export async function envoyerMail({ supabase, utilisateur, mode, preuve, demande: d }: {
  /** Session de la personne. */
  supabase: SupabaseClient
  utilisateur: string
  mode: ModeMails
  /** Jeton de Vercel (en-tête x-vercel-oidc-token), à présenter à Microsoft. */
  preuve: string | null
  demande: DemandeMail
}): Promise<EtatEnvoi> {
  const { data: mail, error } = await supabase.from('emails').insert({
    client_id: d.clientId, operation_id: d.operationId, destinataires: d.destinataires, copies: d.copies, objet: d.objet, corps: d.corps, pieces_jointes: d.pieces, cle_idempotence: d.cle,
  }).select('id, client_id, objet, expediteur').single()
  // Double clic, ou demande répétée après une coupure : le premier envoi, sans rien renvoyer. Cherché quel que soit le refus : la
  // base contrôle les pièces, les adresses et la limite par heure avant la clé, et dirait « pas parti » d'un mail parti
  if (error) return await dejaInscrit(supabase, d.cle) ?? { id: null, statut: 'echec', code: codeBase(error), simule: false }

  const simule = mode !== 'reel'
  let resultat: ResultatEnvoi
  try {
    const [pieces, { signataire, image }, contacts] = await Promise.all([
      lirePieces(supabase, d.pieces), lireSignataire(supabase, utilisateur),
      supabase.from('contacts').select('prenom, nom, email').eq('client_id', mail.client_id).in('email', d.destinataires),
      verifierService(mail.id),
    ])
    const poids = pieces.reduce((s, p) => s + p.contenu.length, 0) + Math.ceil((image?.contenu.length ?? 0) * 0.75)
    resultat = poids > TAILLE_MAX_MAIL
      ? { statut: 'echec', code: 'mail_trop_lourd', detail: `${poids} octets`, reference: null }
      : await partir(mode, preuve, {
        id: mail.id, boite: mail.expediteur, copies: d.copies, objet: mail.objet, pieces, html: corpsHtml(d.corps, signatureHtml(signataire, image)),
        destinataires: d.destinataires.map((adresse) => {
          const c = contacts.data?.find((x) => x.email === adresse)
          return { adresse, nom: c ? [c.prenom, c.nom].filter(Boolean).join(' ') : null }
        }),
        image: image && { cid: CID_SIGNATURE, type: image.type, base64: image.contenu },
      })
  } catch (err) {
    // Avant l'envoi : rien n'est parti (envoyerParGraph ne lève rien)
    resultat = { statut: 'echec', code: err instanceof Refus ? err.code : 'refus', detail: err instanceof Error ? err.message : 'préparation', reference: null }
  }
  if (resultat.statut !== 'envoye') console.error(`[mails] ${resultat.statut} : ${mail.id}, ${resultat.detail}${resultat.reference ? `, demande ${resultat.reference}` : ''}`)
  await noter(mail.id, resultat, simule)
  return { id: mail.id, statut: resultat.statut, code: resultat.statut === 'echec' ? resultat.code : null, simule }
}
