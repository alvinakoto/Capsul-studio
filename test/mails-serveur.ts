// Mails aux clients (sprint 5, étape 3), côté serveur. Lancer avec : npx tsx test/mails-serveur.ts
//   1. Envoi par Microsoft contre un faux serveur : demande exacte, jeton gardé puis renouvelé, chaque réponse classée,
//      jamais deux envois, jamais de donnée de client dans le journal.
//   2. Mode d'envoi d'après les variables du serveur.
//   3. Fiche allégée : photos réduites et tournées, carte aplatie, image illisible laissée telle quelle.
//   4. Signature : image refaite sur fond blanc, une photo trop lourde réduite jusqu'à tenir, le reste refusé.
// Données inventées ; rien ne sort de la machine.

import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { FauxMicrosoft } from './faux-microsoft'
import { envoyerParGraph, oublierJetons, presenter, type AccesGraph, type MessageGraph } from '../lib/microsoft/graph'
import type { FicheData } from '../lib/pdf/types'
import { allegerFiche } from '../lib/serveur/allegerFiche'
import { SIGNATURE_BASE64_MAX } from '../lib/data/signature'
import { refaireSignature } from '../lib/serveur/imageSignature'
import { modeMails, preuveVercel } from '../lib/serveur/modeMails'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu), b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}

/** Jeton de Vercel tel qu'il est fait : trois morceaux, celui du milieu dit d'où il vient. */
const PREUVE = `entete.${Buffer.from(JSON.stringify({ iss: 'https://oidc.vercel.com/capsul-studio', sub: 'owner:capsul-studio:project:capsul-studio:environment:preview', aud: 'https://vercel.com/capsul-studio' })).toString('base64url')}.signature`
const message: MessageGraph = {
  id: '1d000000-0000-4000-8000-000000000001', boite: 'quentin@capsul-france.com', objet: 'Deux biens pour votre projet à Reims', html: '<p>Bonjour Nora,</p>',
  destinataires: [{ adresse: 'nora@example.com', nom: 'Nora Lambert' }, { adresse: 'hugo@example.com' }], copies: ['notaire@etude.fr'],
  pieces: [{ nom: 'Fiche 14 rue de Courcelles.pdf', type: 'application/pdf', contenu: Buffer.from('%PDF-1.4 essai') }],
  image: { cid: 'signature-capsul', type: 'image/png', base64: 'AAAA' },
}

async function microsoft() {
  const faux = new FauxMicrosoft()
  const url = await faux.demarrer()
  const attentes: number[] = []
  const acces: AccesGraph = { tenant: 'tenant-essai', client: 'client-essai', preuve: PREUVE, connexion: url, graph: url, attendre: async (ms) => { attentes.push(ms) } }
  const envoyer = (reponses: string[] = [], a: Partial<AccesGraph> = {}) => {
    faux.reponses = reponses
    faux.recus = []
    attentes.length = 0
    return envoyerParGraph({ ...acces, ...a }, message)
  }

  verifier('Accepté : envoyé, avec la référence de Microsoft', await envoyer(), { statut: 'envoye', reference: 'demande-1' })
  const [recu] = faux.recus
  verifier('… depuis la boîte de la personne', [recu.boite, recu.jeton], ['quentin@capsul-france.com', 'Bearer jeton-1'])
  verifier('… la demande, mot pour mot', recu.message, {
    message: {
      subject: 'Deux biens pour votre projet à Reims', body: { contentType: 'HTML', content: '<p>Bonjour Nora,</p>' },
      toRecipients: [{ emailAddress: { address: 'nora@example.com', name: 'Nora Lambert' } }, { emailAddress: { address: 'hugo@example.com' } }],
      ccRecipients: [{ emailAddress: { address: 'notaire@etude.fr' } }],
      internetMessageHeaders: [{ name: 'X-Capsul-Email-Id', value: message.id }],
      attachments: [
        { '@odata.type': '#microsoft.graph.fileAttachment', name: 'Fiche 14 rue de Courcelles.pdf', contentType: 'application/pdf', contentBytes: Buffer.from('%PDF-1.4 essai').toString('base64') },
        { '@odata.type': '#microsoft.graph.fileAttachment', name: 'signature.png', contentType: 'image/png', contentBytes: 'AAAA', contentId: 'signature-capsul', isInline: true },
      ],
    },
    saveToSentItems: true,
  })
  verifier('Échange du jeton : preuve de Vercel, sans secret', Object.fromEntries(faux.jetonsDemandes[0]), {
    client_id: 'client-essai', scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials',
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: PREUVE,
  })
  await envoyer()
  verifier('Jeton gardé d’un mail à l’autre', faux.jetonsDemandes.length, 1)
  verifier('Jeton refusé : un neuf, puis le mail part', [(await envoyer(['401'])).statut, faux.recus.length, faux.recus[0]?.jeton, faux.jetonsDemandes.length], ['envoye', 1, 'Bearer jeton-2', 2])
  verifier('… refusé deux fois : liaison en panne', await envoyer(['401', '401']).then((r) => [r.statut, 'code' in r && r.code]), ['echec', 'liaison_en_panne'])

  const classer = async (r: string[]) => { const x = await envoyer(r); return [x.statut, 'code' in x ? x.code : null, faux.recus.length, attentes.length] }
  verifier('Adresse refusée', await classer(['400']), ['echec', 'adresse_refusee', 0, 0])
  verifier('Boîte hors du groupe', await classer(['403']), ['echec', 'boite_non_autorisee', 0, 0])
  verifier('Boîte inconnue', await classer(['404']), ['echec', 'boite_introuvable', 0, 0])
  verifier('Trop lourd', await classer(['413']), ['echec', 'mail_trop_lourd', 0, 0])
  verifier('Trop d’envois : attend, puis part', await classer(['429']), ['envoye', null, 1, 1])
  verifier('… l’attente demandée par Microsoft', attentes, [1000])
  verifier('… au troisième refus, le dit', await classer(['429', '429', '429']), ['echec', 'microsoft_occupe', 0, 2])
  faux.attente = '60'
  verifier('… une minute à attendre : on ne fait pas patienter la personne', await classer(['429']), ['echec', 'microsoft_occupe', 0, 0])
  faux.attente = '1'
  verifier('Erreur chez Microsoft après réception : incertain, jamais renvoyé', await classer(['500', '202']), ['incertain', null, 0, 0])
  verifier('… délai dépassé chez eux, service indisponible', [await classer(['504', '202']), await classer(['503', '202'])], [['incertain', null, 0, 0], ['incertain', null, 0, 0]])
  verifier('Boîte pleine, limite du jour : dit comme tel, pas « boîte non reliée »', [await classer(['403:ErrorQuotaExceeded']), await classer(['403:ErrorSubmissionQuotaExceeded']), await classer(['507'])], Array(3).fill(['echec', 'boite_pleine', 0, 0]))
  verifier('Débit dépassé, demande inconnue : rien n’est parti', [await classer(['509']), await classer(['501'])], [['echec', 'microsoft_occupe', 0, 0], ['echec', 'refus', 0, 0]])
  verifier('Coupure en plein envoi : incertain', await classer(['coupure', '202']), ['incertain', null, 0, 0])
  // Délai ramené à presque rien : la demande est partie, la réponse ne vient pas
  const presse: typeof fetch = (u, i) => fetch(u, { ...i, signal: String(u).includes('sendMail') ? AbortSignal.timeout(150) : i?.signal })
  verifier('Aucune réponse : incertain', await envoyer(['muet'], { fetch: presse }).then((r) => [r.statut, 'detail' in r && r.detail]), ['incertain', 'envoi : TimeoutError'])

  verifier('Microsoft injoignable : rien n’est parti', await envoyer([], { graph: 'http://127.0.0.1:59871' }).then((r) => [r.statut, 'code' in r && r.code]), ['echec', 'liaison_en_panne'])
  oublierJetons()
  faux.jetonRefuse = true
  const refuse = await envoyer()
  verifier('Échange du jeton refusé (justificatif mal saisi)', refuse, { statut: 'echec', code: 'liaison_en_panne', detail: 'jeton : 400, invalid_client, 700213 ; présenté : émetteur https://oidc.vercel.com/capsul-studio, sujet owner:capsul-studio:project:capsul-studio:environment:preview, audience https://vercel.com/capsul-studio', reference: null })
  verifier('… preuve illisible : dit aussi, jamais recopiée', await envoyer([], { preuve: 'pas-un-jeton', client: 'autre' }).then((r) => 'detail' in r && r.detail), 'jeton : 400, invalid_client, 700213 ; preuve illisible')
  oublierJetons()
  verifier('Connexion injoignable', await envoyer([], { connexion: 'http://127.0.0.1:59871' }).then((r) => 'detail' in r && r.detail), 'jeton : ECONNREFUSED')
  faux.jetonRefuse = false

  // Le journal ne porte que des codes : ni adresse, ni objet, ni nom de pièce
  const details: string[] = []
  for (const r of ['400', '403', '404', '413', '500', 'coupure']) { const x = await envoyer([r]); if ('detail' in x) details.push(x.detail) }
  verifier('Journal sans donnée de client', details, ['envoi : 400 ErrorInvalidRecipients', 'envoi : 403 ErrorAccessDenied', 'envoi : 404 ErrorInvalidUser', 'envoi : 413 ErrorMessageSizeExceeded', 'envoi : 500 ErrorInternalServerError', details[5]])
  verifier('… coupure', /^envoi : [A-Z_a-z]+$/.test(details[5]), true)
  faux.arreter()
}

function mode() {
  const base = { SUIVI_ACTIF: 'true', SUPABASE_SERVICE_ROLE_KEY: 'x' }
  const relie = { ...base, GRAPH_TENANT_ID: 't', GRAPH_CLIENT_ID: 'c' }
  verifier('Sans variable : les liens d’avant', modeMails(base), 'absent')
  verifier('Suivi éteint : rien', modeMails({ ...relie, SUIVI_ACTIF: 'false', MAILS_OUTLOOK: 'reel', VERCEL_ENV: 'production' }), 'absent')
  verifier('Sans clé de service : rien', modeMails({ ...relie, SUPABASE_SERVICE_ROLE_KEY: undefined, MAILS_OUTLOOK: 'reel', VERCEL_ENV: 'production' }), 'absent')
  verifier('Simulation', modeMails({ ...base, MAILS_OUTLOOK: 'simulation' }), 'simulation')
  verifier('Réel en production', modeMails({ ...relie, MAILS_OUTLOOK: 'reel', VERCEL_ENV: 'production' }), 'reel')
  verifier('… jamais ailleurs', [modeMails({ ...relie, MAILS_OUTLOOK: 'reel', VERCEL_ENV: 'preview' }), modeMails({ ...relie, MAILS_OUTLOOK: 'reel' })], ['simulation', 'simulation'])
  verifier('… ni sans l’application Microsoft', modeMails({ ...base, MAILS_OUTLOOK: 'reel', VERCEL_ENV: 'production' }), 'simulation')
  verifier('Essai : avec sa boîte seulement', [modeMails({ ...relie, MAILS_OUTLOOK: 'essai', MAILS_BOITE_ESSAI: 'a@b.fr' }), modeMails({ ...relie, MAILS_OUTLOOK: 'essai' })], ['essai', 'simulation'])
  verifier('Faute de frappe : rien ne part', modeMails({ ...relie, MAILS_OUTLOOK: 'Reel', VERCEL_ENV: 'production' }), 'absent')

  // Jeton de Vercel : dans les en-têtes, sinon dans le contexte de l'appel, sinon une variable
  const cle = Symbol.for('@vercel/request-context')
  const vide = new Headers()
  verifier('Jeton : aucun', [preuveVercel(vide, {}), presenter(null)], [null, 'jeton de Vercel absent'])
  verifier('Jeton : la variable, en local', preuveVercel(vide, { VERCEL_OIDC_TOKEN: 'v' }), 'v')
  Object.assign(globalThis, { [cle]: { get: () => ({ headers: { 'x-vercel-oidc-token': 'c' } }) } })
  verifier('Jeton : le contexte, puis l’en-tête', [preuveVercel(vide, { VERCEL_OIDC_TOKEN: 'v' }), preuveVercel(new Headers({ 'x-vercel-oidc-token': 'e' }), {})], ['c', 'e'])
  Reflect.deleteProperty(globalThis, cle)
  verifier('Ce que Studio présente, sans la signature du jeton', presenter(PREUVE), 'présenté : émetteur https://oidc.vercel.com/capsul-studio, sujet owner:capsul-studio:project:capsul-studio:environment:preview, audience https://vercel.com/capsul-studio')
}

async function fiche() {
  const bruit = (l: number, h: number) => sharp(Buffer.from(Uint8Array.from({ length: l * h * 3 }, (_, i) => (i * 7919) % 256)), { raw: { width: l, height: h, channels: 3 } })
  const images: Record<string, Buffer> = {
    '/paysage.jpg': await bruit(2400, 1600).jpeg({ quality: 95 }).toBuffer(),
    '/couchee.jpg': await bruit(1600, 1200).jpeg({ quality: 95 }).withMetadata({ orientation: 6 }).toBuffer(),   // photo d'iPhone tenue droite
    '/petite.png': await bruit(300, 200).png().toBuffer(),
    '/carte.png': await sharp({ create: { width: 1200, height: 1500, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer(),
    '/abimee.jpg': Buffer.from('pas une image'),
  }
  const serveur = createServer((req, res) => { const b = images[req.url ?? '']; res.writeHead(b ? 200 : 404); res.end(b) })
  await new Promise<void>((pret) => serveur.listen(0, '127.0.0.1', pret))
  const url = (n: string) => `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/${n}`
  const data = {
    coverPhotoUrl: url('paysage.jpg'), mainPhotoUrl: url('couchee.jpg'), localisationPhotoUrl: url('petite.png'), villePhotoSrc: null,
    secondaryPhotos: Array.from({ length: 8 }, (_, i) => ({ url: url(i === 1 ? 'abimee.jpg' : 'paysage.jpg'), legende: `Pièce ${i}` })),
    villeCarte: { src: url('carte.png'), largeur: 1200, hauteur: 1500 },
  } as unknown as FicheData
  const erreurs = console.error
  console.error = () => undefined   // l'image abîmée s'annonce au journal
  const [legere, serree] = await Promise.all([allegerFiche(data, 'legere'), allegerFiche(data, 'serree')])
  console.error = erreurs
  const lire = async (u: string | null) => { const { width, height, format } = await sharp(Buffer.from(u!.split(',')[1], 'base64')).metadata(); return [width, height, format] }
  verifier('Couverture : 1200 px au plus', await lire(legere.coverPhotoUrl), [1200, 800, 'jpeg'])
  verifier('Photo d’iPhone : remise droite', await lire(legere.mainPhotoUrl), [750, 1000, 'jpeg'])
  verifier('Petite image : jamais agrandie', await lire(legere.localisationPhotoUrl), [300, 200, 'jpeg'])
  verifier('Sans photo de ville : rien', legere.villePhotoSrc, null)
  verifier('Six photos secondaires, avec leurs légendes', [legere.secondaryPhotos.length, legere.secondaryPhotos[5].legende], [6, 'Pièce 5'])
  verifier('Image illisible : laissée telle quelle', legere.secondaryPhotos[1].url, url('abimee.jpg'))
  verifier('Carte : dimensions d’origine gardées pour la mise en page', [legere.villeCarte?.largeur, legere.villeCarte?.hauteur], [1200, 1500])
  const coin = await sharp(Buffer.from(legere.villeCarte!.src.split(',')[1], 'base64')).extract({ left: 2, top: 2, width: 1, height: 1 }).raw().toBuffer()
  verifier('… détourée, elle prend la couleur de son encart', [...coin].map((v, i) => Math.abs(v - [246, 244, 241][i]) <= 2), [true, true, true])
  verifier('Serrée : plus petite encore', await lire(serree.coverPhotoUrl), [1000, 667, 'jpeg'])
  verifier('Fonds légers demandés', legere.allegee, true)
  serveur.close()
}

async function signature() {
  // Texte bleu marine sur fond transparent, comme une signature Outlook
  const texte = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="500"><text x="60" y="260" font-size="120" font-family="sans-serif" fill="#0E2240">Quentin LEGRAND</text></svg>')
  const png = await sharp({ create: { width: 1600, height: 500, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: texte }]).png().toBuffer()
  const nette = await refaireSignature(png)
  verifier('Signature : PNG, à la bonne largeur', [nette?.type, nette?.largeur, nette?.hauteur], ['image/png', 1040, 325])
  const { data, info } = await sharp(Buffer.from(nette!.contenu, 'base64')).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  verifier('… sur fond blanc, lisible en mode sombre', [...data.subarray(0, 4), info.channels], [255, 255, 255, 255, 4])
  // Une photo pleine de détails (bruit) : trop lourde en PNG comme en JPEG pleine taille, elle se réduit jusqu'à tenir
  const bruit = (largeur: number, hauteur: number) => sharp(Buffer.from(Array.from({ length: largeur * hauteur * 3 }, (_, i) => (i * 7919 + (i >> 5) * 104729) % 251)), { raw: { width: largeur, height: hauteur, channels: 3 } })
  const photo = await refaireSignature(await bruit(1040, 1040).jpeg({ quality: 95 }).toBuffer())
  verifier('Photo lourde : gardée, plus petite, dans la limite de la base', [photo?.type, photo !== null && photo.contenu.length <= SIGNATURE_BASE64_MAX, photo !== null && photo.largeur >= 520], ['image/jpeg', true, true])
  verifier('Ni SVG, ni autre chose qu’une image', [await refaireSignature(texte), await refaireSignature(Buffer.from('bonjour'))], [null, null])
}

async function tout() {
  mode()
  await microsoft()
  await fiche()
  await signature()
  console.log(`${verifications} vérifications, ${echecs} échec(s).`)
  process.exit(echecs ? 1 : 0)
}
void tout()
