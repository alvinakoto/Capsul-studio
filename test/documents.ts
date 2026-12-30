// Documents (sprint 5), côté écran. Lancer avec : npx tsx test/documents.ts
//   1. Type deviné d'après le nom du fichier ; noms qui ne disent rien ; pièces d'identité.
//   2. Formats, tailles, noms affichés, noms de stockage et de téléchargement.
//   3. Documents d'un dossier : rangement, détail sous le nom, corbeille.
//   4. Fil : titres au singulier, au pluriel, accordés ; tâches qui attendent un document.
//   5. Mêmes règles qu'en base : types, confidentialité, formats, taille, chemin, tâches (lus dans les migrations).
//   6. Droits et messages d'erreur.
//   7. File d'envoi : trois à la fois, coupure, refus, arrêt ; ménage de nuit.
// Données inventées, aucun accès à la base.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  CATEGORIES_CONFIDENTIELLES, CATEGORIES_DOCUMENT, MODELES_AVEC_DOCUMENT, MOTS_CATEGORIE, TAILLE_MAX_DOCUMENT, categoriesProposees, detailCorbeille,
  detailDocument, devinerCategorie, documentAttendu, estAffichable, estConfidentielle, formatDocument, natureFichier, nettoyerNom, nomPropose, nomSansSens,
  envoisDesFiches, nomStockage, nomTelecharge, partiesNom, phraseEnvoi, rangerDocuments, semblePieceIdentite, tailleFichier, titreEvenementDocument, type DocumentDossier,
} from '../lib/data/documents'

import { FileEnvois, nomsEnvois, type AccesEnvois } from '../lib/hooks/envois'
import { LOT_MENAGE, effacerDocuments } from '../lib/serveur/menageDocuments'
import type { Compte } from '../lib/supabase/charge'
import { EnvoiArrete, EnvoiInterrompu, EnvoiRefuse, estEnvoiPerdu, messageErreurDocument, peutDeclasser, peutModifierDocument } from '../lib/supabase/documents'
import { EcritureRefusee } from '../lib/supabase/ecriture'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu), b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}
const NB = '\u00a0'

// ─── 1. Type deviné ───────────────────────────────────────────────────────────

const DEVINES: [string, string | null][] = [
  // Les noms de tous les jours
  ['Devis rénovation signé.pdf', 'devis'], ['DevisRénovation2.pdf', 'devis'], ['DEVIS_N°D-2026-118.PDF', 'devis'], ['devis2.pdf', 'devis'], ['Chiffrage travaux.xlsx', 'devis'],
  ['Offre LLD Venise.pdf', 'devis'], ['Compromis signé.pdf', 'compromis'], ['Projet de compromis v3.docx', 'compromis'], ['PSV 51 rue de Venise.pdf', 'compromis'],
  ['Promesse de vente.pdf', 'compromis'], ['Offre d’achat signée.pdf', 'offre'], ['Contre-offre.pdf', 'offre'], ['Offre contresignée.jpg', 'offre'], ['Facture acompte devis 118.pdf', 'facture'],
  ['factures_novembre.pdf', 'facture'], ['Acte authentique.pdf', 'acte'], ['Projet d’acte.docx', 'acte'], ['Attestation de propriété.pdf', 'acte'], ['Plan RDC.png', 'plan'],
  ['Salon 3D.png', 'plan'], ['Prise de cotes.pdf', 'plan'], ['Fiche projet Venise.pdf', 'fiche_projet'], ['Fiche d’analyse.pdf', 'fiche_projet'],
  ['Fiche de renseignements.pdf', 'fiche_renseignements'], ['Capsul_Fiche_de_criteres_interactive.pdf', 'fiche_renseignements'], ['Fiche de critères.pdf', 'fiche_renseignements'], ['Fiche renseignement client.docx', 'fiche_renseignements'], ['Photos chantier.jpg', 'photo'], ['Photo façade.jpg', 'photo'],
  // Le financement, avant l'offre, le plan et le compromis quand il est nommé
  ['Offre de prêt.pdf', 'financement'], ['Accord de principe.pdf', 'financement'], ['Accord de prêt.pdf', 'financement'], ['Plan de financement.xlsx', 'financement'],
  ['Attestation bancaire pour compromis.pdf', 'financement'], ['Bulletin de salaire mars.pdf', 'financement'], ['Avis d’imposition 2025.pdf', 'financement'], ['Avis_impot_2025.pdf', 'financement'],
  ['RIB.pdf', 'financement'], ['Relevés de compte.pdf', 'financement'], ['Crédit Agricole.pdf', 'financement'], ['Assurance emprunteur.pdf', 'financement'],
  ['Compromis sous condition de prêt.pdf', 'compromis'],
  // Reconnus, sans type à eux
  ['DPE projeté.pdf', 'autre'], ['PV AG 2025.pdf', 'autre'], ['Règlement de copropriété.pdf', 'autre'], ['Taxe foncière.pdf', 'autre'], ['Assurance PNO.pdf', 'autre'],
  ['Cahier des charges.docx', 'autre'],
  // Rien ne l'indique : la question est posée
  ['Dossier Venise.pdf', null], ['Jolivet Vasseur.pdf', null], ['scan0012.pdf', null], ['IMG_1234.HEIC', null], ['image.jpg', null], ['.pdf', null], ['Rétroplanning.xlsx', null],
]
for (const [nom, attendu] of DEVINES) verifier(`Deviné : ${nom}`, devinerCategorie(nom), attendu)

const SANS_SENS = ['IMG_1234.HEIC', 'IMG-20261228-WA0001.jpg', 'WhatsApp Image 2026-12-28 at 10.12.33.jpeg', 'PXL_20261228_101112.jpg', 'DSC01234.JPG', 'image.jpg', 'photo.jpg', 'scan0012.pdf',
  'Capture d’écran 2026-12-28 à 10.12.33.png', 'Screenshot 2026-12-28.png', 'Adobe Scan 28 déc. 2026.pdf', 'Document numérisé 2.pdf', 'Scanned Document.pdf', '20261228_101112.jpg',
  '3F2504E0-4F89-11D3-9A0C-0305E82C3301.jpeg', 'Document (3).pdf', '12.pdf', '.pdf']
verifier('Noms qui ne disent rien', SANS_SENS.filter((n) => !nomSansSens(n)), [])
verifier('Noms qui disent quelque chose', ['Devis.pdf', 'Scan devis signé.pdf', 'Salon.jpg', 'Venise 51.pdf', 'Photo façade.jpg'].filter(nomSansSens), [])
verifier('Pièces d’identité', ['CNI Maxime.pdf', 'Carte d’identité.jpg', 'Passeport.pdf', 'Pièce d’identité recto.png', 'Permis de construire.pdf', 'Identité visuelle.pdf', 'Devis.pdf'].filter(semblePieceIdentite),
  ['CNI Maxime.pdf', 'Carte d’identité.jpg', 'Passeport.pdf', 'Pièce d’identité recto.png'])

// ─── 2. Formats, tailles, noms ────────────────────────────────────────────────

const format = (name: string, type = '') => formatDocument({ name, type })?.mime ?? null
verifier('Formats acceptés, d’après l’extension', ['a.pdf', 'A.PDF', 'a.jpg', 'a.jpeg', 'a.png', 'a.webp', 'a.docx', 'a.xls'].map((n) => format(n)?.split(/[/.]/).pop()),
  ['pdf', 'pdf', 'jpeg', 'jpeg', 'png', 'webp', 'document', 'ms-excel'])
verifier('L’extension l’emporte sur un type faux ou vide', [format('a.pdf', 'application/octet-stream'), format('a.xlsx', '')?.endsWith('sheet')], ['application/pdf', true])
verifier('Sans extension : le type', formatDocument({ name: 'Devis', type: 'application/pdf' }), { extension: 'pdf', mime: 'application/pdf' })
verifier('Refusés', ['a.docm', 'a.zip', 'a.msg', 'a.mp4', 'a.odt', 'a'].map((n) => format(n, n === 'a.docm' ? 'application/msword' : '')), [null, null, null, null, null, null])
verifier('Affichés dans le navigateur', ['application/pdf', 'image/png', 'application/msword', null].map(estAffichable), [true, true, false, false])
verifier('Nature', ['application/pdf', 'image/jpeg', 'application/msword', 'application/vnd.ms-excel', null].map(natureFichier), ['pdf', 'image', 'texte', 'tableur', 'pdf'])
verifier('Tailles', [500, 850 * 1024, 2.4 * 1024 * 1024, 12 * 1024 * 1024, TAILLE_MAX_DOCUMENT].map(tailleFichier), [`1${NB}Ko`, `850${NB}Ko`, `2,4${NB}Mo`, `12${NB}Mo`, `50${NB}Mo`])
verifier('Nom et extension', ['Devis signé.PDF', 'Devis v1.2', 'Archive.tar'].map(partiesNom), [{ base: 'Devis signé', suffixe: '.PDF' }, { base: 'Devis v1.2', suffixe: '' }, { base: 'Archive.tar', suffixe: '' }])
verifier('Nom nettoyé : accents recomposés, espaces, retours', nettoyerNom('  De\u0301vis\n re\u0301novation .pdf '), 'Dévis rénovation.pdf')
verifier('Nom trop long : 200 caractères, extension gardée', [nettoyerNom(`${'a'.repeat(300)}.pdf`).length, nettoyerNom(`${'a'.repeat(300)}.pdf`).slice(-5)], [200, 'a.pdf'])
verifier('Nom proposé : celui du fichier quand il parle', nomPropose('Devis rénovation signé.pdf', 'devis', []), 'Devis rénovation signé.pdf')
verifier('… sinon celui du type, numéroté', [
  nomPropose('IMG_1234.jpg', 'devis', []), nomPropose('IMG_1235.jpg', 'devis', ['Devis.jpg']), nomPropose('image.jpg', 'photo', ['Photo.jpg', 'photo 2.png']), nomPropose('scan0012.pdf', 'financement', []),
], ['Devis.jpg', 'Devis 2.jpg', 'Photo 3.jpg', 'Pièce de financement.pdf'])
verifier('… et le sien tant que le type manque, ou reste « Autre »', [nomPropose('scan0012.pdf', null, []), nomPropose('scan0012.pdf', 'autre', [])], ['scan0012.pdf', 'scan0012.pdf'])
verifier('Nom de stockage', [nomStockage('Devis rénovation signé.PDF', 'pdf'), nomStockage('Œuvre (n°2).jpeg', 'jpg'), nomStockage('契約.pdf', 'pdf'), nomStockage('.pdf', 'pdf')],
  ['devis-renovation-signe.pdf', 'uvre-n-2.jpg', 'document.pdf', 'document.pdf'])
verifier('Nom téléchargé : une extension que l’ordinateur sait ouvrir', [
  nomTelecharge('Devis.pdf', 'application/pdf'), nomTelecharge('Devis v1.2', 'application/pdf'), nomTelecharge('Photo.jpeg', 'image/jpeg'), nomTelecharge('Photo.heic', 'image/jpeg'), nomTelecharge('Note', null),
], ['Devis.pdf', 'Devis v1.2.pdf', 'Photo.jpeg', 'Photo.heic.jpg', 'Note'])

// ─── 3. Documents d'un dossier ────────────────────────────────────────────────

const doc = (id: string, m: Partial<DocumentDossier> = {}): DocumentDossier => ({
  id, clientId: 'c1', operationId: 'o1', categorie: 'devis', nom: `Devis ${id}.pdf`, mime: 'application/pdf', taille: 1000, confidentiel: false, ajoutePar: 'q',
  creeLe: '2026-12-15T10:00:00Z', supprimeLe: null, supprimePar: null, emailId: null, ficheId: null, ...m,
})
const ids = (l: { id: string }[]) => l.map((d) => d.id).join('')
const DOCS = [
  doc('a'), doc('b', { creeLe: '2026-12-20T10:00:00Z' }), doc('c', { operationId: null, categorie: 'fiche_renseignements' }), doc('d', { operationId: 'o2' }),
  doc('e', { supprimeLe: '2026-12-21T10:00:00Z' }), doc('f', { operationId: null, supprimeLe: '2026-12-22T10:00:00Z' }), doc('g', { operationId: 'o2', supprimeLe: '2026-12-22T10:00:00Z' }),
]
const surOperation = rangerDocuments(DOCS, 'o1'), surClient = rangerDocuments(DOCS, null)
verifier('Opération : les siens puis ceux du client, les plus récents d’abord', [ids(surOperation.dossier), ids(surOperation.client), ids(surOperation.corbeille)], ['ba', 'c', 'fe'])
verifier('Client : les siens, et le nombre de ceux de ses opérations', [ids(surClient.dossier), ids(surClient.client), [...surClient.parOperation], ids(surClient.corbeille)], ['c', '', [['o1', 2], ['o2', 1]], 'f'])

const LE_28 = new Date('2026-12-28T10:00:00Z')
verifier('Sous le nom', [
  detailDocument(doc('a', { creeLe: '2026-12-27T16:20:00Z' }), 'vous', LE_28), detailDocument(doc('a', { categorie: 'compromis' }), 'Quentin', LE_28),
  detailDocument(doc('a', { categorie: 'fiche_projet' }), 'vous', LE_28), detailDocument(doc('a', { categorie: 'fiche_projet', creeLe: '2026-12-28T08:00:00Z' }), 'vous', LE_28),
  detailDocument(doc('a', { ajoutePar: null }), null, LE_28), detailDocument(doc('a', { ajoutePar: null, categorie: 'fiche_renseignements', nom: 'Fiche de renseignements.pdf' }), null, LE_28),
  detailDocument(doc('a', { creeLe: '2025-12-15T10:00:00Z' }), 'Enzo', LE_28), detailDocument(doc('a', { categorie: 'autre' }), 'Enzo', LE_28),
].map((t) => t.replace(/\u00a0/g, ' ')), ['Devis · hier, vous', 'Compromis · 15 déc., Quentin', 'Fiche projet · figée le 15 déc.', 'Fiche projet · figée aujourd’hui', 'Devis · reprise de Notion', 'Reprise de Notion', 'Devis · 15 déc. 2025, Enzo', '15 déc., Enzo'])
{
  // Fiches parties avec un mail (étape 3) : à part, comptées avec les documents de l'opération seulement sur la fiche du client
  const envoyees = [...DOCS, doc('h', { categorie: 'fiche_projet', emailId: 'm1', ficheId: 'f1', creeLe: '2026-12-12T10:00:00Z' }), doc('i', { operationId: null, emailId: 'm2', ficheId: 'f1', creeLe: '2026-12-28T08:00:00Z' }), doc('j', { emailId: 'm3', ficheId: 'f2', supprimeLe: '2026-12-28T09:00:00Z' })]
  const [o, c] = [rangerDocuments(envoyees, 'o1'), rangerDocuments(envoyees, null)]
  verifier('Fiches envoyées : à part', [ids(o.dossier), ids(o.client), ids(o.envoyes), ids(c.dossier), ids(c.envoyes), [...c.parOperation]], ['ba', 'c', 'h', 'c', 'i', [['o1', 3], ['o2', 1]]])
  verifier('Dernier envoi de chaque fiche, même mise à la corbeille', [...envoisDesFiches(envoyees)], [['f1', '2026-12-28T08:00:00Z'], ['f2', '2026-12-15T10:00:00Z']])
  verifier('« Envoyée … »', [phraseEnvoi('2026-12-28T08:00:00Z', LE_28), phraseEnvoi('2026-12-12T10:00:00Z', LE_28), detailDocument(envoyees[7], 'vous', LE_28).replace(/\u00a0/g, ' ')], ['Envoyée aujourd’hui', 'Envoyée le 12 déc.', 'Envoyée le 12 déc. par vous'])
}
verifier('Corbeille : 30 jours', [detailCorbeille(doc('a', { supprimeLe: '2026-12-27T10:00:00Z' }), 'vous', LE_28), detailCorbeille(doc('a', { supprimeLe: '2026-12-12T10:00:00Z' }), null, LE_28)],
  ['Supprimé hier par vous, effacé le 26 janvier 2027', 'Supprimé le 12 déc., effacé le 11 janvier 2027'])

// ─── 4. Fil, tâches ───────────────────────────────────────────────────────────

verifier('Titres du fil, accordés', [
  titreEvenementDocument('document_ajoute', ['devis']), titreEvenementDocument('document_ajoute', ['financement']), titreEvenementDocument('document_supprime', ['offre']),
  titreEvenementDocument('document_retabli', ['facture']), titreEvenementDocument('document_ajoute', ['autre']), titreEvenementDocument('document_ajoute', ['inconnu']),
], ['Devis ajouté', 'Pièce de financement ajoutée', 'Offre supprimée', 'Facture rétablie', 'Document ajouté', 'Document ajouté'])
verifier('… à plusieurs', [
  titreEvenementDocument('document_ajoute', ['photo', 'photo', 'photo']), titreEvenementDocument('document_ajoute', ['devis', 'devis']), titreEvenementDocument('document_ajoute', ['devis', 'photo']),
], ['3 photos ajoutées', '2 devis ajoutés', '2 documents ajoutés'])
verifier('Types proposés : la photo d’abord pour une image', [categoriesProposees({ operation: true, image: true })[0], categoriesProposees({ operation: true, image: false })[0], categoriesProposees({ operation: false, image: false })[0]],
  ['photo', 'compromis', 'fiche_renseignements'])
verifier('Tâches qui attendent un document', [documentAttendu('7ac4e000-0000-4000-8000-000000000004'), documentAttendu('7ac4e000-0000-4000-8000-000000000006'), documentAttendu(null)],
  [{ categorie: 'offre', suffit: true }, null, null])

// ─── 5. Mêmes règles qu'en base ───────────────────────────────────────────────

const MIGRATIONS = join(__dirname, '../supabase/migrations')
const migration = (fin: string) => readFileSync(join(MIGRATIONS, readdirSync(MIGRATIONS).find((f) => f.endsWith(fin))!), 'utf8')
const documents = migration('_v2_documents.sql'), squelette = migration('_v2_squelette.sql'), taches = migration('_v2_taches.sql')
const entreQuotes = (t: string) => [...t.matchAll(/'([^']+)'/g)].map((m) => m[1])
verifier('Types de document', entreQuotes(/categorie text not null check \(categorie in \(([^)]+)\)/.exec(squelette)![1]).sort(), [...CATEGORIES_DOCUMENT].sort())
verifier('Types confidentiels', entreQuotes(/if new\.categorie in \(([^)]+)\) then\s+new\.confidentiel := true/.exec(documents)![1]), [...CATEGORIES_CONFIDENTIELLES])
verifier('… reconnus à l’écran', CATEGORIES_DOCUMENT.filter(estConfidentielle), [...CATEGORIES_CONFIDENTIELLES])
verifier('50 Mo, table et stockage', [...documents.matchAll(/\b(\d{8})\b(?=\)|,)/g)].map((m) => Number(m[1])).filter((n) => n !== TAILLE_MAX_DOCUMENT), [])
const mimes = entreQuotes(/allowed_mime_types\)\s+values \('documents', 'documents', false, 52428800, array\[([^\]]+)\]/.exec(documents)![1])
verifier('Formats acceptés par le stockage', ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx'].map((e) => format(`a.${e}`)!).filter((m) => !mimes.includes(m)), [])
verifier('… et aucun de plus', mimes.filter((m) => !['pdf', 'jpg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx'].some((e) => format(`a.${e}`) === m)), [])
const chemin = new RegExp(/storage_path ~ '([^']+)'/.exec(documents)![1])
verifier('Noms de stockage acceptés par la contrainte', DEVINES.map(([nom]) => nom).concat(SANS_SENS, [`${'é'.repeat(300)}.pdf`, '-_-.pdf', '契約書.docx'])
  .map((nom) => `1b000000-0000-4000-8000-000000000001/${nomStockage(nom, 'pdf')}`).filter((c) => !chemin.test(c)), [])
verifier('Tâches attendues : elles existent dans la liste', MODELES_AVEC_DOCUMENT.filter((id) => !taches.includes(`('${id}'`)), [])
verifier('Les mots de chaque type', CATEGORIES_DOCUMENT.filter((c) => !MOTS_CATEGORIE[c].libelle || !MOTS_CATEGORIE[c].un.startsWith('un')), [])

// ─── 6. Droits et erreurs ─────────────────────────────────────────────────────

const compte = (id: string, m: Partial<Compte> = {}): Compte => ({ id, nom: id, email: '', role: 'charge', actif: true, fonctions: ['charge'], admin: false, ...m })
const deQ = doc('a', { ajoutePar: 'q' })
verifier('Modifier : son auteur, ou qui peut modifier le dossier', [
  peutModifierDocument(deQ, compte('q'), false), peutModifierDocument(deQ, compte('e'), false), peutModifierDocument(deQ, compte('e'), true),
  peutModifierDocument(deQ, compte('q', { actif: false }), true), peutModifierDocument(deQ, null, true),
], [true, false, true, false, false])
verifier('Montrer à toute l’équipe : son auteur et les admins', [peutDeclasser(deQ, compte('q')), peutDeclasser(deQ, compte('e')), peutDeclasser(deQ, compte('e', { admin: true }))], [true, false, true])
const erreurs = [
  new EcritureRefusee('Refus'), new EnvoiInterrompu(), new EnvoiRefuse('Trop gros'), { message: 'declassement_reserve', code: 'P0001' }, { message: 'fichier_absent' }, { message: 'x', code: '42501' },
  { message: 'violates check constraint "documents_nom_check"', code: '23514' }, { message: 'TypeError: Failed to fetch' },
].map(messageErreurDocument)
verifier('Erreurs dites en français', erreurs.map((m) => m.split(/[ :]/)[0]), ['Refus', 'Envoi', 'Trop', 'Seuls', 'Le', 'Refusé', 'Le', 'Connexion'])

// ─── 7. File d'envoi, ménage ──────────────────────────────────────────────────

const Mo = 1024 * 1024
const fichier = (name: string, size = 1000, type = '') => ({ name, size, type }) as File
const laisser = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }

async function essaisFile() {
  type Suite = { ok: () => void; ko: (err: unknown) => void; avancer: (part: number) => void; signal: AbortSignal; envoye: string }
  const partis: Suite[] = []
  let n = 0, pauses = 0
  const acces: AccesEnvois = {
    identifiant: () => `d${++n}`,
    estPhoto: (f) => /\.(jpe?g|png|heic)$/i.test(f.name),
    convertir: async (f) => { if (f.name.startsWith('casse')) throw new Error('illisible'); return fichier(f.name.replace(/\.heic$/i, '.jpg'), Math.round(f.size / 10)) },
    envoyer: (d, { onAvancement, signal }) => new Promise((ok, ko) => {
      partis.push({ ok, ko, avancer: onAvancement, signal, envoye: `${d.id} ${d.fichier.name} ${d.mime}` })
      signal.addEventListener('abort', () => ko(new EnvoiArrete()))
    }),
    estCoupure: (err) => err instanceof EnvoiInterrompu,
    messageErreur: messageErreurDocument,
    attendre: async () => { pauses++ },
  }
  const file = new FileEnvois(acces)
  const etats = () => file.lire().map((e) => e.etat).join(' ')
  let prevenus = 0
  file.abonner(() => { prevenus++ })

  file.ajouter([fichier('Devis.pdf'), fichier('IMG_1.HEIC', 90 * Mo), fichier('scan0012.pdf'), fichier('Compromis.docx'), fichier('Offre.pdf')])
  await laisser()
  verifier('Trois à la fois, dans l’ordre', [etats(), partis.map((p) => p.envoye.split(' ')[1])], ['envoi envoi envoi attente attente', ['Devis.pdf', 'scan0012.pdf', 'IMG_1.jpg']])
  verifier('Types devinés, ou à choisir', file.lire().map((e) => e.categorie), ['devis', null, null, 'compromis', 'offre'])
  partis[0].avancer(0.64)
  verifier('Avancement', file.lire()[0].part, 0.64)
  partis[0].ok(); partis[1].ok()
  await laisser()
  verifier('Une place se libère : les suivants partent', [etats(), partis.length], ['pret envoi pret envoi envoi', 5])
  partis[2].ok()
  await laisser()
  verifier('La photo d’iPhone est partie convertie, sous son nouveau nom', [file.lire()[1].etat, file.lire()[1].fichier], ['pret', 'IMG_1.jpg'])

  // Coupure : un second essai tout seul, puis le bouton
  partis[3].ko(new EnvoiInterrompu())
  await laisser()
  verifier('Coupé : second essai tout seul, après une pause', [etats(), partis.length, pauses], ['pret pret pret envoi envoi', 6, 1])
  partis[5].ko(new EnvoiInterrompu())
  await laisser()
  verifier('Coupé deux fois : à la personne de réessayer', [file.lire()[3].etat, file.lire()[3].erreur], ['erreur', 'Envoi interrompu : vérifiez la connexion, puis réessayez.'])
  file.reessayerTout()
  await laisser()
  verifier('Le réseau revient : il repart, sous le même identifiant', [file.lire()[3].etat, partis[6].envoye], ['envoi', `d4 Compromis.docx ${format('a.docx')}`])
  partis[6].ok()
  partis[4].ko(new EnvoiRefuse('Ce fichier dépasse 50 Mo.'))
  await laisser()
  verifier('Refusé par le stockage : pas de second essai', [etats(), partis.length], ['pret pret pret pret erreur', 7])

  // Rangement refusé : la ligne le dit ; si le fichier n'est plus au stockage, il repart
  file.signaler('d1', 'Refusé.')
  verifier('Refusé au rangement : le fichier, lui, est arrivé', [file.lire()[0].etat, file.lire()[0].erreur], ['pret', 'Refusé.'])
  file.signaler('d1', 'Cet envoi a expiré : réessayez.', estEnvoiPerdu({ message: 'document_introuvable' }))
  verifier('Envoi expiré : il doit repartir', [file.lire()[0].etat, file.lire()[0].part], ['erreur', 0])
  file.reessayer('d1')
  await laisser()
  verifier('… sous le même identifiant', [file.lire()[0].etat, partis[7].envoye], ['envoi', `d1 Devis.pdf ${format('a.pdf')}`])
  partis[7].ok()
  await laisser()
  verifier('Autre refus : rien à renvoyer', ['fichier_absent', 'declassement_reserve', 'TimeoutError: signal timed out'].map((message) => estEnvoiPerdu({ message })), [true, false, false])

  file.choisirCategorie(['d2', 'd3'], 'photo')
  verifier('Le même type pour plusieurs', file.lire().slice(1, 3).map((e) => e.categorie), ['photo', 'photo'])
  verifier('Noms affichés', [...nomsEnvois(file.lire(), ['Photo.png']).values()], ['Devis.pdf', 'Photo 2.jpg', 'Photo 3.pdf', 'Compromis.docx', 'Offre.pdf'])
  verifier('L’écran suit chaque changement', prevenus > 10, true)

  // Refusés avant l'envoi
  const autre = new FileEnvois(acces)
  autre.ajouter([fichier('vide.pdf', 0), fichier('film.mp4'), fichier('gros.pdf', 60 * Mo), fichier('casse.heic'), fichier('enorme.jpg', 800 * Mo)], 'devis')
  await laisser()
  verifier('Refusés sans partir : vide, format, taille, photo illisible', autre.lire().map((e) => e.etat), ['refuse', 'refuse', 'refuse', 'refuse', 'refuse'])
  verifier('… en disant pourquoi', autre.lire().map((e) => e.erreur?.split(' ').slice(0, 4).join(' ')), ['Ce fichier est vide.', 'Format non accepté. PDF,', `Ce fichier fait 60${NB}Mo,`, 'Cette photo ne s’ouvre', `Cette photo dépasse 50${NB}Mo.`])
  verifier('Type connu d’avance (« + Ajouter un devis »)', autre.lire()[0].categorie, 'devis')

  // Arrêt
  const avant = partis.length
  autre.ajouter([fichier('a.pdf'), fichier('b.pdf'), fichier('c.pdf'), fichier('d.pdf')])
  await laisser()
  autre.retirer(autre.lire()[5].id)
  await laisser()
  verifier('Retiré : son envoi s’arrête, le suivant part', [partis[avant].signal.aborted, partis.length - avant, autre.lire().length], [true, 4, 8])
  autre.arreter()
  await laisser()
  verifier('Fenêtre fermée : tout s’arrête', [partis.slice(avant).every((p) => p.signal.aborted), autre.lire().length, partis.length - avant], [true, 0, 4])
}

async function essaisMenage() {
  const lancer = async (total: number, resistent: number, duree = 0) => {
    let reste = Array.from({ length: total }, (_, i) => ({ id: `d${i}`, storage_path: `d${i}/a.pdf` })), t = 0
    const fichiers = new Set(reste.map((d) => d.storage_path)), garde = new Set(reste.slice(0, resistent).map((d) => d.storage_path))
    const bilan = await effacerDocuments({
      aEffacer: async (limite) => reste.slice(0, limite),
      retirerFichiers: async (c) => { c.forEach((f) => { if (!garde.has(f)) fichiers.delete(f) }) },
      retirerLignes: async (ids) => { const avant = reste.length; reste = reste.filter((d) => !ids.includes(d.id) || fichiers.has(d.storage_path)); return avant - reste.length },
    }, () => (t += duree))
    return [bilan.effaces, bilan.echecs.length, reste.length]
  }
  verifier('Ménage : rien, peu, plusieurs passages', [await lancer(0, 0), await lancer(3, 0), await lancer(LOT_MENAGE * 2 + 5, 0)], [[0, 0, 0], [3, 0, 0], [LOT_MENAGE * 2 + 5, 0, 0]])
  verifier('… un fichier qui résiste : on s’arrête, et on le dit', await lancer(LOT_MENAGE + 5, 2), [LOT_MENAGE - 2, 1, 7])
  verifier('… trop long : le reste la nuit suivante, sans incident', await lancer(LOT_MENAGE * 3, 0, 30_000), [LOT_MENAGE, 0, LOT_MENAGE * 2])
}

Promise.all([essaisFile(), essaisMenage()]).then(() => {
  if (echecs > 0) { console.error(`\n${echecs} échec(s) sur ${verifications}`); process.exit(1) }
  console.log(`✅ Documents : ${verifications} vérifications`)
}).catch((err) => { console.error(err); process.exit(1) })
