// ============================================================
// Documents d'un client ou d'une opération (v2, sprint 5, spécification section 5)
// ============================================================
// Règles pures, testées par test/documents.ts : types de document, type deviné d'après le nom du fichier, formats acceptés,
// noms, corbeille, textes du fil. La base impose les mêmes (migration v2_documents) : confidentialité, 50 Mo, chemin.
// Importer, ne jamais recopier.

import { sansAccents } from './mentions'
import { jourDit, jourEtMois } from '@/lib/utils/dates'

// ─── Types de document ────────────────────────────────────────────────────────

export const CATEGORIES_DOCUMENT = [
  'fiche_renseignements', 'offre', 'compromis', 'financement', 'devis', 'fiche_projet', 'acte', 'facture', 'plan', 'photo', 'autre',
] as const
export type CategorieDocument = (typeof CATEGORIES_DOCUMENT)[number]

interface MotsCategorie {
  /** Dans une liste : « Financement ». */
  libelle: string
  /** Dans une phrase du fil : « Pièce de financement ajoutée ». */
  nom: string
  pluriel: string
  feminin: boolean
  /** « Ajouter un devis ». */
  un: string
}

export const MOTS_CATEGORIE: Record<CategorieDocument, MotsCategorie> = {
  fiche_renseignements: { libelle: 'Fiche de renseignements', nom: 'Fiche de renseignements', pluriel: 'fiches de renseignements', feminin: true, un: 'une fiche de renseignements' },
  offre: { libelle: 'Offre', nom: 'Offre', pluriel: 'offres', feminin: true, un: 'une offre' },
  compromis: { libelle: 'Compromis', nom: 'Compromis', pluriel: 'compromis', feminin: false, un: 'un compromis' },
  financement: { libelle: 'Financement', nom: 'Pièce de financement', pluriel: 'pièces de financement', feminin: true, un: 'une pièce de financement' },
  devis: { libelle: 'Devis', nom: 'Devis', pluriel: 'devis', feminin: false, un: 'un devis' },
  fiche_projet: { libelle: 'Fiche projet', nom: 'Fiche projet', pluriel: 'fiches projet', feminin: true, un: 'une fiche projet' },
  acte: { libelle: 'Acte', nom: 'Acte', pluriel: 'actes', feminin: false, un: 'un acte' },
  facture: { libelle: 'Facture', nom: 'Facture', pluriel: 'factures', feminin: true, un: 'une facture' },
  plan: { libelle: 'Plan', nom: 'Plan', pluriel: 'plans', feminin: false, un: 'un plan' },
  photo: { libelle: 'Photo', nom: 'Photo', pluriel: 'photos', feminin: true, un: 'une photo' },
  autre: { libelle: 'Autre', nom: 'Document', pluriel: 'documents', feminin: false, un: 'un document' },
}

export const libelleCategorie = (c: CategorieDocument): string => MOTS_CATEGORIE[c].libelle

/** Toujours confidentiels, quel que soit le chemin d'écriture (private.documents_avant). */
export const CATEGORIES_CONFIDENTIELLES: readonly CategorieDocument[] = ['fiche_renseignements', 'financement']
export const estConfidentielle = (c: CategorieDocument | null): boolean => c !== null && CATEGORIES_CONFIDENTIELLES.includes(c)

/** Qui voit une pièce confidentielle (private.peut_voir_confidentiel). */
export const QUI_VOIT_CONFIDENTIEL = 'le chargé du client, le référent et les admins'

/** Types proposés d'un appui quand le nom du fichier ne dit rien ; les autres sont dans « Autre ». */
export function categoriesProposees({ operation, image }: { operation: boolean; image: boolean }): CategorieDocument[] {
  const usuelles: CategorieDocument[] = operation
    ? ['compromis', 'devis', 'offre', 'financement', 'facture']
    : ['fiche_renseignements', 'financement', 'offre', 'devis']
  return image ? ['photo', ...usuelles] : usuelles
}

// ─── Type deviné d'après le nom ───────────────────────────────────────────────

const separerNom = (nom: string): { base: string; extension: string } => {
  const m = /^([\s\S]*)\.([A-Za-z0-9]{1,5})$/.exec(nom.trim())
  return m ? { base: m[1], extension: m[2].toLowerCase() } : { base: nom.trim(), extension: '' }
}

/** Mots du nom, sans accents ni extension : « DevisRénovation_2.pdf » → « devis renovation 2 ». */
const mots = (nom: string): string =>
  sansAccents(separerNom(nom).base.normalize('NFC').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'))
    .replace(/œ/g, 'oe').replace(/\b3d\b/g, ' troisd ')
    .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/[^a-z0-9]+/g, ' ').trim()

/** Mots d'appareil photo, de scanner ou de téléphone, qui ne disent rien du contenu. */
const MOTS_VIDES = new Set((
  'img image images photo dsc dscn dscf pxl mvimg sam gopr dji cam camera screenshot screen shot capture ecran scan scans scanner scanned '
  + 'scanne numerise numerisation document documents doc docs fichier file files download telechargement sans titre untitled whatsapp whats app signal '
  + 'telegram camscanner adobe genius new nouveau note notes pdf copie copy edited hdr burst wa on at am pm a d de du le la '
  + 'janv janvier fevr fevrier mars avr avril mai juin juil juillet aout sept septembre oct octobre nov novembre dec decembre'
).split(' '))

/** Vrai si le nom ne dit rien du contenu : « IMG_1234.HEIC », « scan0012.pdf », « image.jpg », un identifiant. */
export function nomSansSens(nom: string): boolean {
  const { base } = separerNom(nom)
  if (/^[0-9a-f-]{16,}$/i.test(base.trim())) return true
  return mots(nom).split(' ').every((m) => m === '' || /^\d+$/.test(m) || MOTS_VIDES.has(m))
}

/** Dans l'ordre : le premier qui convient l'emporte (« Offre de prêt » avant « Offre », « Plan de financement » avant « Plan »). */
const INDICES: [RegExp, CategorieDocument][] = [
  [/\brenseignements?\b|\bfiche (de |des )?criteres?\b|\bfiche (de |du )?client\b/, 'fiche_renseignements'],
  [/\bfactures?\b/, 'facture'],
  [/\boffres? (de )?prets?\b|\baccords? (de )?(principe|prets?)\b|\bplan de financement\b|\bcapacite d emprunt\b|\btableau d amortissement\b/, 'financement'],
  [/\battestation (de |de la )?(financement|banque|bancaire)\b|\bsimulation (de )?(pret|financement|credit)\b|\bassurance (de )?(pret|emprunteur)\b/, 'financement'],
  [/\bavis (d )?(impots?|imposition)\b|\bbulletins? (de )?(salaires?|paie)\b|\bfiches? (de )?paie\b|\breleves? (de comptes?|bancaires?)\b|\b(rib|iban)\b/, 'financement'],
  [/\bcompromis\b|\bpromesse\b|\bavant contrat\b|\b(psv|puv)\b/, 'compromis'],
  [/\bdevis\b|\bchiffrage\b|\boffre (lld|lcd|ameublement|meubles?|mobilier|deco|decoration)\b/, 'devis'],
  [/\boffres?\b|\bproposition d achat\b|\blettre d intention\b/, 'offre'],
  [/\bfiche (de |d )?(projet|presentation|investissement|commerciale|analyse)\b|\brapport analytique\b/, 'fiche_projet'],
  [/\bactes?\b(?! de (naissance|mariage|deces|caution))|\battestation (de |d )?(propriete|vente|notariee|acquisition)\b|\btitre de propriete\b/, 'acte'],
  [/\bplans?\b|\bcroquis\b|\bcotes\b|\btroisd\b|\bvisite virtuelle\b/, 'plan'],
  [/\bphotos?\b/, 'photo'],
  [/\bprets?\b|\bfinancements?\b|\bbanque\b|\bbancaire\b|\bcredit\b|\bemprunt\b/, 'financement'],
  // Reconnus, sans type à eux : inutile de poser la question
  [/\b(dpe|diagnostics?|ddt|erp|amiante|plomb|pv|assemblee|reglement|copropriete|bail|baux|mandat|etat des lieux|taxe fonciere|assurance|cahier des charges|moodboard|shopping|questionnaire|passation|permis de construire|consuel)\b/, 'autre'],
]

/** Type deviné d'après le nom ; null quand rien ne l'indique : l'écran pose alors la question, il ne devine jamais en silence. */
export function devinerCategorie(nom: string): CategorieDocument | null {
  if (nomSansSens(nom)) return null
  const m = mots(nom)
  return INDICES.find(([re]) => re.test(m))?.[1] ?? null
}

/** Pièce d'identité, d'après le nom : elles ne se gardent pas dans Studio (spécification, section 13). */
export const semblePieceIdentite = (nom: string): boolean =>
  /\b(cni|passeports?|carte (nationale )?d identite|pieces? d identite|titre de sejour|permis de conduire|livret de famille|acte de naissance)\b/.test(mots(nom))

// ─── Formats et tailles ───────────────────────────────────────────────────────

/** Taille maximale d'un fichier (contrainte de la table et du stockage). */
export const TAILLE_MAX_DOCUMENT = 50 * 1024 * 1024

/** Extension → type MIME, tels que le stockage les accepte. */
const FORMATS: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

/** À passer au sélecteur de fichiers : photos de l'iPhone (HEIC) comprises, converties avant l'envoi. */
export const FORMATS_ACCEPTES = '.pdf,.doc,.docx,.xls,.xlsx,image/*,.heic,.heif'
export const FORMATS_LISIBLES = 'PDF, photo, Word ou Excel'

/** Format d'un fichier prêt à partir, d'après son extension puis son type ; null s'il n'est pas accepté. */
export function formatDocument(f: { name: string; type: string }): { extension: string; mime: string } | null {
  const { extension } = separerNom(f.name)
  if (FORMATS[extension]) return { extension, mime: FORMATS[extension] }
  const parType = Object.entries(FORMATS).find(([, mime]) => mime === f.type)
  // Une extension inconnue l'emporte sur le type : « .docm » n'est pas un Word ordinaire
  return parType && !extension ? { extension: parType[0], mime: parType[1] } : null
}

/** Affichés dans le navigateur ; les autres (Word, Excel) se téléchargent. */
export const estAffichable = (mime: string | null): boolean => mime === 'application/pdf' || !!mime?.startsWith('image/')

export type NatureFichier = 'pdf' | 'image' | 'tableur' | 'texte'
export function natureFichier(mime: string | null): NatureFichier {
  if (mime?.startsWith('image/')) return 'image'
  if (mime === FORMATS.xls || mime === FORMATS.xlsx) return 'tableur'
  if (mime === FORMATS.doc || mime === FORMATS.docx) return 'texte'
  return 'pdf'
}

/** « 850 Ko », « 2,4 Mo ». */
export function tailleFichier(octets: number): string {
  if (octets < 1024 * 1024) return `${Math.max(1, Math.round(octets / 1024)).toLocaleString('fr-FR')}\u00a0Ko`
  return `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0Mo`
}

// ─── Noms ─────────────────────────────────────────────────────────────────────

/** Longueur du nom affiché (contrainte de la table documents). */
export const NOM_DOCUMENT_MAX = 200

/** Nom d'un document, sans et avec son extension, pour le renommer sans la perdre. */
export function partiesNom(nom: string): { base: string; suffixe: string } {
  const { base, extension } = separerNom(nom)
  return FORMATS[extension] ? { base, suffixe: nom.trim().slice(base.length) } : { base: nom.trim(), suffixe: '' }
}

/** Accents en un seul caractère (macOS les envoie en deux), espaces simples, jamais plus de 200 caractères, extension gardée. */
export function nettoyerNom(nom: string): string {
  const { base, suffixe } = partiesNom(nom.normalize('NFC').replace(/[\p{Cc}\s]+/gu, ' ').trim())
  return `${base.trim().slice(0, NOM_DOCUMENT_MAX - suffixe.length).trim()}${suffixe}`
}

/**
 * Nom proposé pour un fichier : le sien, ou celui de son type quand il ne dit rien (« IMG_1234.jpg » → « Devis.jpg », puis
 * « Devis 2.jpg »). `pris` : noms déjà au dossier et dans le même envoi.
 */
export function nomPropose(nom: string, categorie: CategorieDocument | null, pris: string[]): string {
  const propre = nettoyerNom(nom)
  if (!nomSansSens(propre) || !categorie || categorie === 'autre') return propre
  const { extension } = separerNom(propre)
  const suffixe = extension ? `.${extension}` : ''
  const deja = new Set(pris.map((n) => sansAccents(partiesNom(n).base)))
  const base = MOTS_CATEGORIE[categorie].nom
  for (let n = 1; ; n++) {
    const essai = n === 1 ? base : `${base} ${n}`
    if (!deja.has(sansAccents(essai))) return `${essai}${suffixe}`
  }
}

/** Nom du fichier dans le stockage : lettres sans accent, chiffres et tirets, comme la contrainte documents_storage_path_check. */
export function nomStockage(nom: string, extension: string): string {
  const base = sansAccents(separerNom(nom).base).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '')
  return `${base || 'document'}.${extension}`
}

/** Nom du fichier téléchargé ou joint à un mail : celui du document, sans les signes qu'un ordinateur refuse (« 12/14 rue… »), avec une extension qu'il sait ouvrir. */
export function nomTelecharge(brut: string, mime: string | null): string {
  const nom = brut.replace(/[\\/:*?"<>|]+/g, '-')
  const { extension } = separerNom(nom)
  if (mime && FORMATS[extension] === mime) return nom
  const attendue = Object.entries(FORMATS).find(([, m]) => m === mime)?.[0]
  return attendue ? `${nom}.${attendue}` : nom
}

// ─── Documents d'un dossier ───────────────────────────────────────────────────

/** Adresse d'un document (app/documents/[id]/route.ts) : ouvert dans le navigateur, ou enregistré. */
export const adresseDocument = (id: string, telecharger = false): string => `/documents/${id}${telecharger ? '?telecharger=1' : ''}`

export interface DocumentDossier {
  id: string
  clientId: string
  /** null : rangé au niveau du client. */
  operationId: string | null
  categorie: CategorieDocument
  nom: string
  mime: string | null
  taille: number | null
  confidentiel: boolean
  /** null : repris de Notion. */
  ajoutePar: string | null
  creeLe: string
  /** À la corbeille depuis. */
  supprimeLe: string | null
  supprimePar: string | null
  /** Préparé pour ce mail et envoyé avec lui (étape 3) ; null : ajouté au dossier. */
  emailId: string | null
  /** Fiche d'analyse dont ce PDF est tiré, tant qu'elle existe. */
  ficheId: string | null
}
/** Un document qui vient d'être rangé ; `lisible` faux : confidentiel, la personne qui l'ajoute ne peut plus le lire elle-même. */
export interface DocumentRange { document: DocumentDossier; lisible: boolean }

const plusRecent = (a: DocumentDossier, b: DocumentDossier) => b.creeLe.localeCompare(a.creeLe) || a.nom.localeCompare(b.nom, 'fr')

/**
 * Documents d'une opération : les siens, puis ceux du client, les plus récents d'abord. Sans opération (fiche d'un
 * client) : les siens, et le nombre de ceux de chaque opération. Les fiches parties avec un mail sont à part.
 */
export function rangerDocuments(documents: DocumentDossier[], operationId: string | null) {
  const presents = documents.filter((d) => !d.supprimeLe).sort(plusRecent)
  const parOperation = new Map<string, number>()
  for (const d of presents) if (d.operationId) parOperation.set(d.operationId, (parOperation.get(d.operationId) ?? 0) + 1)
  const ranges = presents.filter((d) => !d.emailId)
  return {
    dossier: ranges.filter((d) => d.operationId === operationId),
    client: operationId ? ranges.filter((d) => d.operationId === null) : [],
    envoyes: presents.filter((d) => d.emailId && d.operationId === operationId),
    parOperation,
    corbeille: documents.filter((d) => d.supprimeLe && (d.operationId === operationId || d.operationId === null))
      .sort((a, b) => b.supprimeLe!.localeCompare(a.supprimeLe!)),
  }
}

/** Dernier envoi de chaque fiche d'analyse au client, d'après les PDF gardés : « envoyée le 12 déc. ». */
export function envoisDesFiches(documents: DocumentDossier[]): Map<string, string> {
  const envois = new Map<string, string>()
  for (const d of documents) {
    if (d.ficheId && d.emailId && (envois.get(d.ficheId) ?? '') < d.creeLe) envois.set(d.ficheId, d.creeLe)
  }
  return envois
}

/** « Envoyée aujourd'hui », « Envoyée le 12 déc. ». */
export const phraseEnvoi = (iso: string, maintenant: Date = new Date()): string => `Envoyée ${leJour(iso, maintenant)}`

/**
 * Sous le nom d'un document : son type, le jour où il est arrivé et par qui. `qui` : « vous », « Quentin »… Une fiche
 * projet est une copie figée ; un document sans auteur vient de Notion.
 */
export function detailDocument(d: DocumentDossier, qui: string | null, maintenant: Date = new Date()): string {
  const type = libelleCategorie(d.categorie)
  // « Fiche de renseignements.pdf » le dit déjà ; « Autre » n'apprend rien
  const deja = d.categorie === 'autre' || (d.categorie === 'fiche_renseignements' && /\b(renseignements?|criteres?)\b/.test(mots(d.nom)))
  if (d.emailId) return `${phraseEnvoi(d.creeLe, maintenant)}${qui ? ` par ${qui}` : ''}`.replace(/ /g, '\u00a0')
  const origine = !d.ajoutePar ? 'reprise de Notion'
    : d.categorie === 'fiche_projet' ? `figée ${leJour(d.creeLe, maintenant)}`
      : `${jourDit(d.creeLe, maintenant)}${qui ? `, ${qui}` : ''}`
  if (deja) return origine.charAt(0).toUpperCase() + origine.slice(1)
  return `${type} · ${origine.replace(/ /g, '\u00a0')}`   // coupé après le type, jamais avant « vous »
}

/** « aujourd'hui », « hier », « lundi », « le 15 déc. ». */
function leJour(iso: string, maintenant: Date): string {
  const j = jourDit(iso, maintenant)
  return /^\d/.test(j) ? `le ${j}` : j
}

// ─── Corbeille ────────────────────────────────────────────────────────────────

/** Un document supprimé se reprend pendant 30 jours, puis capsul-menage l'efface pour de bon. */
export const JOURS_CORBEILLE = 30

/** « supprimé hier par Quentin, effacé le 27 janvier ». */
export function detailCorbeille(d: DocumentDossier, qui: string | null, maintenant: Date = new Date()): string {
  const fin = new Date(d.supprimeLe ?? d.creeLe)
  fin.setUTCDate(fin.getUTCDate() + JOURS_CORBEILLE)
  return `Supprimé ${leJour(d.supprimeLe ?? d.creeLe, maintenant)}${qui ? ` par ${qui}` : ''}, effacé le ${jourEtMois(fin.toISOString())}`
}

// ─── Fil ──────────────────────────────────────────────────────────────────────

const FAITS = { document_ajoute: 'ajouté', document_supprime: 'supprimé', document_retabli: 'rétabli' } as const
export type EvenementDocument = keyof typeof FAITS
export const estEvenementDocument = (e: string | null): e is EvenementDocument => e !== null && e in FAITS

const categorieLue = (v: unknown): CategorieDocument => (CATEGORIES_DOCUMENT.includes(v as CategorieDocument) ? v as CategorieDocument : 'autre')

/** « Devis ajouté », « Offre supprimée », « 3 photos ajoutées », « 4 documents ajoutés » (types mêlés). */
export function titreEvenementDocument(evenement: EvenementDocument, categories: unknown[]): string {
  const lues = categories.map(categorieLue)
  const type = lues.every((c) => c === lues[0]) ? lues[0] ?? 'autre' : 'autre'
  const m = MOTS_CATEGORIE[type]
  const n = lues.length
  const fait = `${FAITS[evenement]}${m.feminin ? 'e' : ''}${n > 1 ? 's' : ''}`
  return n > 1 ? `${n} ${m.pluriel} ${fait}` : `${m.nom} ${fait}`
}

// ─── Tâches qui attendent un document ─────────────────────────────────────────

/**
 * Tâches de la liste (identifiants fixes, migration v2_taches) qui se terminent par un document : « + Ajouter un devis »
 * sur la ligne. `suffit` : le document déposé, la tâche est faite ; sinon (deux devis, un projet à étudier avec le
 * client) la fenêtre propose de la cocher, sans le faire d'office.
 */
const DOCUMENTS_ATTENDUS: Record<string, { categorie: CategorieDocument; suffit: boolean }> = {
  '7ac4e000-0000-4000-8000-000000000001': { categorie: 'fiche_renseignements', suffit: false },   // récupérer la fiche et les documents
  '7ac4e000-0000-4000-8000-000000000004': { categorie: 'offre', suffit: true },                   // déposer l'offre signée
  '7ac4e000-0000-4000-8000-000000000005': { categorie: 'offre', suffit: true },                   // déposer l'offre contresignée
  '7ac4e000-0000-4000-8000-000000000008': { categorie: 'devis', suffit: true },                   // devis travaux
  '7ac4e000-0000-4000-8000-000000000010': { categorie: 'devis', suffit: true },                   // devis ameublement
  '7ac4e000-0000-4000-8000-000000000013': { categorie: 'compromis', suffit: false },              // étudier le projet de compromis
  '7ac4e000-0000-4000-8000-000000000023': { categorie: 'devis', suffit: false },                  // collecter les 2 devis signés
}

export const documentAttendu = (modeleId: string | null) => (modeleId ? DOCUMENTS_ATTENDUS[modeleId] ?? null : null)
/** Modèles attendus, pour test/documents.ts. */
export const MODELES_AVEC_DOCUMENT = Object.keys(DOCUMENTS_ATTENDUS)
