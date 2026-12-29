// Fichiers de Notion vers les documents de Studio (scripts/reprise-notion/fichiers.ts), sans Notion ni base Supabase :
//   npx tsx test/reprise-fichiers.ts
//   REPRISE_PG_TEST=postgres://postgres:postgres@<ip du conteneur capsul-pg>:5432/capsul_reprise_fichiers npx tsx test/reprise-fichiers.ts
// La seconde forme ajoute la reprise elle-même, sur une base du banc où les migrations sont appliquées (test/rls/lancer.sh
// --db capsul_reprise_fichiers --migrations-seules), avec un faux Notion et un faux stockage. Jamais une base Supabase.
//   1. Règles : identité d'un fichier, type, format lu dans le contenu, nom, tri, plan.
//   2. Réseau : téléchargement vérifié, nouvel essai, lien expiré, fichier trop gros ; tâches menées à plusieurs.
//   3. Reprise : simulation, écriture, relance, changements dans Notion et dans Studio, refus, coupure, retrait.
//   4. Sauvegarde mensuelle (scripts/sauvegarder-documents.ts).
// Données inventées.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import postgres from 'postgres'
import { COLONNES, type CodeBase } from '../scripts/reprise-notion/bases'
import { canonique, connexionSuspecte, sha256 } from '../scripts/reprise-notion/commun'
import { rapportFichiers, reprendreFichiers, retirerFichiers, telechargerFichier, type BilanFichiers } from '../scripts/reprise-notion/fichiers'
import {
  COLONNES_DE_FICHIERS, categorieFichier, colonneInconnue, disparusDeNotion, examiner, formatDuContenu, idDocument, nomDocument, numeroFichier, planifierFichiers, sourceDuLien, trierFichiers,
  type Contenu, type DocumentExistant, type DocumentRepris, type FichierListe,
} from '../scripts/reprise-notion/import-fichiers'
import { ErreurNotion, type ClientNotion, type ObjetNotion } from '../scripts/reprise-notion/notion'
import { listerPourSauvegarde, sauvegarder, type DocumentASauver } from '../scripts/sauvegarder-documents'
import { avecReprise, clefSuspecte, empreinteFichier, enParallele, stockageSupabase, type Stockage } from '../scripts/stockage'

let echecs = 0
let verifications = 0
function verifier(libelle: string, obtenu: unknown, attendu: unknown) {
  verifications++
  const a = JSON.stringify(obtenu), b = JSON.stringify(attendu)
  if (a !== b) { echecs++; console.error(`❌ ${libelle} : ${a}, attendu ${b}`) }
}

const P = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const pdf = (texte: string) => Buffer.from(`%PDF-1.4\n${texte}\n%%EOF`)
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('image')])
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('image')])
const zip = (contenu: string) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(contenu)])

// ─── 1. Règles ────────────────────────────────────────────────────────────────────────────────────────────────

const fichier = (page: number, nom: string, o: Partial<FichierListe> = {}): FichierListe => ({
  base: 'suivi_projets', page_id: P(page), propriete: 'Devis validés', rang: 0, nom, externe: false, source: sha256(`${page}:${nom}`), ...o,
})
const contenu = (texte: string): Contenu => ({ sha256: empreinteFichier(pdf(texte)), taille: pdf(texte).length, extension: 'pdf', mime: 'application/pdf' })

function testsRegles() {
  const source = (fichierId: string, nom: string, signature: string) => sourceDuLien(`https://prod-files-secure.s3.us-west-2.amazonaws.com/${P(1)}/${fichierId}/${nom}?X-Amz-Signature=${signature}&X-Amz-Date=1`)
  verifier('Identité d\'un fichier : la même quand la signature ou le nom change, une autre à chaque nouvel envoi', [
    source(P(2), 'devis.pdf', 'a') === source(P(2), 'devis.pdf', 'b'), source(P(2), 'devis.pdf', 'a') === source(P(2), 'Devis%20signe.pdf', 'a'), source(P(2), 'devis.pdf', 'a') === source(P(3), 'devis.pdf', 'a'),
    /^[0-9a-f]{12}$/.test(numeroFichier(source(P(2), 'devis.pdf', 'a'))),
  ], [true, true, false, true])
  verifier('Identité : un lien d\'une autre forme se reconnaît à son chemin entier', [source('f1', 'a.pdf', '1') === source('f1', 'a.pdf', '2'), source('f1', 'a.pdf', '1') === source('f1', 'b.pdf', '1'), sourceDuLien(null) === sourceDuLien('')], [true, false, true])
  const id = idDocument(P(1), 'a'.repeat(64))
  verifier('Identifiant d\'un document : un UUID, le même à chaque passage, un autre pour une autre page ou un autre contenu', [
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id), id === idDocument(P(1), 'a'.repeat(64)), id === idDocument(P(2), 'a'.repeat(64)), id === idDocument(P(1), 'b'.repeat(64)),
  ], [true, true, false, false])

  verifier('Chaque colonne de fichiers de l\'inventaire a son type de document', Object.keys(COLONNES_DE_FICHIERS).sort(),
    Object.entries(COLONNES).flatMap(([base, colonnes]) => Object.entries(colonnes).filter(([, c]) => c.type === 'files').map(([nom]) => `${base}:${nom}`)).sort())
  const type = (propriete: string, nom: string, base: CodeBase = 'suivi_projets') => categorieFichier({ base, propriete, nom })
  verifier('Type : le nom l\'emporte dans « Devis validés », jamais dans les deux autres colonnes', [
    type('Devis validés', 'Devis Dupont.pdf'), type('Devis validés', 'Facture 12.pdf'), type('Devis validés', 'Plan RDC.pdf'), type('Devis validés', 'Dupont 12 rue de Vesle.pdf'),
    type('Devis validés', 'IMG_1234.jpg'), type('Fiche projet', 'Facture rue du Plan.pdf'), type('Fiche de renseignements', 'Devis.pdf', 'clients_recherche'),
    type('(contenu)', 'Compromis signé.pdf'), type('(contenu)', 'Sans rapport.pdf'), type('Devis validés', 'Offre de prêt.pdf'),
  ], ['devis', 'facture', 'plan', 'devis', 'devis', 'fiche_projet', 'fiche_renseignements', 'compromis', 'autre', 'financement'])

  verifier('Type : un nom de pièce confidentielle l\'emporte dans toutes les colonnes', [
    type('Fiche projet', 'Offre de prêt signée.pdf'), type('Fiche projet', 'Avis d\'imposition 2025.pdf'), type('Fiche projet', 'Fiche client.pdf'), type('Fiche de renseignements', 'Offre de prêt.pdf', 'clients_recherche'), type('Fiche projet', 'Plan RDC.pdf'),
  ], ['financement', 'financement', 'fiche_renseignements', 'financement', 'fiche_projet'])
  verifier('Colonne inconnue : ajoutée ou renommée dans Notion ; jamais le texte d\'une page', [
    colonneInconnue({ base: 'clients_recherche', propriete: 'Fiches de renseignements' }), colonneInconnue({ base: 'clients_recherche', propriete: 'Fiche de renseignements' }), colonneInconnue({ base: 'clients_recherche', propriete: '(contenu)' }),
  ], [true, false, false])

  const format = (nom: string, o: Buffer) => formatDuContenu(nom, o)?.extension ?? null
  verifier('Format lu dans le contenu, pas dans le nom', [
    format('devis.pdf', pdf('a')), format('devis', Buffer.concat([Buffer.from('\ufeff\n'), pdf('a')])), format('photo.png', JPEG), format('photo.jpeg', JPEG), format('image.jpg', PNG),
    format('image.webp', Buffer.from('RIFF0000WEBPVP8 ')), format('devis.docx', zip('…word/document.xml…')), format('tableau.zip', zip('…xl/workbook.xml…')), format('photos.zip', zip('photo.jpg')),
    format('ancien.doc', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1])), format('mail.msg', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1])), format('photo.heic', Buffer.from('\0\0\0\x18ftypheic')), format('faux.pdf', Buffer.from('<html>erreur</html>')),
  ], ['pdf', 'pdf', 'jpg', 'jpeg', 'png', 'webp', 'docx', 'xlsx', null, 'doc', null, null, null])
  const refus = (o: Buffer) => { const r = examiner(fichier(1, 'x.pdf'), o, empreinteFichier(o)); return 'code' in r ? r.code : r.mime }
  verifier('Refus : vide, trop gros, format ; sinon son type', [refus(Buffer.alloc(0)), refus(Buffer.concat([pdf('a'), Buffer.alloc(50 * 1024 * 1024)])), refus(Buffer.from('texte')), refus(pdf('a'))],
    ['fichier_vide', 'fichier_trop_gros', 'format_refuse', 'application/pdf'])

  verifier('Nom : gardé ; celui du type quand il ne dit rien ; jamais deux fois le même au même dossier', [
    nomDocument('Devis Dupont.pdf', 'devis', []), nomDocument('IMG_1234.jpg', 'devis', []), nomDocument('scan0012.pdf', 'devis', ['Devis.jpg']), nomDocument('Devis Dupont.pdf', 'devis', ['devis dupont.PDF']),
    nomDocument('Devis Dupont.pdf', 'devis', ['Devis Dupont.pdf', 'Devis Dupont (2).pdf']), nomDocument('  ', 'autre', []), nomDocument('image.png', 'autre', ['image.png']),
  ], ['Devis Dupont.pdf', 'Devis.jpg', 'Devis 2.pdf', 'Devis Dupont (2).pdf', 'Devis Dupont (3).pdf', 'Document', 'image (2).png'])
  const long = `${'Mur porteur '.repeat(25)}.pdf`
  const deux = nomDocument(long, 'devis', [nomDocument(long, 'devis', [])])
  verifier('Nom de plus de 200 caractères : coupé, extension et numéro gardés', [nomDocument(long, 'devis', []).length <= 200, nomDocument(long, 'devis', []).endsWith('.pdf'), deux.length <= 200, deux.endsWith(' (2).pdf')], [true, true, true, true])

  // Plan
  const dossiers = new Map([['suivi_projets:' + P(1), { clientId: 'c1', operationId: 'o1' }], ['suivi_projets:' + P(2), { clientId: 'c1', operationId: 'o2' }], ['clients_recherche:' + P(3), { clientId: 'c1', operationId: null }]])
  const creeLe = new Map([['suivi_projets:' + P(1), '2025-01-01'], ['suivi_projets:' + P(2), '2025-02-02'], ['clients_recherche:' + P(3), '2025-03-03']])
  const plan = (t: [FichierListe, string][], repris: DocumentRepris[] = [], documents: DocumentExistant[] = []) => planifierFichiers(t.map(([f, x]) => ({ fichier: f, contenu: contenu(x) })), { dossiers, creeLe, repris, documents })
  const a = fichier(1, 'Devis A.pdf'), b = fichier(1, 'Facture B.pdf', { rang: 1 }), a2 = fichier(2, 'Devis A.pdf'), fiche = fichier(3, 'image.png', { base: 'clients_recherche', propriete: 'Fiche de renseignements' })
  const p1 = plan([[a, 'A'], [b, 'B'], [a2, 'A'], [fiche, 'F']])
  verifier('Plan : une ligne par fichier, au dossier de sa page, à la date de sa page, confidentielle s\'il le faut', p1.nouveaux.map(({ ligne: l }) => [l.client_id, l.operation_id, l.categorie, l.nom, l.confidentiel, l.created_at, l.statut]), [
    ['c1', 'o1', 'devis', 'Devis A.pdf', false, '2025-01-01', 'disponible'], ['c1', 'o1', 'facture', 'Facture B.pdf', false, '2025-01-01', 'disponible'],
    ['c1', 'o2', 'devis', 'Devis A.pdf', false, '2025-02-02', 'disponible'], ['c1', null, 'fiche_renseignements', 'Fiche de renseignements.png', true, '2025-03-03', 'disponible'],
  ])
  verifier('Plan : chemin de stockage sans accent sous l\'identifiant, référence propre à la page et au contenu, rangs qui se suivent', [
    p1.nouveaux.every(({ ligne: l }) => l.storage_path.startsWith(`${l.id}/`) && /^[^/]+\/[a-z0-9-]+\.pdf$/.test(l.storage_path)), new Set(p1.nouveaux.map((n) => n.ligne.notion_ref)).size, p1.correspondances.map((c) => c.rang),
  ], [true, 4, [0, 1, 0, 0]])

  const texte = plan([[fichier(3, 'image.png', { base: 'clients_recherche', propriete: '(contenu)' }), 'X'], [fichier(1, 'image.png', { propriete: '(contenu)' }), 'Y']])
  verifier('Plan : du texte d\'une page, un fichier que rien ne range est confidentiel chez un client, pas dans une opération', texte.nouveaux.map(({ ligne: l }) => [l.categorie, l.operation_id, l.confidentiel]), [['autre', null, true], ['autre', 'o1', false]])

  const repris: DocumentRepris[] = p1.correspondances.map((c) => ({ ...c }))
  const existants: DocumentExistant[] = p1.nouveaux.map(({ ligne: l }) => ({ id: l.id, client_id: l.client_id, operation_id: l.operation_id, nom: l.nom, sha256: l.sha256, taille_octets: l.taille_octets, storage_path: l.storage_path, corbeille: false }))
  const etats = (l: FichierListe[], sauf: string[] = []) => trierFichiers(l, repris, new Set(sauf)).map((f) => f.etat)
  const neuf = fichier(1, 'Devis C.pdf', { rang: 2 })
  verifier('Tri : renommé ou déplacé dans la page, un fichier déjà repris le reste ; un nouveau se télécharge', etats([{ ...b, rang: 0, nom: 'Autre nom.pdf' }, { ...a, rang: 1 }, neuf]), ['deja_repris', 'deja_repris', 'a_telecharger'])
  verifier('Tri : laissé de côté, lien externe, pièce d\'identité', etats([neuf, { ...neuf, externe: true }, fichier(1, 'CNI recto.jpg')], [numeroFichier(neuf.source)]).concat(etats([{ ...neuf, externe: true }])), ['laisse', 'laisse', 'piece_identite', 'externe'])
  const renvoye = { ...a, source: sha256('nouvel envoi') }
  verifier('Plan : même contenu envoyé de nouveau sur la même page, déjà repris', (() => { const p = plan([[renvoye, 'A']], repris, existants); return [p.nouveaux.length, p.dejaRepris.length, p.correspondances.length] })(), [0, 1, 0])
  verifier('Plan : document effacé pour de bon dans Studio, jamais recréé (sa correspondance reste)', plan([[renvoye, 'A']], repris, existants.slice(1)).nouveaux.length, 0)
  const remplace = plan([[{ ...a, source: sha256('remplacé') }, 'A bis']], repris, existants)
  verifier('Plan : remplacé par un autre fichier du même nom, un nouveau document au nom distinct, au rang suivant', [remplace.nouveaux.map((n) => n.ligne.nom), remplace.correspondances.map((c) => c.rang)], [['Devis A (2).pdf'], [2]])
  const main: DocumentExistant = { id: 'studio-1', client_id: 'c1', operation_id: 'o1', nom: 'Déposé à la main.pdf', sha256: contenu('C').sha256, taille_octets: 1, storage_path: 'x', corbeille: false }
  const relie = plan([[neuf, 'C'], [fichier(2, 'Devis C.pdf'), 'C']], [], [main])
  verifier('Plan : déjà ajouté à la main au même dossier, relié sans doublon ; dans une autre opération, un document de plus', [
    relie.identiques.map((i) => i.document), relie.correspondances.map((c) => [c.cible_id === 'studio-1', c.valeurs.range === null]), relie.nouveaux.map((n) => n.ligne.operation_id),
  ], [['studio-1'], [[true, true], [false, false]], ['o2']])
  const jetee = plan([[neuf, 'C']], [], [{ ...main, corbeille: true }])
  verifier('Plan : la copie ajoutée à la main est à la corbeille, le fichier de Notion entre au dossier quand même', [jetee.identiques.length, jetee.nouveaux.map((n) => n.ligne.nom)], [0, ['Devis C.pdf']])
  const deuxTypes = plan([[fichier(1, 'Fiche de renseignements.pdf'), 'C'], [neuf, 'C']])
  verifier('Plan : le même contenu sous deux types sur une page, un seul document (le premier)', [deuxTypes.nouveaux.map((n) => n.ligne.categorie), deuxTypes.identiques.length, new Set(deuxTypes.correspondances.map((c) => c.cible_id)).size], [['fiche_renseignements'], 1, 1])
  const doublon = plan([[neuf, 'C'], [fichier(1, 'Devis C copie.pdf', { rang: 3 }), 'C']])
  verifier('Plan : le même contenu deux fois sur une page, un seul document, deux correspondances', [doublon.nouveaux.length, doublon.identiques.length, new Set(doublon.correspondances.map((c) => c.cible_id)).size, doublon.correspondances.map((c) => c.rang)], [1, 1, 1, [0, 1]])
  verifier('Retirés de Notion : ceux des pages relues dont ni l\'envoi ni le contenu n\'y est plus', [
    disparusDeNotion([b], repris, new Set(['suivi_projets:' + P(1)]), new Map()).map((d) => d.rang), disparusDeNotion([b, renvoye], repris, new Set(['suivi_projets:' + P(1)]), new Map([[renvoye.source, contenu('A').sha256]])).length,
    disparusDeNotion([], repris, new Set(), new Map()).length,
  ], [[0], 0, 0])
}

// ─── 2. Réseau ────────────────────────────────────────────────────────────────────────────────────────────────

async function testsReseau() {
  const octets = pdf('devis')
  const reponses = (...liste: (() => Response | Promise<Response>)[]) => { let i = 0; const appels = { n: 0 }; return { appels, impl: (async () => { appels.n++; return liste[Math.min(i++, liste.length - 1)]() }) as typeof fetch } }
  const bonne = (entetes: Record<string, string> = {}) => () => new Response(octets, { headers: { etag: `"${'0'.repeat(32)}"`, 'content-length': String(octets.length), ...entetes } })
  const pauses: number[] = []
  const pause = async (ms: number) => { pauses.push(ms) }
  const essai = async (r: ReturnType<typeof reponses>) => { try { return (await telechargerFichier('https://x/y', r.impl, pause)).equals(octets) } catch (e) { return `${(e as Error).constructor.name} ${(e as Error).message}` } }

  const coupe = reponses(() => { throw new TypeError('fetch failed') }, () => new Response('', { status: 503 }), bonne())
  verifier('Téléchargement : coupure puis erreur du serveur, le troisième essai aboutit', [await essai(coupe), coupe.appels.n, pauses], [true, 3, [1000, 2000]])
  const court = reponses(bonne({ 'content-length': String(octets.length + 10) }))
  verifier('Téléchargement : plus court qu\'annoncé, refusé après 4 essais ; l\'ETag de Notion, qui n\'est pas l\'empreinte du contenu, ne compte pas', [await essai(court), court.appels.n, await essai(reponses(bonne()))], ['Error fichier incomplet', 4, true])
  const expire = reponses(() => new Response('', { status: 403 }))
  verifier('Téléchargement : lien expiré, rendu tout de suite', [await essai(expire), expire.appels.n], ['LienExpire lien refusé (403)', 1])
  const gros = reponses(bonne({ 'content-length': String(60 * 1024 * 1024) }))
  verifier('Téléchargement : trop gros d\'après l\'annonce, jamais lu', [await essai(gros), gros.appels.n], ['TropGros trop gros', 1])

  const jwt = (o: unknown) => `e30.${Buffer.from(JSON.stringify(o)).toString('base64url')}.x`
  verifier('Clé : secrète acceptée, publique, d\'un autre projet ou illisible refusée', [
    clefSuspecte('sb_secret_abc', 'ref'), clefSuspecte(jwt({ role: 'service_role', ref: 'ref' }), 'ref'), ...[clefSuspecte('sb_publishable_abc', 'ref'), clefSuspecte(jwt({ role: 'anon', ref: 'ref' }), 'ref'), clefSuspecte(jwt({ role: 'service_role', ref: 'autre' }), 'ref'), clefSuspecte('n\'importe quoi', 'ref'), clefSuspecte('', 'ref')].map((x) => x !== null),
  ], [null, null, true, true, true, true, true])
  verifier('Clé mal collée (flèche, espace, tiret long, points de suspension) : refusée avant tout appel, sans jamais être répétée', ['sb_secret_ab\u001b[D', 'sb_secret_a b', 'sb_secret_a\u2014b', 'sb_secret_a\u2026'].map((c) => { const m = clefSuspecte(c, 'ref'); return m !== null && !m.includes('sb_secret') }), [true, true, true, true])

  const ref = 'abcdefghijklmnopqrst'
  const connexions = [`postgresql://postgres:mdp@db.${ref}.supabase.co:5432/postgres`, `postgres://postgres.${ref}:mdp@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require`,
    `postgresql://postgres.${ref}:mdp@aws-0-eu-west-1.pooler.supabase.com:6543/postgres`, `postgresql://postgres:[YOUR-PASSWORD]@db.${ref}.supabase.co:5432/postgres`, 'postgresql://postgres:mdp@db.unautreprojetsupabase.supabase.co:5432/postgres',
    `postgresql://postgres:mdp#1@db.${ref}.supabase.co:5432/postgres`, `https://${ref}.supabase.co`, `postgresql://postgres:${ref}@db.unautreprojetsupabase.supabase.co:5432/postgres`]
  verifier('Connexion : directe ou « session » acceptée ; « transaction », mot de passe absent ou mal encodé, autre projet refusés, sans jamais répéter le mot de passe', [
    connexions.slice(0, 2).map((u) => connexionSuspecte(u, ref)), connexions.slice(2).map((u) => connexionSuspecte(u, ref) !== null), connexions.some((u) => connexionSuspecte(u, ref)?.includes('mdp')),
  ], [[null, null], [true, true, true, true, true, true], false])

  // Le service de stockage répond 400 à presque tout : le vrai statut est dans le corps
  const service = (...liste: [number, unknown][]) => {
    let i = 0
    const appels = { n: 0 }
    const reseau = (async () => { appels.n++; const [statut, corps] = liste[Math.min(i++, liste.length - 1)]; return corps instanceof Buffer ? new Response(new Uint8Array(corps), { status: statut }) : new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json' } }) }) as typeof fetch
    return { appels, stockage: stockageSupabase('https://exemple.test', 'sb_secret_abc', { reseau, pause }) }
  }
  const lecture = async (s: ReturnType<typeof service>) => { try { const r = await s.stockage.lire('a/b.pdf'); return [r === null ? null : r.toString(), s.appels.n] } catch (e) { return [(e as Error).message, s.appels.n] } }
  verifier('Stockage : fichier absent, ou perdu derrière une ligne encore là, rendu comme absent ; engorgement réessayé ; refus définitif rendu tout de suite', [
    await lecture(service([400, { statusCode: '404', error: 'not_found', message: 'Object not found' }])),
    await lecture(service([400, { statusCode: '404', error: 'The specified key does not exist.', code: 'S3Error', message: 'NoSuchKey' }])),
    await lecture(service([400, { statusCode: '503', error: 'Please reduce your request rate.', code: 'S3Error', message: 'SlowDown' }], [200, Buffer.from('contenu')])),
    await lecture(service([400, { statusCode: '403', error: 'Unauthorized', message: 'jwt expired' }])),
  ], [[null, 1], [null, 1], ['contenu', 2], ['Stockage, document a : jwt expired', 1]])
  const presence = async (s: ReturnType<typeof service>) => { try { return await s.stockage.existe('a/b.pdf') } catch (e) { return (e as Error).message } }
  verifier('Stockage : un fichier est cherché lui-même, pas seulement sa ligne ; une panne n\'est pas une absence', [
    await presence(service([206, Buffer.from('%')])), await presence(service([400, { statusCode: '404', code: 'S3Error', message: 'NoSuchKey' }])), await presence(service([500, { statusCode: '500', message: 'panne' }])),
  ], [true, false, 'Stockage, document a : panne'])

  let encours = 0, plusieurs = 0
  const faits: number[] = []
  await enParallele([1, 2, 3, 4, 5, 6, 7], 3, async (n) => { encours++; plusieurs = Math.max(plusieurs, encours); await new Promise((r) => setTimeout(r, 5)); encours--; faits.push(n) })
  verifier('À plusieurs : jamais plus de trois à la fois, tous faits', [plusieurs, faits.sort()], [3, [1, 2, 3, 4, 5, 6, 7]])
  const vus: number[] = []
  let erreur = ''
  try { await enParallele([1, 2, 3, 4, 5, 6], 2, async (n) => { vus.push(n); await new Promise((r) => setTimeout(r, n)); if (n === 2) throw new Error('panne') }) } catch (e) { erreur = (e as Error).message }
  verifier('À plusieurs : une erreur arrête la suite et se rend', [erreur, vus.length < 6], ['panne', true])
  let essais = 0
  try { await avecReprise(async () => { essais++; throw new Error('refus') }, () => true, pause) } catch { /* attendu */ }
  verifier('Reprise : un refus définitif ne se recommence pas', essais, 1)
}

// ─── 3. Reprise sur la base du banc ───────────────────────────────────────────────────────────────────────────

interface FauxFichier { id: string; nom: string; octets: Buffer; externe?: boolean }
type FaussePage = { base: CodeBase; proprietes: Record<string, FauxFichier[]>; corbeille?: boolean; absente?: boolean }

const uuidDe = (id: string) => { const h = sha256(id); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}` }

/** Faux Notion : des pages dont les fichiers changent, des liens signés différents à chaque lecture. */
function fauxNotion(pages: Map<string, FaussePage>) {
  let signature = 0
  const etat = { relues: 0, telecharges: [] as string[], expires: new Set<string>(), pannes: new Set<string>() }
  const lien = (f: FauxFichier) => (f.externe ? `https://exemple.fr/${f.id}` : `https://fichiers.test/${P(999)}/${uuidDe(f.id)}/${encodeURIComponent(f.nom)}?signature=${++signature}`)
  const notion: ClientNotion = {
    appels: () => etat.relues, sourceDeDonnees: async () => { throw new Error('non prévu') }, pagesDeLaSource: async () => [], blocsEnfants: async () => [], elementsDePropriete: async () => [],
    page: async (id) => {
      etat.relues++
      const p = pages.get(id)
      if (!p || p.absente) throw new ErreurNotion('introuvable', 404, 'object_not_found')
      return {
        object: 'page', id, created_time: '2025-01-01T00:00:00.000Z', last_edited_time: '2026-01-01T00:00:00.000Z', in_trash: !!p.corbeille,
        properties: Object.fromEntries(Object.entries(p.proprietes).map(([nom, l]) => [nom, { id: nom, type: 'files', files: l.map((f) => (f.externe ? { name: f.nom, type: 'external', external: { url: lien(f) } } : { name: f.nom, type: 'file', file: { url: lien(f), expiry_time: 'z' } })) }])),
      } as ObjetNotion
    },
  }
  const telecharger = async (url: string) => {
    const fichier = [...pages.values()].flatMap((p) => Object.values(p.proprietes).flat()).find((f) => uuidDe(f.id) === new URL(url).pathname.split('/')[2])!
    const id = fichier.id
    if (etat.expires.has(id)) { etat.expires.delete(id); return telechargerFichier(url, (async () => new Response('', { status: 403 })) as typeof fetch) }
    if (etat.pannes.has(id)) throw new Error('fichier illisible chez Notion')
    etat.telecharges.push(id)
    return fichier.octets
  }
  return { notion, telecharger, etat }
}

/** Faux stockage : les octets en mémoire, et l'objet dans storage.objects, comme le vrai service. */
export function fauxStockage(sql: postgres.Sql) {
  const fichiers = new Map<string, Buffer>()
  const etat = { deposes: 0, lus: 0, panneApres: Infinity, abime: false, ferme: false }
  const stockage: Stockage = {
    verifier: async () => { if (etat.ferme) throw new Error('Stockage privé inaccessible') },
    lire: async (chemin) => { etat.lus++; return fichiers.get(chemin) ?? null },
    existe: async (chemin) => fichiers.has(chemin),
    deposer: async (chemin, octets, type) => {
      if (etat.deposes >= etat.panneApres) throw new Error('stockage en panne')
      etat.deposes++
      fichiers.set(chemin, etat.abime ? octets.subarray(1) : octets)
      await sql`delete from storage.objects where bucket_id = 'documents' and name = ${chemin}`
      await sql`insert into storage.objects (bucket_id, name, metadata) values ('documents', ${chemin}, ${sql.json({ size: octets.length, mimetype: type })})`
    },
    retirer: async (chemins) => { for (const c of chemins) fichiers.delete(c); await sql`delete from storage.objects where bucket_id = 'documents' and name = any(${chemins})` },
  }
  return { stockage, fichiers, etat }
}

const C1 = P(101), C2 = P(102), O1 = P(201), O2 = P(202)

async function testsBase(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  const copies = mkdtempSync(join(tmpdir(), 'reprise-fichiers-'))
  try {
    // Deux clients, deux opérations du premier ; leurs pages, et une page que rien ne relie
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`set local storage.allow_delete_query = 'true'`
      await tx`truncate reprise.anomalies, reprise.correspondances, reprise.notion_brut restart identity`
      for (const t of ['storage.objects', 'public.documents', 'public.taches', 'public.activites', 'public.operation_membres', 'public.operations', 'public.contacts', 'public.clients']) await tx.unsafe(`delete from ${t}`)
      await tx`insert into public.clients (id, nom, origine, notion_id) values (${C1}, 'Camille Exemple', 'inconnue', ${P(3)}), (${C2}, 'Dominique Essai', 'inconnue', ${P(9)})`
      await tx`insert into public.operations (id, client_id, adresse, nature, statut, motif_abandon) values (${O1}, ${C1}, '1 rue des Essais', 'locatif', 'abandonnee', 'doublon'), (${O2}, ${C1}, '2 rue des Essais', 'locatif', 'abandonnee', 'doublon')`
    })
    const f = (id: string, nom: string, texte = id): FauxFichier => ({ id, nom, octets: pdf(texte) })
    const pages = new Map<string, FaussePage>([
      [P(1), { base: 'suivi_projets', proprietes: { 'Devis validés': [f('d1', 'Devis Peinture.pdf'), f('d2', 'Facture acompte.pdf'), f('d3', 'Devis Peinture.pdf')], 'Fiche projet': [f('p1', '1 rue des Essais.pdf')] } }],
      [P(2), { base: 'suivi_projets', proprietes: { 'Devis validés': [f('d4', 'scan0012.pdf')] } }],
      [P(3), { base: 'clients_recherche', proprietes: { 'Fiche de renseignements': [f('r1', 'Camille.pdf'), { ...f('r2', 'image.png'), octets: PNG }] } }],
      [P(4), { base: 'suivi_projets', proprietes: { 'Devis validés': [f('x1', 'Devis perdu.pdf')] } }],
    ])
    const lire = async () => {
      for (const [id, p] of pages) {
        const fichiers = Object.entries(p.proprietes).flatMap(([propriete, l]) => l.map((x, rang) => ({ propriete, rang, nom: x.nom, type: x.externe ? 'external' : 'file' })))
        await sql`insert into reprise.notion_brut (base, page_id, titre, proprietes, fichiers, cree_le, modifie_le, empreinte)
                  values (${p.base}, ${id}, ${`Page ${id.slice(-1)}`}, '{}', ${sql.json(fichiers)}, ${`2025-0${id.slice(-1)}-01T09:00:00Z`}, now(), ${'e'.repeat(64)})
                  on conflict (base, page_id) do update set fichiers = excluded.fichiers`
      }
    }
    await lire()
    const relier = (base: string, page: string, table: string, cible: string) => sql`
      insert into reprise.correspondances (base, page_id, table_cible, cible_id, empreinte, valeurs) values (${base}, ${page}, ${table}, ${cible}, ${'e'.repeat(64)}, '{}')`
    await relier('suivi_projets', P(1), 'operations', O1); await relier('suivi_projets', P(1), 'clients', C1)
    await relier('suivi_projets', P(2), 'operations', O2); await relier('clients_recherche', P(3), 'clients', C1)

    const { notion, telecharger, etat } = fauxNotion(pages)
    const { stockage, fichiers, etat: stock } = fauxStockage(sql)
    const passer = (appliquer: boolean, o: { sauf?: string[] } = {}): Promise<BilanFichiers> => {
      etat.telecharges = []
      stock.deposes = 0
      return reprendreFichiers({ url, stockage, notion, telecharger, appliquer, copies, sauf: new Set(o.sauf ?? []) })
    }
    const base = async () => {
      const [r] = await sql<{ documents: number; objets: number; corresp: number; activites: number }[]>`
        select (select count(*) from public.documents)::int as documents, (select count(*) from storage.objects where bucket_id = 'documents')::int as objets,
               (select count(*) from reprise.correspondances where table_cible = 'documents')::int as corresp, (select count(*) from public.activites)::int as activites`
      return [r.documents, r.objets, r.corresp, r.activites]
    }
    const compte = (b: BilanFichiers) => { const x = b.fichiers; return [x.listes, x.nouveaux, x.dejaRepris, x.identiques, x.laisses, x.bloques, x.plusDansNotion] }
    const ecarts = (b: BilanFichiers) => b.controles.filter((c) => !c.ok)

    stock.ferme = true
    let refuse = ''
    try { await passer(false) } catch (e) { refuse = (e as Error).message }
    stock.ferme = false
    verifier('Clé qui n\'ouvre pas le stockage : dit dès la simulation, avant de lire Notion', [refuse, etat.relues], ['Stockage privé inaccessible', 0])

    // Intégration qui n'a plus accès à une base entière de Notion : rien n'est écrit, ce n'est pas « rien à reprendre »
    pages.get(P(3))!.absente = true
    const sansAcces = await passer(true)
    pages.get(P(3))!.absente = false
    verifier('Aucune page d\'une base accessible : arrêt, la raison est dite, rien n\'est écrit', [
      sansAcces.applique, sansAcces.arrete, sansAcces.anomalies.filter((a) => a.gravite === 'bloquante').map((a) => [a.donnees?.base, a.code]), stock.deposes, await base(),
    ], [false, true, [['clients_recherche', 'base_inaccessible']], 0, [0, 0, 0, 0]])
    rmSync(copies, { recursive: true, force: true })

    const simulation = await passer(false)
    verifier('Simulation : 7 fichiers prévus, tous téléchargés et vérifiés, rien n\'est écrit nulle part', [
      simulation.applique, simulation.arrete, compte(simulation), simulation.fichiers.pagesEcartees, ecarts(simulation), etat.telecharges.length, stock.deposes, await base(), readdirSync(copies).length,
    ], [false, false, [7, 7, 0, 0, 0, 0, 0], 1, [], 7, 0, [0, 0, 0, 0], 7])

    const premier = await passer(true)
    verifier('Reprise : 7 documents et leurs fichiers, sans retélécharger, aucun événement ; copies locales effacées', [
      premier.applique, premier.arrete, compte(premier), ecarts(premier), etat.telecharges.length, stock.deposes, await base(), existsSync(copies),
    ], [true, false, [7, 7, 0, 0, 0, 0, 0], [], 0, 7, [7, 7, 7, 0], false])
    const lignes = await sql`select coalesce(o.adresse, c.nom) as ou, d.categorie, d.nom, d.confidentiel, d.statut, d.ajoute_par, d.created_at, d.type_mime from public.documents d join public.clients c on c.id = d.client_id
                               left join public.operations o on o.id = d.operation_id order by d.created_at, d.categorie, d.nom`
    verifier('Documents : dossier, type, nom, confidentialité, sans auteur, à la date de la page', lignes.map((l) => [l.ou, l.categorie, l.nom, l.confidentiel, l.statut, l.ajoute_par, (l.created_at as Date).toISOString().slice(0, 10), l.type_mime]), [
      ['1 rue des Essais', 'devis', 'Devis Peinture (2).pdf', false, 'disponible', null, '2025-01-01', 'application/pdf'], ['1 rue des Essais', 'devis', 'Devis Peinture.pdf', false, 'disponible', null, '2025-01-01', 'application/pdf'],
      ['1 rue des Essais', 'facture', 'Facture acompte.pdf', false, 'disponible', null, '2025-01-01', 'application/pdf'], ['1 rue des Essais', 'fiche_projet', '1 rue des Essais.pdf', false, 'disponible', null, '2025-01-01', 'application/pdf'],
      ['2 rue des Essais', 'devis', 'Devis.pdf', false, 'disponible', null, '2025-02-01', 'application/pdf'],
      ['Camille Exemple', 'fiche_renseignements', 'Camille.pdf', true, 'disponible', null, '2025-03-01', 'application/pdf'], ['Camille Exemple', 'fiche_renseignements', 'Fiche de renseignements.png', true, 'disponible', null, '2025-03-01', 'image/png'],
    ])
    const corr = await sql<{ empreinte: string; valeurs: unknown }[]>`select empreinte, valeurs from reprise.correspondances where table_cible = 'documents'`
    verifier('Correspondances : l\'empreinte est celle de leurs valeurs', corr.every((c) => sha256(canonique(c.valeurs)) === c.empreinte), true)
    const rapport = rapportFichiers(premier, { cible: 'banc' })
    verifier('Rapport : bilan, types, noms changés, pages non reprises', [
      rapport.includes('rangés dans Studio'), rapport.includes('| Devis | 3 |'), rapport.includes('| Page 2, Camille Exemple | Devis validés | scan0012.pdf | Devis.pdf |'), rapport.includes('Devis perdu.pdf'),
      rapport.includes('| Page 1, Camille Exemple | Devis validés | Facture acompte.pdf | Facture |'),
    ], [true, true, true, true, true])

    const second = await passer(true)
    verifier('Relance : tout est déjà repris, rien n\'est téléchargé ni écrit', [second.applique, compte(second), ecarts(second), etat.telecharges, stock.deposes, await base()], [true, [7, 0, 7, 0, 0, 0, 0], [], [], 0, [7, 7, 7, 0]])

    // Notion change : un fichier renommé, un autre remplacé sous le même nom, deux retirés, un ajouté ; Studio aussi
    const page1 = pages.get(P(1))!
    page1.proprietes['Devis validés'] = [f('d5', 'Facture acompte.pdf', 'facture définitive'), { ...f('d1', 'Devis Peinture V1.pdf') }, f('d6', 'Devis Sol.pdf')]
    const idDe = async (nom: string) => (await sql<{ id: string }[]>`select id::text from public.documents where nom = ${nom}`)[0]?.id
    const [renomme, corbeille, efface] = [await idDe('Devis Peinture.pdf'), await idDe('1 rue des Essais.pdf'), await idDe('Devis.pdf')]
    await sql`update public.documents set nom = 'Peinture, devis retenu.pdf', operation_id = null where id = ${renomme}`
    await sql`update public.documents set supprime_le = now() where id = ${corbeille}`
    const chemin = (await sql<{ storage_path: string }[]>`delete from public.documents where id = ${efface} returning storage_path`)[0].storage_path
    await stockage.retirer([chemin])
    const [avantChangement] = [await base()]
    const troisieme = await passer(true)
    verifier('Relance après des changements : 2 nouveaux, le remplacé compris, le renommé reconnu ; ce que Studio a changé, supprimé ou effacé le reste', [
      compte(troisieme), ecarts(troisieme), etat.telecharges.sort(), await base(), (await sql`select nom, operation_id from public.documents where id = ${renomme}`)[0],
      (await sql`select supprime_le is not null as c from public.documents where id = ${corbeille}`)[0].c, (await sql`select count(*)::int as n from public.documents where id = ${efface}`)[0].n,
    ], [[7, 2, 5, 0, 0, 0, 2], [], ['d5', 'd6'], [avantChangement[0] + 2, avantChangement[1] + 2, avantChangement[2] + 2, avantChangement[3]], { nom: 'Peinture, devis retenu.pdf', operation_id: null }, true, 0])
    verifier('… le remplacé porte un nom distinct, et la page changée est signalée', [
      (await sql`select nom from public.documents where nom like 'Facture acompte%' order by nom`).map((l) => l.nom), troisieme.anomalies.map((a) => a.code).sort(),
    ], [['Facture acompte (2).pdf', 'Facture acompte.pdf'], ['fichier_retire_de_notion', 'fichier_retire_de_notion', 'fichiers_page_ecartee', 'page_changee']])
    await lire()

    // Fichiers que rien ne débloque : tout s'arrête avant d'écrire, puis ils sont laissés de côté
    const p2 = pages.get(P(2))!
    p2.proprietes['Devis validés'] = [f('d4', 'scan0012.pdf'), { ...f('z1', 'Photos.zip'), octets: zip('photo.jpg') }, f('z2', 'Devis Toit.pdf'), f('z3', 'Devis Porte.pdf'), { ...f('e1', 'Drive'), externe: true }, f('i1', 'Passeport.pdf')]
    etat.pannes.add('z2')
    const avant = await base()
    const arret = await passer(true)
    verifier('Un format refusé et un fichier illisible : rien n\'est écrit ni rangé, les deux sont nommés', [
      arret.applique, arret.arrete, compte(arret), arret.anomalies.filter((a) => a.gravite === 'bloquante').map((a) => a.code).sort(), stock.deposes, await base(), arret.details.bloques.map((x) => x.nom).sort(),
    ], [false, true, [12, 1, 7, 0, 2, 2, 2], ['format_refuse', 'telechargement_impossible'], 0, avant, ['Devis Toit.pdf', 'Photos.zip']])
    const sauf = arret.details.bloques.map((x) => x.numero)
    verifier('Le rapport donne le numéro à laisser de côté', rapportFichiers(arret, { cible: 'banc' }).includes(`(n° ${sauf[0]})`), true)
    const laisse = await passer(true, { sauf })
    verifier('Laissés de côté : le reste passe ; lien externe et pièce d\'identité non repris', [laisse.applique, compte(laisse), ecarts(laisse), etat.telecharges, laisse.details.laisses.map((x) => x.nom).sort()],
      [true, [12, 1, 7, 0, 4, 0, 2], [], [], ['Devis Toit.pdf', 'Drive', 'Passeport.pdf', 'Photos.zip']])
    p2.proprietes['Devis validés'] = [f('d4', 'scan0012.pdf'), f('z3', 'Devis Porte.pdf')]
    etat.pannes.clear()

    // Colonne renommée dans Notion : son contenu ne se devine pas (une fiche de renseignements deviendrait visible de tous)
    const p3 = pages.get(P(3))!
    p3.proprietes = { 'Fiches de renseignements': [f('r9', 'Camille 2026.pdf')] }
    const inconnue = await passer(true)
    verifier('Colonne de fichiers inconnue : tout s\'arrête, la raison est dite', [inconnue.applique, inconnue.arrete, inconnue.anomalies.filter((a) => a.gravite === 'bloquante').map((a) => a.code), stock.deposes], [false, true, ['colonne_inconnue'], 0])
    p3.proprietes = { 'Fiche de renseignements': [f('r1', 'Camille.pdf'), { ...f('r2', 'image.png'), octets: PNG }] }

    // Stockage en panne au milieu : aucune ligne ; la relance reprend où elle s'était arrêtée
    page1.proprietes['Devis validés'].push(f('n1', 'Devis N1.pdf'), f('n2', 'Devis N2.pdf'), f('n3', 'Devis N3.pdf'), f('n4', 'Devis N4.pdf'), f('n5', 'Devis N5.pdf'), f('n6', 'Devis N6.pdf'))
    await lire()
    const [docsAvant] = await base()
    stock.panneApres = 2
    let panne = ''
    try { await passer(true) } catch (e) { panne = (e as Error).message }
    const milieu = await base()
    stock.panneApres = Infinity
    const reprise = await passer(true)
    const fini = await base()
    verifier('Coupure pendant le rangement : aucune ligne écrite ; la relance ne retélécharge rien, ne renvoie que ce qui manque', [
      panne, milieu[0], reprise.applique, compte(reprise), etat.telecharges, stock.deposes, fini[0] - docsAvant, fini[1] === fichiers.size,
    ], ['stockage en panne', docsAvant, true, [14, 6, 8, 0, 0, 0, 2], [], 4, 6, true])

    // Fichier abîmé au rangement : relu, il est refusé
    page1.proprietes['Devis validés'].push(f('a1', 'Devis Abîmé.pdf'))
    stock.abime = true
    let abime = ''
    try { await passer(true) } catch (e) { abime = (e as Error).message }
    stock.abime = false
    verifier('Fichier rangé différent de celui envoyé : refusé, aucune ligne', [abime.startsWith('Fichier rangé différent de celui envoyé'), (await base())[0]], [true, fini[0]])
    verifier('… puis rangé pour de bon à la relance', [(await passer(true)).applique, (await base())[0]], [true, fini[0] + 1])

    // Même fichier déjà ajouté à la main dans Studio (sans empreinte), au même dossier
    const main = P(900)
    await sql`insert into public.documents (id, client_id, operation_id, categorie, nom, storage_path, type_mime, taille_octets, statut) values (${main}, ${C1}, ${O1}, 'devis', 'Ajouté à la main.pdf', ${`${main}/main.pdf`}, 'application/pdf', ${pdf('m1').length}, 'disponible')`
    await stockage.deposer(`${main}/main.pdf`, pdf('m1'), 'application/pdf')
    page1.proprietes['Devis validés'].push(f('m1', 'Devis Cuisine.pdf'))
    const [docs] = await base()
    const relie = await passer(true)
    const encore = await passer(true)
    verifier('Déjà ajouté à la main au même dossier : relié, pas de doublon ; reconnu à la relance', [compte(relie), (await base())[0] - docs, compte(encore), etat.telecharges], [[16, 0, 15, 1, 0, 0, 2], 0, [16, 0, 16, 0, 0, 0, 2], []])

    // L'équipe écrit dans la recette pendant ce temps : les contrôles ne comptent que ce que le script écrit
    page1.proprietes['Devis validés'].push(f('q1', 'Devis Escalier.pdf'))
    await sql`create or replace function public.lenteur() returns trigger language plpgsql as $$ begin perform pg_sleep(0.6); return null; end $$`
    await sql`create or replace trigger z_lenteur after insert on public.documents for each statement execute function public.lenteur()`
    let termine = false
    const filAvant = (await base())[3]
    const pendant = passer(true).finally(() => { termine = true })
    while (!termine) {
      const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where application_name = 'reprise-notion-fichiers' and wait_event = 'PgSleep'`
      if (n) { await sql`insert into public.activites (client_id, type, evenement, donnees) values (${C1}, 'evenement', 'statut_client', '{}')`; break }
      await new Promise((ok) => setTimeout(ok, 20))
    }
    const accompagne = await pendant
    await sql`drop trigger z_lenteur on public.documents`
    await sql`drop function public.lenteur()`
    verifier('Un collègue écrit dans le fil pendant le rangement : aucune fausse alerte', [accompagne.applique, accompagne.fichiers.nouveaux, ecarts(accompagne), (await base())[3] - filAvant], [true, 1, [], 1])

    // Lien expiré entre la relecture et le téléchargement ; page à la corbeille ; page introuvable
    page1.proprietes['Devis validés'].push(f('l1', 'Devis Lien.pdf'))
    etat.expires.add('l1')
    pages.get(P(3))!.corbeille = true
    p2.absente = true
    const dernier = await passer(true)
    verifier('Lien expiré : la page est relue et le fichier repris ; pages à la corbeille ou introuvables dont tout est déjà repris : dit, rien à vérifier, documents gardés', [
      dernier.applique, dernier.fichiers.nouveaux, dernier.anomalies.filter((a) => a.code === 'page_absente_de_notion').map((a) => [a.gravite, /restent dans Studio/.test(a.message)]), dernier.fichiers.plusDansNotion, ecarts(dernier),
    ], [true, 1, [['info', true], ['info', true]], 2, []])
    verifier('Anomalies du passage enregistrées, celles du passage précédent remplacées', (await sql`select count(*)::int as n from reprise.anomalies where donnees->>'etape' = 'fichiers'`)[0].n, dernier.anomalies.length)

    p2.proprietes['Devis validés'].push(f('z9', 'Devis tardif.pdf'))
    await lire()
    const tardif = await passer(true)
    verifier('… mais un fichier jamais repris d\'une page introuvable est à vérifier', tardif.anomalies.filter((a) => a.code === 'page_absente_de_notion' && a.gravite === 'a_verifier').map((a) => [a.page_id, a.donnees?.manquent]), [[P(2), 1]])
    p2.proprietes['Devis validés'].pop()
    await lire()

    // Un fichier disparu du stockage se voit
    const [perdu] = await sql<{ storage_path: string }[]>`select storage_path from public.documents where nom = 'Devis N1.pdf'`
    await sql`delete from storage.objects where name = ${perdu.storage_path}`
    const manque = await passer(true)
    verifier('Un document repris sans son fichier : contrôle en écart, rien n\'est écrit, et le rapport le nomme', [
      manque.applique, manque.arrete, ecarts(manque).map((c) => [c.nom, c.trouve]), manque.details.sansFichier.map((d) => [d.dossier, d.nom]), rapportFichiers(manque, { cible: 'banc' }).includes('| 1 rue des Essais | Devis N1.pdf |'),
    ], [false, true, [['Documents repris sans leur fichier au stockage', 1]], [['1 rue des Essais', 'Devis N1.pdf']], true])
    await stockage.deposer(perdu.storage_path, pdf('n1'), 'application/pdf')

    // Retrait : ce que Studio a touché reste
    const total = (await sql`select count(*)::int as n from public.documents where notion_ref is not null`)[0].n
    const essai = await retirerFichiers(url, stockage, { appliquer: false })
    const intact = await base()
    const retrait = await retirerFichiers(url, stockage, { appliquer: true })
    const restes = await sql`select nom, supprime_le is not null as corbeille, notion_ref is not null as repris from public.documents order by nom`
    verifier('Retrait : simulation d\'abord ; les documents intacts partent avec leurs fichiers, ceux que Studio a touchés restent', [
      essai.applique, intact[0], retrait, restes.map((r) => [r.nom, r.corbeille, r.repris]), (await base()).slice(0, 2), fichiers.size,
    ], [false, total + 1, { retires: total - 2, gardes: 2, applique: true }, [['1 rue des Essais.pdf', true, true], ['Ajouté à la main.pdf', false, false], ['Peinture, devis retenu.pdf', false, true]], [3, 3], 3])
    pages.get(P(3))!.corbeille = false
    p2.absente = false
    const refait = await passer(true)
    verifier('… et une reprise refaite range de nouveau le reste, sans doubler ce qui est resté', [refait.applique, refait.fichiers.identiques, ecarts(refait), (await sql`select count(*)::int as n from (select nom, operation_id from public.documents group by 1, 2 having count(*) > 1) x`)[0].n], [true, 1, [], 0])
  } finally {
    await sql.end({ timeout: 5 })
    rmSync(copies, { recursive: true, force: true })
  }
}

// ─── 4. Sauvegarde ────────────────────────────────────────────────────────────────────────────────────────────

async function testsSauvegarde() {
  const dossier = mkdtempSync(join(tmpdir(), 'sauvegarde-'))
  try {
    const fichiers = new Map<string, Buffer>()
    let lus = 0
    const stockage: Stockage = { verifier: async () => {}, lire: async (c) => { lus++; return fichiers.get(c) ?? null }, existe: async (c) => fichiers.has(c), deposer: async () => {}, retirer: async () => {} }
    const doc = (n: number, o: Partial<DocumentASauver> = {}): DocumentASauver => {
      const octets = pdf(`document ${n}`)
      fichiers.set(`${P(n)}/doc.pdf`, octets)
      return { id: P(n), storage_path: `${P(n)}/doc.pdf`, nom: `Document ${n}.pdf`, categorie: 'devis', taille_octets: octets.length, sha256: empreinteFichier(octets), confidentiel: false, created_at: '2026-12-29T10:00:00Z', supprime_le: null, client: 'Camille Exemple', operation: '1 rue des Essais', ...o }
    }
    let documents = [doc(1), doc(2, { sha256: null, nom: 'Devis "final"; signé.pdf' }), doc(3, { confidentiel: true, categorie: 'financement', operation: '' })]
    const passer = (o: Partial<Parameters<typeof sauvegarder>[0]> = {}) => { lus = 0; return sauvegarder({ documents, stockage, dossier, projet: 'production', ...o }) }
    const premiere = await passer()
    const seconde = await passer()
    verifier('Sauvegarde : tout la première fois, rien la seconde, même sans empreinte en base', [[premiere.nouveaux, premiere.problemes, premiere.octets === seconde.octets], [seconde.nouveaux, lus]], [[3, [], true], [0, 0]])
    verifier('Sauvegarde : mêmes chemins qu\'au stockage, mêmes octets ; index lisible dans Excel', [
      readFileSync(join(dossier, 'documents', P(2), 'doc.pdf')).equals(fichiers.get(`${P(2)}/doc.pdf`)!), readFileSync(join(dossier, 'index.csv'), 'utf8').split('\n').slice(0, 3),
    ], [true, ['\ufeffClient;Opération;Type;Document;Ajouté le;Confidentiel;À la corbeille;Fichier (dans documents/)', `Camille Exemple;;Financement;Document 3.pdf;2026-12-29;oui;;${P(3)}/doc.pdf`, `Camille Exemple;1 rue des Essais;Devis;"Devis ""final""; signé.pdf";2026-12-29;;;${P(2)}/doc.pdf`]])
    const lireIndex = () => JSON.parse(readFileSync(join(dossier, 'index.json'), 'utf8')) as { projet: string; fichiers: Record<string, { nom: string }> }
    writeFileSync(join(dossier, 'index.json'), '{"tronq')
    const refaite = await passer()
    verifier('Sauvegarde : index coupé en pleine écriture, refait ; seul le document sans empreinte en base est relu', [refaite.problemes, lus, lireIndex().projet, Object.values(lireIndex().fichiers).map((f) => f.nom).sort(), readdirSync(dossier).filter((x) => x.endsWith('.part'))],
      [[], 1, 'production', ['Devis "final"; signé.pdf', 'Document 1.pdf', 'Document 3.pdf'], []])
    let autreBase = ''
    try { await passer({ projet: 'recette', documents: [] }) } catch (e) { autreBase = (e as Error).message }
    verifier('Sauvegarde : le dossier d\'une base refuse l\'autre, rien n\'est effacé', [autreBase.startsWith('Ce dossier est la sauvegarde de la base « production »'), readdirSync(join(dossier, 'documents')).length], [true, 3])
    const enPanne = (n: number): Stockage => ({ ...stockage, existe: async (c) => { if (Number(c.slice(24, 36)) <= n) throw new Error('panne'); return true } })
    const unEnPanne = await passer({ stockage: enPanne(1) })
    let tousEnPanne = ''
    try { await passer({ stockage: enPanne(99), documents: Array.from({ length: 12 }, () => documents[0]) }) } catch (e) { tousEnPanne = (e as Error).message }
    verifier('Sauvegarde : un fichier que le service ne rend pas est signalé, les autres sont sauvegardés ; service en panne, elle s\'arrête', [unEnPanne.problemes, Object.keys(lireIndex().fichiers).length, tousEnPanne], [[`${P(1)} : panne`], 3, 'panne'])
    const garde = fichiers.get(`${P(1)}/doc.pdf`)!
    fichiers.delete(`${P(1)}/doc.pdf`)
    const perduLaBas = await passer()
    fichiers.set(`${P(1)}/doc.pdf`, garde)
    verifier('Sauvegarde : un fichier perdu dans Studio est signalé, et sa copie gardée', [perduLaBas.problemes.map((p) => [p.startsWith(P(1)), p.includes('gardé dans la sauvegarde')]), existsSync(join(dossier, 'documents', P(1), 'doc.pdf'))], [[[true, true]], true])
    writeFileSync(join(dossier, 'documents', P(1), 'doc.pdf'), pdf('document X'))
    const rapide = await passer()
    const complete = await passer({ verifier: true })
    verifier('Sauvegarde : un fichier abîmé sur le disque se répare avec --verifier', [rapide.nouveaux, complete.nouveaux, complete.relus, readFileSync(join(dossier, 'documents', P(1), 'doc.pdf')).equals(fichiers.get(`${P(1)}/doc.pdf`)!)], [0, 1, 2, true])
    documents = [doc(2, { sha256: null }), doc(3), doc(4), doc(5)]
    fichiers.delete(`${P(4)}/doc.pdf`)
    fichiers.set(`${P(5)}/doc.pdf`, pdf('autre chose'))
    const suite = await passer()
    verifier('Sauvegarde : un document effacé dans Studio la quitte ; un fichier absent ou différent est signalé, jamais copié', [suite.retires, suite.noms, suite.problemes.length, readdirSync(join(dossier, 'documents')).sort()], [1, ['Camille Exemple, 1 rue des Essais, Document 1.pdf'], 2, [P(2), P(3)]])
    documents = Array.from({ length: 30 }, (_, i) => doc(100 + i))
    await passer()
    documents = documents.slice(0, 5)
    const doute = await passer()
    const confirme = await passer({ confirmerRetraits: true })
    verifier('Sauvegarde : beaucoup de retraits d\'un coup attendent une confirmation, et sont nommés', [[doute.aConfirmer, doute.retires, doute.noms.length, doute.noms[0]?.startsWith('Camille Exemple')], [confirme.aConfirmer, confirme.retires, confirme.noms[0] === doute.noms[0]], readdirSync(join(dossier, 'documents')).length], [[25, 0, 25, true], [0, 25, true], 5])
    rmSync(join(dossier, 'index.json'))
    documents = documents.slice(0, 4)
    const sansIndex = await passer()
    verifier('Sauvegarde qui a perdu son index : rien n\'est retiré sans confirmation', [sansIndex.aConfirmer, sansIndex.retires, readdirSync(join(dossier, 'documents')).length], [1, 0, 5])

    // La liste, telle que l'API la rend : 1 000 lignes au plus par page
    const table = (nom: string, n: number) => Array.from({ length: n }, (_, i) => (nom === 'documents'
      ? { id: P(i), storage_path: 'x', nom: `D${i}`, categorie: 'devis', statut: i === 0 ? 'televersement' : 'disponible', client_id: 'c0', operation_id: i % 2 ? 'o0' : null } : { id: `${nom[0]}${i}`, nom: 'Client', adresse: 'Adresse' }))
    const pages: string[] = []
    const api = (async (u: string | URL | Request) => {
      const adresse = new URL(String(u instanceof Request ? u.url : u)), nom = adresse.pathname.split('/').at(-1)!, debut = Number(adresse.searchParams.get('offset') ?? 0)
      pages.push(`${nom}:${debut}`)
      return Response.json(table(nom, nom === 'documents' ? 2100 : 3).slice(debut, debut + Number(adresse.searchParams.get('limit'))))
    }) as typeof fetch
    const liste = await listerPourSauvegarde('https://exemple.test', 'sb_secret_abc', api)
    verifier('Sauvegarde : toutes les pages de la liste, sans les envois inachevés, avec client et opération', [liste.length, pages, [liste[0].client, liste[0].operation], liste[1].operation], [2099, ['documents:0', 'documents:1000', 'documents:2000', 'clients:0', 'operations:0'], ['Client', 'Adresse'], ''])
  } finally { rmSync(dossier, { recursive: true, force: true }) }
}

async function principal() {
  testsRegles()
  await testsReseau()
  await testsSauvegarde()
  const url = process.env.REPRISE_PG_TEST
  if (url) {
    if (/supabase\.(co|com)/.test(url)) throw new Error('REPRISE_PG_TEST vise une base Supabase : base du banc seulement')
    await testsBase(url)
  } else console.log('REPRISE_PG_TEST absente : reprise en base non essayée (voir l\'en-tête).')
  if (echecs) { console.error(`\n${echecs} échec(s) sur ${verifications} vérifications`); process.exit(1) }
  console.log(`✅ Fichiers de Notion : ${verifications} vérifications, 0 échec${url ? ' (reprise en base comprise)' : ''}`)
}

if (require.main === module) principal().catch((e) => { console.error(e); process.exit(1) })
