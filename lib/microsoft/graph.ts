// Envoi d'un mail depuis la boîte Outlook d'une personne de l'équipe (v2, sprint 5, étape 3), par Microsoft Graph.
//
// Sans mot de passe à garder : Vercel remet à chaque appel un jeton qui prouve que la demande vient de Studio en production ;
// Microsoft Entra l'échange contre un jeton d'application valable une heure environ (justificatif fédéré). L'application n'a
// aucune permission dans Entra : dans Exchange, le seul rôle « Application Mail.Send », limité au groupe « Studio
// expéditeurs ». Studio peut envoyer depuis ces boîtes, jamais les lire (scripts/regler-outlook.ps1).
//
// Une demande acceptée (202) n'est pas un mail remis : une adresse fausse revient dans la boîte de l'expéditeur, comme pour
// un mail tapé dans Outlook. Un mail ne part jamais deux fois : on ne recommence que lorsque Microsoft dit n'avoir rien fait
// (429, jeton périmé). Sans réponse, ou sur une erreur de son côté, 503 compris (rien ne prouve qu'il n'a pas pris le mail), le
// résultat est « incertain », et c'est la personne qui regarde ses éléments envoyés. Serveur seulement ; ni 'server-only' ni variable lue ici, pour test/mails-serveur.ts.

export interface AccesGraph {
  tenant: string
  client: string
  /** Jeton de Vercel (en-tête x-vercel-oidc-token). */
  preuve: string
  /** Adresses de Microsoft ; changées seulement par les essais. */
  connexion?: string
  graph?: string
  fetch?: typeof fetch
  attendre?: (ms: number) => Promise<void>
}

export interface PieceGraph { nom: string; type: string; contenu: Buffer }

export interface MessageGraph {
  /** Identifiant du mail dans Studio, pour le retrouver chez Microsoft. */
  id: string
  /** Boîte qui envoie : l'adresse du compte Studio, qui est aussi celle de sa boîte. */
  boite: string
  destinataires: { adresse: string; nom?: string | null }[]
  copies: string[]
  objet: string
  html: string
  pieces: PieceGraph[]
  /** Image de la signature, montrée dans le texte (« cid: »). */
  image?: { cid: string; type: string; base64: string } | null
}

export type ResultatEnvoi =
  | { statut: 'envoye'; reference: string | null }
  /** Sûr de ne pas être parti. `code` : une phrase de lib/data/mails.ts ; `detail` : pour le journal, sans donnée de client. */
  | { statut: 'echec'; code: string; detail: string; reference: string | null }
  | { statut: 'incertain'; detail: string; reference: string | null }

const DELAI_JETON_MS = 10_000
const DELAI_ENVOI_MS = 30_000
/** Essais de plus quand Microsoft demande d'attendre, et attente la plus longue acceptée : la personne est devant l'écran. */
const REPRISES = 2
const ATTENTE_MAX_S = 8

// Jeton gardé en mémoire tant que la fonction vit, par application ; renouvelé cinq minutes avant sa fin.
const jetons = new Map<string, { jeton: string; fin: number }>()
export const oublierJetons = () => jetons.clear()

/** Rien n'est parti : adresse introuvable, connexion refusée ou jamais établie. */
const jamaisConnecte = (err: unknown): boolean => {
  const code = (err as { cause?: { code?: string } } | null)?.cause?.code ?? ''
  return ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code)
}
const nomErreur = (err: unknown): string => {
  const e = err as { name?: string; cause?: { code?: string } } | null
  return e?.cause?.code ?? e?.name ?? 'inconnue'
}

class LiaisonEnPanne extends Error {}

/** Émetteur, sujet et audience de la preuve : le justificatif fédéré d'Entra doit les recopier à la lettre. Rien de secret. */
export function presenter(preuve: string | null): string {
  if (!preuve) return 'jeton de Vercel absent'
  try {
    const { iss, sub, aud } = JSON.parse(Buffer.from(preuve.split('.')[1], 'base64url').toString('utf8')) as Record<string, unknown>
    return `présenté : émetteur ${iss}, sujet ${sub}, audience ${aud}`
  } catch {
    return 'preuve illisible'
  }
}

async function lireJeton(a: AccesGraph, neuf: boolean): Promise<string> {
  const cle = `${a.connexion ?? ''}/${a.tenant}/${a.client}`
  const garde = jetons.get(cle)
  if (!neuf && garde && garde.fin - 5 * 60_000 > Date.now()) return garde.jeton
  let reponse: Response
  try {
    reponse = await (a.fetch ?? fetch)(`${a.connexion ?? 'https://login.microsoftonline.com'}/${encodeURIComponent(a.tenant)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: a.client, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials',
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: a.preuve,
      }),
      signal: AbortSignal.timeout(DELAI_JETON_MS),
    })
  } catch (err) {
    throw new LiaisonEnPanne(`jeton : ${nomErreur(err)}`)
  }
  const corps = await reponse.json().catch(() => null) as { access_token?: unknown; expires_in?: unknown; error?: unknown; error_codes?: unknown } | null
  if (!reponse.ok || typeof corps?.access_token !== 'string') {
    // Code d'Entra seulement (« invalid_client, 700213 ») : la description répète le sujet du jeton
    throw new LiaisonEnPanne(`jeton : ${[reponse.status, corps?.error, corps?.error_codes].flat().filter(Boolean).join(', ')} ; ${presenter(a.preuve)}`)
  }
  jetons.set(cle, { jeton: corps.access_token, fin: Date.now() + (Number(corps.expires_in) || 3600) * 1000 })
  return corps.access_token
}

const personne = (adresse: string, nom?: string | null) => ({ emailAddress: { address: adresse, ...(nom ? { name: nom } : {}) } })

/** Corps de la demande, tel que Microsoft le reçoit. */
export function corpsDemande(m: MessageGraph): string {
  return JSON.stringify({
    message: {
      subject: m.objet,
      body: { contentType: 'HTML', content: m.html },
      toRecipients: m.destinataires.map((d) => personne(d.adresse, d.nom)),
      ccRecipients: m.copies.map((c) => personne(c)),
      internetMessageHeaders: [{ name: 'X-Capsul-Email-Id', value: m.id }],
      attachments: [
        ...m.pieces.map((p) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: p.nom, contentType: p.type, contentBytes: p.contenu.toString('base64') })),
        ...(m.image ? [{ '@odata.type': '#microsoft.graph.fileAttachment', name: `signature.${m.image.type === 'image/png' ? 'png' : 'jpg'}`, contentType: m.image.type, contentBytes: m.image.base64, contentId: m.image.cid, isInline: true }] : []),
      ],
    },
    saveToSentItems: true,
  })
}

/** Refus de Microsoft → phrase de lib/data/mails.ts. */
function codeRefus(statut: number, erreur: string): string {
  if (/InvalidRecipients|InvalidEmailAddress/i.test(erreur)) return 'adresse_refusee'
  if (statut === 413 || /SizeExceeded|RequestEntityTooLarge/i.test(erreur)) return 'mail_trop_lourd'
  // Boîte pleine ou limite d'envoi du jour : aussi en 403, comme une boîte hors du groupe (ErrorAccessDenied)
  if (statut === 507 || /Quota/i.test(erreur)) return 'boite_pleine'
  if (statut === 403) return 'boite_non_autorisee'
  if (statut === 404) return 'boite_introuvable'
  if (statut === 429 || statut === 509) return 'microsoft_occupe'
  return statut === 401 ? 'liaison_en_panne' : 'refus'
}

/** Erreurs 5xx qui disent pourquoi rien n'a été fait : demande inconnue, boîte pleine, débit dépassé. */
const REFUS_SURS = [501, 507, 509]

export async function envoyerParGraph(a: AccesGraph, m: MessageGraph): Promise<ResultatEnvoi> {
  const corps = corpsDemande(m)
  const attendre = a.attendre ?? ((ms: number) => new Promise<void>((suite) => setTimeout(suite, ms)))
  let jetonNeuf = false
  for (let essai = 0; ; essai++) {
    let jeton: string
    try {
      jeton = await lireJeton(a, jetonNeuf)
    } catch (err) {
      return { statut: 'echec', code: 'liaison_en_panne', detail: err instanceof Error ? err.message : String(err), reference: null }
    }
    let reponse: Response
    try {
      reponse = await (a.fetch ?? fetch)(`${a.graph ?? 'https://graph.microsoft.com'}/v1.0/users/${encodeURIComponent(m.boite)}/sendMail`, {
        method: 'POST',
        headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json', 'client-request-id': m.id, 'return-client-request-id': 'true' },
        body: corps,
        signal: AbortSignal.timeout(DELAI_ENVOI_MS),
      })
    } catch (err) {
      if (jamaisConnecte(err)) return { statut: 'echec', code: 'liaison_en_panne', detail: `envoi : ${nomErreur(err)}`, reference: null }
      return { statut: 'incertain', detail: `envoi : ${nomErreur(err)}`, reference: null }
    }
    const reference = reponse.headers.get('request-id')
    if (reponse.status === 202) return { statut: 'envoye', reference }

    const lue = await reponse.json().catch(() => null) as { error?: { code?: unknown } } | null
    const erreur = typeof lue?.error?.code === 'string' ? lue.error.code : ''
    const detail = `envoi : ${reponse.status} ${erreur}`.trim()
    // Jeton refusé (renouvelé entre-temps, droits changés) : un neuf, une fois
    if (reponse.status === 401 && !jetonNeuf) {
      jetonNeuf = true
      continue
    }
    if (reponse.status === 429 && essai < REPRISES) {
      const secondes = Number(reponse.headers.get('retry-after')) || 2
      if (secondes <= ATTENTE_MAX_S) {
        await attendre(secondes * 1000)
        continue
      }
    }
    // Réponse inattendue, ou panne après réception : le mail est peut-être parti
    if (reponse.ok || (reponse.status >= 500 && !REFUS_SURS.includes(reponse.status))) return { statut: 'incertain', detail, reference }
    return { statut: 'echec', code: codeRefus(reponse.status, erreur), detail, reference }
  }
}
