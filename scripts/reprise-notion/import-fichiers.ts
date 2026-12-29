// Fichiers de Notion (spécification v2, section 10 ; sprint 5, étape 2) : où va chaque fichier d'une page reprise, sous
// quel type et quel nom, et lesquels sont déjà dans Studio. Aucune base ni réseau ici : l'écriture est dans fichiers.ts.
//
// Un fichier est reconnu par son contenu, jamais par son rang ni par son nom. Réordonner, renommer ou retirer un fichier
// dans Notion ne crée donc aucun doublon ; un fichier remplacé par un autre du même nom est bien un nouveau document. Un
// document repris vit ensuite dans Studio : renommé, rangé ailleurs, supprimé ou effacé, il le reste.
import { sansAccents } from '../../lib/data/mentions'
import {
  NOM_DOCUMENT_MAX, TAILLE_MAX_DOCUMENT, devinerCategorie, estConfidentielle, formatDocument, nomPropose, nomStockage, partiesNom, semblePieceIdentite,
  tailleFichier, type CategorieDocument,
} from '../../lib/data/documents'
import type { CodeBase } from './bases'
import { sha256 } from './commun'

/** Client et opération où ranger les fichiers d'une page ; sans opération : au niveau du client. */
export interface Dossier { clientId: string; operationId: string | null }

/** Un fichier listé par une page, relu à l'instant dans Notion. */
export interface FichierListe {
  base: CodeBase
  page_id: string
  propriete: string
  rang: number
  nom: string
  /** Lien externe : Notion ne garde pas le fichier, le lien reste dans import_notion. */
  externe: boolean
  /** Identité du fichier chez Notion : change à chaque nouvel envoi, jamais quand on le renomme ou le déplace. */
  source: string
}

/** Ce que contient un fichier téléchargé. */
export interface Contenu { sha256: string; taille: number; extension: string; mime: string }

/** Document repris lors d'un passage précédent (reprise.correspondances, table_cible « documents »). */
export interface DocumentRepris {
  base: string
  page_id: string
  rang: number
  cible_id: string
  valeurs: ValeursFichier | null
}

/** Gardé dans reprise.correspondances.valeurs : le fichier de Notion, et la ligne telle que la reprise l'a rangée. */
export interface ValeursFichier {
  propriete: string
  rang: number
  nom: string
  source: string
  sha256: string
  taille: number
  /** null : le même contenu était déjà au dossier, la reprise n'a rien créé. */
  range: { nom: string; categorie: CategorieDocument; operation_id: string | null; confidentiel: boolean } | null
}

export interface DocumentExistant {
  id: string
  client_id: string
  operation_id: string | null
  nom: string
  sha256: string | null
  taille_octets: number | null
  storage_path: string
  corbeille: boolean
}

export interface LigneDocument {
  id: string
  client_id: string
  operation_id: string | null
  categorie: CategorieDocument
  nom: string
  storage_path: string
  type_mime: string
  taille_octets: number
  statut: 'disponible'
  confidentiel: boolean
  sha256: string
  notion_ref: string
  created_at: string
}

/** Sans contenu : rien à télécharger, le fichier est déjà repris ou reste de côté. */
export type FichierTrie = FichierListe & { etat: 'a_telecharger' | 'deja_repris' | 'externe' | 'laisse' | 'piece_identite' }

// ─── Identités ────────────────────────────────────────────────────────────────────────────────────────────────

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
/**
 * Ce qui ne change pas dans le lien signé d'un fichier : « /<espace>/<fichier>/<nom> » chez Notion (300 fichiers sur 300 au
 * 29 décembre 2026), dont seuls les deux identifiants comptent ; ailleurs, le chemin entier. Une autre forme un jour, et les
 * fichiers seraient seulement retéléchargés : c'est leur contenu qui les fait reconnaître.
 */
export function sourceDuLien(lien: string | null): string {
  if (!lien) return sha256('')
  try {
    const chemin = new URL(lien).pathname
    return sha256(new RegExp(`^/${UUID}/${UUID}(?=/)`, 'i').exec(chemin)?.[0] ?? chemin)
  } catch { return sha256(lien) }
}
/** Numéro court d'un fichier, pour le rapport et l'option --sauf. */
export const numeroFichier = (source: string) => source.slice(0, 12)

/** documents.notion_ref : une page ne donne qu'une fois le même contenu. */
export const refDocument = (pageId: string, sha: string) => `${pageId}:${sha}`
/**
 * Identifiant d'un document repris (UUID version 8), tiré de sa page et de son contenu : un passage interrompu retrouve
 * ses fichiers déjà rangés au lieu d'en laisser derrière lui.
 */
export function idDocument(pageId: string, sha: string): string {
  const h = sha256(`capsul:document:${pageId}:${sha}`)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

// ─── Type, format, nom ────────────────────────────────────────────────────────────────────────────────────────

/**
 * Type des documents de chaque colonne. « Devis validés » sert aussi aux factures et aux plans (une cinquantaine de
 * factures au 29 décembre 2026) : quand le nom du fichier le dit, il l'emporte. Les deux autres n'ont qu'un usage.
 */
export const COLONNES_DE_FICHIERS: Record<string, { categorie: CategorieDocument; selonLeNom: boolean }> = {
  'suivi_projets:Devis validés': { categorie: 'devis', selonLeNom: true },
  'suivi_projets:Fiche projet': { categorie: 'fiche_projet', selonLeNom: false },
  'clients_recherche:Fiche de renseignements': { categorie: 'fiche_renseignements', selonLeNom: false },
}

/** Colonne de fichiers que l'inventaire ne connaît pas (ajoutée ou renommée dans Notion) : son type, et qui la voit, restent à dire. */
export const colonneInconnue = (f: Pick<FichierListe, 'base' | 'propriete'>): boolean => !f.propriete.startsWith('(') && !COLONNES_DE_FICHIERS[`${f.base}:${f.propriete}`]

/**
 * Un fichier du texte d'une page : son nom le dit, sinon « Autre ». Un nom de pièce confidentielle (offre de prêt, avis
 * d'imposition…) l'emporte dans toutes les colonnes : mieux vaut la montrer à trop peu de monde qu'à toute l'équipe.
 */
export function categorieFichier(f: Pick<FichierListe, 'base' | 'propriete' | 'nom'>): CategorieDocument {
  const colonne = COLONNES_DE_FICHIERS[`${f.base}:${f.propriete}`]
  const devinee = devinerCategorie(f.nom)
  if (colonne && !colonne.selonLeNom && !estConfidentielle(devinee)) return colonne.categorie
  return devinee ?? colonne?.categorie ?? 'autre'
}

const commencePar = (o: Buffer, ...octets: number[]) => octets.every((x, i) => o[i] === x)

/** Format d'après le contenu, jamais d'après l'extension seule ; null s'il n'est pas de ceux que Studio garde. */
export function formatDuContenu(nom: string, o: Buffer): { extension: string; mime: string } | null {
  const dite = /\.([a-z0-9]{1,5})$/i.exec(nom.trim())?.[1].toLowerCase() ?? ''
  let extension: string | null = null
  if (o.subarray(0, 1024).includes('%PDF-')) extension = 'pdf'
  else if (commencePar(o, 0xff, 0xd8, 0xff)) extension = dite === 'jpeg' ? 'jpeg' : 'jpg'
  else if (commencePar(o, 0x89, 0x50, 0x4e, 0x47)) extension = 'png'
  else if (o.toString('latin1', 0, 4) === 'RIFF' && o.toString('latin1', 8, 12) === 'WEBP') extension = 'webp'
  else if (commencePar(o, 0x50, 0x4b, 0x03, 0x04)) extension = o.includes('word/document.xml') ? 'docx' : o.includes('xl/workbook.xml') ? 'xlsx' : null
  else if (commencePar(o, 0xd0, 0xcf, 0x11, 0xe0) && (dite === 'doc' || dite === 'xls')) extension = dite
  return extension ? formatDocument({ name: `x.${extension}`, type: '' }) : null
}

const cleNom = (nom: string) => sansAccents(nom).trim()

/**
 * Nom affiché : celui de Notion, ou celui de son type quand il ne dit rien (« IMG_1234.jpg » → « Devis.jpg »), comme pour
 * un fichier ajouté depuis Studio. Un autre fichier du dossier porte déjà ce nom : « Devis (2).pdf », pour que personne ne
 * supprime l'un en le croyant en double.
 */
export function nomDocument(nom: string, categorie: CategorieDocument, pris: string[]): string {
  const propose = nomPropose(nom, categorie, pris) || 'Document'
  const deja = new Set(pris.map(cleNom))
  if (!deja.has(cleNom(propose))) return propose
  const { base, suffixe } = partiesNom(propose)
  for (let n = 2; ; n++) {
    const essai = `${base.slice(0, NOM_DOCUMENT_MAX - suffixe.length - 6).trim()} (${n})${suffixe}`
    if (!deja.has(cleNom(essai))) return essai
  }
}

// ─── Tri : ce qu'il faut télécharger ──────────────────────────────────────────────────────────────────────────

const clePage = (f: { base: string; page_id: string }) => `${f.base}:${f.page_id}`

/** `sauf` : numéros des fichiers à laisser de côté (option --sauf, pour un fichier que rien ne débloque). */
export function trierFichiers(listes: FichierListe[], repris: DocumentRepris[], sauf: Set<string> = new Set()): FichierTrie[] {
  const connus = new Set(repris.filter((r) => r.valeurs).map((r) => `${clePage(r)}:${r.valeurs!.source}`))
  return listes.map((f) => ({
    ...f,
    etat: connus.has(`${clePage(f)}:${f.source}`) ? 'deja_repris'
      : sauf.has(numeroFichier(f.source)) ? 'laisse'
        : f.externe ? 'externe'
          : semblePieceIdentite(f.nom) ? 'piece_identite' : 'a_telecharger',
  }))
}

/** Refus d'un fichier téléchargé, ou son contenu. */
export function examiner(f: FichierListe, octets: Buffer, sha: string): Contenu | { code: string; message: string } {
  if (octets.length === 0) return { code: 'fichier_vide', message: 'Fichier vide' }
  if (octets.length > TAILLE_MAX_DOCUMENT) return refusTaille(octets.length)
  const format = formatDuContenu(f.nom, octets)
  if (!format) return { code: 'format_refuse', message: 'Format que Studio ne garde pas (ni PDF, ni image JPEG, PNG ou WebP, ni Word, ni Excel)' }
  return { sha256: sha, taille: octets.length, ...format }
}
export const refusTaille = (octets: number) => ({ code: 'fichier_trop_gros', message: `Fichier de ${tailleFichier(octets)}, pour ${tailleFichier(TAILLE_MAX_DOCUMENT)} au plus` })

// ─── Plan ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CorrespondanceDocument { base: string; page_id: string; rang: number; cible_id: string; valeurs: ValeursFichier }

export interface PlanFichiers {
  nouveaux: { ligne: LigneDocument; fichier: FichierListe }[]
  /** Contenu déjà repris de cette page, sous un autre envoi. */
  dejaRepris: FichierListe[]
  /** Même contenu qu'un document du même dossier : relié à lui, rangé une seule fois. */
  identiques: { fichier: FichierListe; document: string }[]
  correspondances: CorrespondanceDocument[]
}

/**
 * Lignes à écrire pour les fichiers téléchargés. `documents` : ceux des dossiers visés, avec leur empreinte quand elle est
 * connue. `creeLe` : création de chaque page dans Notion, seule date qu'elle donne pour ses fichiers.
 */
export function planifierFichiers(
  telecharges: { fichier: FichierListe; contenu: Contenu }[],
  { dossiers, creeLe, repris, documents }: { dossiers: Map<string, Dossier>; creeLe: Map<string, string>; repris: DocumentRepris[]; documents: DocumentExistant[] },
): PlanFichiers {
  const plan: PlanFichiers = { nouveaux: [], dejaRepris: [], identiques: [], correspondances: [] }
  const dejaDeLaPage = new Set(repris.filter((r) => r.valeurs).map((r) => `${clePage(r)}:${r.valeurs!.sha256}`))
  const dePage = new Map<string, string>()   // contenus de ce passage : un seul document par page, même sous deux types
  const rangs = new Map<string, number>()
  for (const r of repris) rangs.set(clePage(r), Math.max(rangs.get(clePage(r)) ?? -1, r.rang))
  // Par dossier : documents par empreinte, et noms déjà pris (corbeille comprise : un document rétabli garde le sien). Une
  // copie ajoutée à la main puis jetée ne compte pas : le fichier de Notion serait invisible, puis effacé avec elle
  const cleDossier = (d: { client_id: string; operation_id: string | null }) => `${d.client_id}:${d.operation_id ?? ''}`
  const parContenu = new Map(documents.filter((d) => d.sha256 && !d.corbeille).map((d) => [`${cleDossier(d)}:${d.sha256}`, d.id]))
  const noms = new Map<string, string[]>()
  const nomsDu = (cle: string) => noms.get(cle) ?? noms.set(cle, []).get(cle)!
  for (const d of documents) nomsDu(cleDossier(d)).push(d.nom)

  for (const { fichier: f, contenu: c } of telecharges) {
    const page = clePage(f)
    const dossier = dossiers.get(page)!
    if (dejaDeLaPage.has(`${page}:${c.sha256}`)) { plan.dejaRepris.push(f); continue }
    const rang = (rangs.get(page) ?? -1) + 1
    rangs.set(page, rang)

    const categorie = categorieFichier(f)
    // Comme en base (private.documents_avant) : la fiche de renseignements vaut pour tous les projets du client
    const ou = { client_id: dossier.clientId, operation_id: categorie === 'fiche_renseignements' ? null : dossier.operationId }
    const valeurs = { propriete: f.propriete, rang: f.rang, nom: f.nom, source: f.source, sha256: c.sha256, taille: c.taille }
    const present = dePage.get(`${page}:${c.sha256}`) ?? parContenu.get(`${cleDossier(ou)}:${c.sha256}`)
    if (present) {
      dePage.set(`${page}:${c.sha256}`, present)
      plan.identiques.push({ fichier: f, document: present })
      plan.correspondances.push({ base: f.base, page_id: f.page_id, rang, cible_id: present, valeurs: { ...valeurs, range: null } })
      continue
    }
    const id = idDocument(f.page_id, c.sha256)
    const pris = nomsDu(cleDossier(ou))
    const nom = nomDocument(f.nom, categorie, pris)
    pris.push(nom)
    // Du texte d'une page de client, un fichier que son nom ne range pas : confidentiel, faute de savoir
    const confidentiel = estConfidentielle(categorie) || (categorie === 'autre' && !dossier.operationId)
    dePage.set(`${page}:${c.sha256}`, id)
    parContenu.set(`${cleDossier(ou)}:${c.sha256}`, id)
    plan.nouveaux.push({
      fichier: f,
      ligne: {
        id, ...ou, categorie, nom, storage_path: `${id}/${nomStockage(nom, c.extension)}`, type_mime: c.mime, taille_octets: c.taille, statut: 'disponible',
        confidentiel, sha256: c.sha256, notion_ref: refDocument(f.page_id, c.sha256), created_at: creeLe.get(page)!,
      },
    })
    plan.correspondances.push({ base: f.base, page_id: f.page_id, rang, cible_id: id, valeurs: { ...valeurs, range: { nom, categorie, operation_id: ou.operation_id, confidentiel } } })
  }
  return plan
}

/** Fichiers repris qui ne sont plus dans leur page : leur document reste dans Studio. */
export function disparusDeNotion(listes: FichierListe[], repris: DocumentRepris[], pagesRelues: Set<string>, contenus: Map<string, string>): DocumentRepris[] {
  const la = new Set(listes.flatMap((f) => [`${clePage(f)}:${f.source}`, ...(contenus.has(f.source) ? [`${clePage(f)}:${contenus.get(f.source)}`] : [])]))
  return repris.filter((r) => r.valeurs && pagesRelues.has(clePage(r)) && !la.has(`${clePage(r)}:${r.valeurs.source}`) && !la.has(`${clePage(r)}:${r.valeurs.sha256}`))
}
