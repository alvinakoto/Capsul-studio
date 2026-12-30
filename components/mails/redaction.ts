// Ce que tient la fenêtre d'un mail (v2, sprint 5, étape 3) : tout son état en un seul endroit, et les règles qui le font passer
// d'un état à l'autre, sans rien d'affiché ni aucun accès au réseau (test/mails.ts, section 5). L'état dit ce que la personne veut
// envoyer. Ce qui ne peut pas partir s'en déduit (indisponible, sansAdresse), reste à sa place, en rouge, et retient l'envoi :
// Studio ne retire jamais rien de lui-même. L'état vivant, le brouillon et l'envoi : useRedaction.ts. Textes : lib/data/mails.ts.

import { QUI_VOIT_CONFIDENTIEL, type DocumentDossier, type DocumentRange } from '@/lib/data/documents'
import {
  ADRESSES_MAX, FICHE_CRITERES, OBJET_MAX, PIECES_MAX, TAILLE_MAX_MAIL, adresseValide, cleModele, enumerer, lireAdresses, mailTropLourd, mesModeles, nomBien, nomFiche, passagesACompleter, pieceDeFiche, remplirChamps, sansModele,
  suivreChamps, type Bien, type CodeModele, type ContenuMail, type ContexteMail, type ModeleMail, type Passage, type TexteModele,
} from '@/lib/data/mails'
import { sansAccents } from '@/lib/data/mentions'
import type { ImageSignature, Signataire } from '@/lib/data/signature'
import { nomPersonne, type Client, type Personne } from '@/lib/supabase/clients'
import { fichePerimee, type FichePreparee } from '@/lib/supabase/mails'
import type { FicheAEnvoyer, FicheResume } from '@/lib/supabase/operations'

// ─── État ─────────────────────────────────────────────────────────────────────

export interface AmorceMail {
  client: { id: string; nom: string }
  /** `ville` absente : la fenêtre la lit. */
  operation?: { id: string; adresse: string; ville?: string | null } | null
  /** Modèle choisi d'avance (tâche, fiche d'analyse). */
  modele?: CodeModele
  /** Fiche d'analyse à joindre d'office. */
  ficheId?: string
  /** Tâche d'où la fenêtre s'est ouverte : elle propose de la cocher (`suffit` : d'office). */
  tache?: { titre: string; suffit: boolean; cocher: () => void }
  /** Client modifié depuis la fenêtre (adresse ajoutée, statut) : la page suit. */
  onClient?: (modifie: Partial<Client>) => void
}

/** Ce qu'un collègue, ou un autre onglet, peut changer pendant qu'on écrit : relu avant chaque envoi (confronter). */
export interface DossierMail {
  client: Client
  /** Statut montré sur sa fiche : « Sous projet » se déduit de ses opérations, quoi que dise le statut saisi. */
  statutAffiche: string
  fiches: FicheAEnvoyer[]
  documents: DocumentDossier[]
  /** Dernier envoi de chaque fiche. */
  envois: Map<string, string>
}

/** Ce que sait la fenêtre. */
export interface DonneesMail extends DossierMail {
  /** La base laisse cette personne lui écrire. */
  peutEcrire: boolean
  /** Ville de l'opération, sinon villes recherchées par le client. */
  villes: string[]
  signataire: Signataire
  /** Image de sa signature ; null : ses coordonnées en texte. */
  image: ImageSignature | null
  /** Modèles enregistrés de la personne. */
  miens: ModeleMail[]
  /** Adresses de l'équipe, proposées en copie. */
  equipe: { nom: string; email: string }[]
  /** Tâche « Envoyer une première sélection » encore à faire : un mail qui porte une fiche la fait. */
  premiereSelection: { id: string; titre: string } | null
}

/** Une personne à qui écrire, comme on la nommait en dernier ; son adresse, elle, se lit toujours sur la fiche du client. */
export interface Destinataire { id: string; prenom: string | null; nom: string }

/** Une fiche d'analyse, dont le PDF se prépare : ni `pdf` ni `erreur`, il est en route. */
export interface PieceFiche {
  type: 'fiche'
  ficheId: string
  nom: string
  /** Ce qu'en dit le texte du mail. */
  bien: Bien
  /** Seconde fiche à la même adresse : 2, et « (2) » dans son nom. */
  rang: number
  allegement: 'legere' | 'serree'
  /** Combien de fois elle s'est refaite : un PDF demandé avant une correction ne passe pas pour celui d'après. */
  essai: number
  pdf: FichePreparee | null
  erreur: string | null
  /** Jointe par Studio avec le modèle « Proposition » : elle part avec lui si on en change. */
  auto: boolean
}
interface PieceDocument {
  type: 'document'
  id: string
  nom: string
  taille: number
  confidentiel: boolean
  /** Rangé au dossier par la personne, qui n'a pas le droit de le relire : elle ne peut pas l'envoyer non plus. */
  illisible: boolean
}
/** La fiche de critères vierge, à remplir par le client : son PDF se prépare comme celui d'une fiche d'analyse. */
export interface PieceFormulaire extends Pick<PieceFiche, 'nom' | 'essai' | 'pdf' | 'erreur'> {
  type: 'formulaire'
  /** Jointe par Studio avec le modèle « Documents à fournir » : elle part avec lui si on en change. */
  auto: boolean
}
/** Dont le PDF se prépare à l'ouverture de la fenêtre. */
export type PiecePreparee = PieceFiche | PieceFormulaire
export type Piece = PiecePreparee | PieceDocument

/** Ce que la personne a écrit et choisi, y compris ce qu'elle a tapé sans le poser : rien d'autre ne le retient. */
export interface Etat {
  /** cleModele ; « » : aucun. */
  modele: string
  objet: string
  corps: string
  /** Dans l'ordre de la fiche du client. */
  a: Destinataire[]
  copies: string[]
  /** Adresses tapées, pas encore posées : en copie (null : ligne fermée), et par personne qui n'en a pas (absente : champ fermé). */
  enSaisie: { copie: string | null; adresses: Record<string, string> }
  pieces: Piece[]
}

export interface EtatFenetre {
  donnees: DonneesMail
  etat: Etat
  /** Ce qu'on dit à la personne du dernier envoi, ou de ce qui vient de changer ; s'efface dès qu'elle modifie le mail. */
  retour: { ton: 'erreur' | 'attention' | 'succes'; texte: string } | null
}

/** Gardé sur l'appareil jusqu'à l'envoi (lib/hooks/brouillon.ts). Les fiches se préparent de nouveau à la reprise. */
export interface MailGarde extends Etat {
  /** D'où la fenêtre s'est ouverte (origineDe) : rouverte de là, elle reprend ce mail d'elle-même. */
  origine: string
  cle: string
  /** Un envoi est parti avec cette clé, sans réponse connue. */
  tente: boolean
}
const textes = (...x: unknown[]) => x.every((t) => typeof t === 'string')
/** Écrit par une autre version de Studio, il peut avoir une autre forme : ignoré, plutôt qu'une fenêtre qui ne s'ouvre plus. */
export const estMailGarde = (v: unknown): v is MailGarde => {
  const g = v as Partial<MailGarde> | null
  return !!g && textes(g.origine, g.modele, g.objet, g.corps, g.cle) && !!g.enSaisie?.adresses && Array.isArray(g.a) && Array.isArray(g.copies) && Array.isArray(g.pieces)
    && g.a.every((d) => textes(d?.id, d?.nom) && (d.prenom === null || textes(d.prenom))) && textes(...g.copies)
    && g.pieces.every((p) => (p?.type === 'fiche' ? textes(p.ficheId, p.nom, p.bien?.adresse) && p.rang > 0 : p?.type === 'formulaire' ? textes(p.nom) : p?.type === 'document' && textes(p.id, p.nom) && p.taille >= 0))
}
/** Une fiche d'analyse, un modèle, ou simplement la fiche du client ou de l'opération. */
export const origineDe = (amorce: AmorceMail): string => amorce.ficheId ?? amorce.modele ?? ''

// ─── Pièces ───────────────────────────────────────────────────────────────────

/** Au-delà, Studio ne choisit pas à la place de la personne. */
const FICHES_D_OFFICE = 3

const bienDe = (f: Pick<FicheResume, 'adresse' | 'nom' | 'ville'>): Bien => ({ adresse: f.adresse ?? f.nom, ville: f.ville })
const memeAdresse = (a: Bien, b: Bien) => sansAccents(a.adresse).trim() === sansAccents(b.adresse).trim()
const nomPiece = (b: Bien, rang: number) => nomFiche(b.adresse, rang).slice(0, -4)

const pieceFiche = (f: FicheResume, auto: boolean, rang: number): PieceFiche =>
  ({ type: 'fiche', ficheId: f.id, nom: nomPiece(bienDe(f), rang), bien: bienDe(f), rang, allegement: 'legere', essai: 0, pdf: null, erreur: null, auto })
/** La même, à préparer de nouveau. */
export const ficheARefaire = <P extends PiecePreparee>(p: P): P => ({ ...p, essai: p.essai + 1, pdf: null, erreur: null })
export const pieceDocument = (d: DocumentDossier): PieceDocument => ({ type: 'document', id: d.id, nom: d.nom, taille: d.taille ?? 0, confidentiel: d.confidentiel, illisible: false })
export const pieceFormulaire = (auto: boolean): PieceFormulaire => ({ type: 'formulaire', nom: FICHE_CRITERES.nom, essai: 0, pdf: null, erreur: null, auto })
/** Identité d'une pièce dans la liste, et dans les listes à l'écran. */
export const clePiece = (p: Piece): string => (p.type === 'fiche' ? p.ficheId : p.type === 'formulaire' ? FICHE_CRITERES.cle : p.id)
/** Le document qui partira ; null : son PDF n'est pas prêt. */
export const fichierDe = (p: Piece): { id: string; taille: number } | null => (p.type === 'document' ? p : p.pdf)
/** Le PDF que cette fiche attend : le même tant que rien n'oblige à le refaire. */
export const pdfAttendu = (p: PiecePreparee): string => (p.type === 'fiche' ? [p.ficheId, p.allegement, p.rang, p.essai] : [clePiece(p), p.essai]).join(' ')

/** Pourquoi une fiche ne se joint pas (sans loyer, son PDF aurait des montants vides), ou ce qu'il faut en savoir. */
export const reserveFiche = (f: FicheResume): { texte: string; bloquante: boolean } | null =>
  !f.simulee ? { texte: 'simulation à terminer', bloquante: true } : f.archivee ? { texte: 'archivée', bloquante: false } : null

/**
 * Fiches jamais envoyées et prêtes à l'être, une par adresse (la plus récente : une copie corrigée remplace l'originale), quand
 * elles sont assez peu pour qu'on les joigne toutes.
 */
export function fichesDOffice({ fiches, envois }: { fiches: FicheResume[]; envois: Map<string, string> }): FicheResume[] {
  const neuves = [...fiches].sort((a, b) => b.creeLe.localeCompare(a.creeLe)).filter((f) => !envois.has(f.id) && reserveFiche(f) === null)
  const uniques = neuves.filter((f, i) => neuves.findIndex((x) => memeAdresse(bienDe(x), bienDe(f))) === i)
  return uniques.length <= FICHES_D_OFFICE ? uniques : []
}

/** « Fiche 14 rue … n'était plus à jour… », « Fiche 14 rue … et Fiche 2 rue … n'étaient plus à jour… ». */
const phraseFiches = (noms: string[], une: string, plusieurs: string) => (noms.length === 0 ? [] : [`${enumerer(noms)} ${noms.length > 1 ? plusieurs : une}`])

/** « Envoyer » touché alors qu'une fiche, débloquée à l'instant, se prépare encore : rien n'est parti, il faudra y revenir. */
export const phraseDebloquees = (noms: string[]): string =>
  phraseFiches(noms, 'peut de nouveau partir. Regardez-la si besoin, puis envoyez.', 'peuvent de nouveau partir. Regardez-les si besoin, puis envoyez.').join('')

/** Une copie verrait une pièce confidentielle, collègue compris (tous n'y ont pas droit) : on le dit avant l'envoi. */
export function copieConfidentielle({ pieces, copies }: Pick<Etat, 'pieces' | 'copies'>): { adresses: string[]; pieces: string[] } | null {
  const secretes = pieces.flatMap((p) => (p.type === 'document' && p.confidentiel ? [p.nom] : []))
  return secretes.length > 0 && copies.length > 0 ? { adresses: copies, pieces: secretes } : null
}

// ─── Destinataires ────────────────────────────────────────────────────────────

const prenomOuNom = (p: Pick<Personne, 'prenom' | 'nom'>): string => p.prenom?.trim() || nomPersonne(p)
/** « Nora et Hugo » : les prénoms, sinon les noms ; le nom du client si personne n'est nommé. */
export const nomsDes = (personnes: Pick<Personne, 'prenom' | 'nom'>[], repli: string): string => enumerer(personnes.map(prenomOuNom).filter(Boolean)) || repli

export const destinataire = (p: Personne): Destinataire => ({ id: p.id, prenom: p.prenom, nom: nomPersonne(p) })

/** Son adresse peut recevoir un mail ; sinon, elle se saisit dans la fenêtre. Reprise de Notion, elle peut être mal écrite. */
export const joignable = (p: Personne | undefined): p is Personne & { email: string } => !!p?.email && adresseValide(p.email)

// ─── Règles ───────────────────────────────────────────────────────────────────

/**
 * Ce qui empêche l'envoi, et où. `refus` : une personne ou une pièce en rouge ; `personne` : une adresse tapée, pas ajoutée.
 * `dossier` : le dossier le disait à la dernière lecture ; un collègue, ou une autre fenêtre, l'a peut-être réglé depuis.
 */
export interface Obstacle { champ: 'a' | 'refus' | 'personne' | 'copie' | 'objet' | 'corps' | 'pieces'; texte: string; passage?: Passage; dossier?: true }

/** Pourquoi une pièce ou une personne ne peut pas partir : sur sa pastille, et en toutes lettres à côté d'« Envoyer ». */
export interface Refus { court: string; phrase: string }

/** Passages cités avant l'envoi ; au-delà, leur nombre. */
const PASSAGES_CITES = 3

/** Les règles, pour ce que la fenêtre sait à cet instant. */
export class Redacteur {
  readonly modeles: ModeleMail[]
  constructor(private readonly amorce: AmorceMail, private readonly d: DonneesMail) {
    this.modeles = mesModeles(d.miens)
  }

  /** Texte du modèle, à remplir. */
  texte(modele: string): TexteModele {
    return this.modeles.find((m) => cleModele(m) === modele) ?? sansModele(!!this.amorce.operation)
  }

  private fiche(id: string): FicheAEnvoyer | undefined {
    return this.d.fiches.find((f) => f.id === id)
  }
  private document(id: string): DocumentDossier | undefined {
    return this.d.documents.find((x) => x.id === id && !x.supprimeLe)
  }
  private personne(id: string): Personne | undefined {
    return this.d.client.personnes.find((p) => p.id === id)
  }
  /** Adresses de ce mail, dans l'ordre de la fiche du client. */
  adresses({ a }: Pick<Etat, 'a'>): string[] {
    return a.flatMap((d) => { const p = this.personne(d.id); return joignable(p) ? [p.email] : [] })
  }
  /** Ses destinataires, comme on les nomme : prénom, sinon nom, sinon adresse. */
  noms(a: Destinataire[]): string[] {
    return a.map((d) => prenomOuNom(d) || this.personne(d.id)?.email || 'une personne')
  }

  contexte({ a, pieces }: Pick<Etat, 'a' | 'pieces'>): ContexteMail {
    const biens = pieces.flatMap((p) => (p.type === 'fiche' ? [p.bien] : []))
    return {
      prenoms: a.map((d) => d.prenom ?? ''),
      biens: biens.filter((b, i) => biens.findIndex((x) => nomBien(x) === nomBien(b)) === i),   // deux fiches d'un même bien : un bien
      villes: this.d.villes, adresse: this.amorce.operation?.adresse ?? null,
    }
  }

  /** L'objet et le texte du modèle choisi, à la place des siens. */
  remplir(e: Etat): Etat {
    const [t, c] = [this.texte(e.modele), this.contexte(e)]
    return { ...e, objet: remplirChamps(t.objet, c), corps: remplirChamps(t.corps, c) }
  }

  /** La personne a écrit dans l'objet ou le texte depuis le modèle. */
  retouche(e: Etat): boolean {
    const { objet, corps } = this.remplir(e)
    return objet !== e.objet || corps !== e.corps
  }

  /** Destinataires ou pièces changés : l'objet et le texte suivent. Les fiches se resserrent si le mail devient trop lourd. */
  changer(e: Etat, m: Partial<Pick<Etat, 'a' | 'pieces'>>): Etat {
    const suite = { ...e, a: this.ordonner(m.a ?? e.a), pieces: this.resserrer(m.pieces ?? e.pieces) }
    const [t, avant, apres] = [this.texte(e.modele), this.contexte(e), this.contexte(suite)]
    return { ...suite, objet: suivreChamps(e.objet, t.objet, avant, apres), corps: suivreChamps(e.corps, t.corps, avant, apres) }
  }
  /** Retirer puis remettre quelqu'un ne change rien : toujours l'ordre de la fiche du client, puis ceux qui n'y sont plus. */
  private ordonner(a: Destinataire[]): Destinataire[] {
    const rang = (d: Destinataire) => { const i = this.d.client.personnes.findIndex((p) => p.id === d.id); return i < 0 ? Infinity : i }
    return a.some((d, i) => i > 0 && rang(a[i - 1]) > rang(d)) ? [...a].sort((x, y) => (rang(x) < rang(y) ? -1 : rang(x) > rang(y) ? 1 : 0)) : a
  }

  /** Fiches ajoutées aux pièces, sans doublon ; deux fiches à la même adresse (deux exploitations comparées) se distinguent. */
  avecFiches(pieces: Piece[], fiches: FicheResume[], auto = false): Piece[] {
    return fiches.reduce((liste, f) => {
      if (liste.some((p) => clePiece(p) === f.id)) return liste
      const pris = liste.flatMap((p) => (p.type === 'fiche' && memeAdresse(p.bien, bienDe(f)) ? [p.rang] : []))
      let rang = 1
      while (pris.includes(rang)) rang++
      return [...liste, pieceFiche(f, auto, rang)]
    }, pieces)
  }

  /** Le mail tel que la fenêtre s'ouvre ; `vide` : le sien est parti, elle ne propose pas de l'envoyer une seconde fois. */
  depart(vide = false): Etat {
    const [modele, demandee] = vide ? ['', undefined] : [this.amorce.modele ?? '', this.amorce.ficheId]
    const fiches = demandee ? this.d.fiches.filter((f) => f.id === demandee) : modele === 'proposition' ? fichesDOffice(this.d) : []
    const jointes = [...this.avecFiches([], fiches, !demandee), ...(modele === 'documents' ? [pieceFormulaire(true)] : [])]
    return this.remplir({
      modele, objet: '', corps: '', a: this.d.client.personnes.filter((p) => p.email).map(destinataire), copies: [], enSaisie: { copie: null, adresses: {} }, pieces: jointes,
    })
  }

  /** Autre modèle : le texte est remplacé. Les pièces jointes d'office par « Proposition » et « Documents à fournir » arrivent et repartent avec lui. */
  appliquer(e: Etat, modele: string): Etat {
    const gardees = e.pieces.filter((p) => p.type === 'document' || !p.auto)
    const pieces = modele === 'proposition' && !gardees.some((p) => p.type === 'fiche') ? this.avecFiches(gardees, fichesDOffice(this.d), true)
      : modele === 'documents' && !gardees.some((p) => p.type === 'formulaire') ? [...gardees, pieceFormulaire(true)] : gardees
    return this.remplir({ ...e, modele, pieces: this.resserrer(pieces) })
  }

  private poids(pieces: Piece[]): number {
    return pieces.reduce((s, p) => s + (fichierDe(p)?.taille ?? 0), 0) + Math.ceil((this.d.image?.contenu.length ?? 0) * 0.75)
  }
  /** Trop lourd pour partir : la phrase à montrer. Rien tant qu'une fiche se prépare : son poids n'est pas connu. */
  tropLourd({ pieces }: Pick<Etat, 'pieces'>): string | null {
    return pieces.every((p) => fichierDe(p)) ? mailTropLourd(this.poids(pieces), pieces.length) : null
  }
  /** Toutes prêtes et trop lourdes ensemble : les fiches se préparent de nouveau, photos plus petites. */
  private resserrer(pieces: Piece[]): Piece[] {
    if (!pieces.every((p) => fichierDe(p)) || this.poids(pieces) <= TAILLE_MAX_MAIL) return pieces
    return pieces.map((p) => (p.type === 'fiche' && p.allegement === 'legere' ? { ...ficheARefaire(p), allegement: 'serree' } : p))
  }

  // ─── Ce qui ne peut pas partir ──────────────────────────────────────────────

  /** Cette pièce ne peut pas, ou plus, partir ; null : elle le peut. */
  indisponible(p: Piece): Refus | null {
    if (p.type === 'document') {
      return this.document(p.id) ? null
        : p.illisible ? { court: 'au dossier, mais vous n’y avez plus accès', phrase: `« ${p.nom} » est confidentiel : seuls ${QUI_VOIT_CONFIDENTIEL} y ont accès. Retirez cette pièce du mail.` }
          : { court: 'plus au dossier', phrase: `« ${p.nom} » n’est plus au dossier. Retirez cette pièce du mail.` }
    }
    if (p.type === 'formulaire') return null
    const f = this.fiche(p.ficheId)
    const reserve = f && reserveFiche(f)
    return !f ? { court: 'plus liée à ce client', phrase: `« ${p.nom} » n’est plus liée à ce client. Retirez cette pièce du mail.` }
      : reserve?.bloquante ? { court: reserve.texte, phrase: `La simulation de « ${p.nom} » est à terminer. Terminez-la, ou retirez cette pièce du mail.` } : null
  }
  /** Cette personne ne peut plus recevoir ce mail ; null : elle le peut. */
  sansAdresse(d: Destinataire): Refus | null {
    const p = this.personne(d.id)
    return joignable(p) ? null
      : !p ? { court: 'plus sur la fiche du client', phrase: `${d.nom} n’est plus sur la fiche du client. Retirez cette personne du mail.` }
        : p.email ? { court: 'adresse mal écrite', phrase: `L’adresse de ${d.nom} est mal écrite : « ${p.email} ». Corrigez-la, ou retirez cette personne du mail.` }
          : { court: 'plus d’adresse mail', phrase: `${d.nom} n’a plus d’adresse mail. Ajoutez-la, ou retirez cette personne du mail.` }
  }
  /** Cette fiche attend son PDF ; une fiche indisponible n'en a pas besoin. */
  enPreparation(p: Piece): p is PiecePreparee {
    return p.type !== 'document' && p.pdf === null && p.erreur === null && this.indisponible(p) === null
  }

  // ─── Adresses en copie ──────────────────────────────────────────────────────

  /** Copies tapées ou collées : les adresses se posent si elles tiennent toutes, le reste attend dans le champ. */
  poserCopies(e: Etat, texte = e.enSaisie.copie): Etat {
    if (!texte?.trim()) return e
    const { valides, refusees } = lireAdresses(texte)
    const copies = [...new Set([...e.copies, ...valides])]
    const tient = copies.length === e.copies.length || e.a.length + copies.length <= ADRESSES_MAX
    return { ...e, copies: tient ? copies : e.copies, enSaisie: { ...e.enSaisie, copie: tient ? refusees.join(', ') : texte } }
  }
  /** Pourquoi une adresse tapée en copie n'est pas posée ; null : rien n'attend. */
  copieRefusee(e: Etat): string | null {
    const { a, copies, enSaisie } = this.poserCopies(e)
    const { valides, refusees } = lireAdresses(enSaisie.copie ?? '')
    if (valides.length > 0 || a.length + copies.length > ADRESSES_MAX) return `${ADRESSES_MAX} adresses au plus par mail, destinataires compris.`
    return refusees.length > 0 ? `En copie, « ${refusees.join(', ')} » n’est pas une adresse. Corrigez-la, ou effacez-la.` : null
  }

  // ─── Envoi ──────────────────────────────────────────────────────────────────

  /**
   * Ce qui manque avant l'envoi, dans l'ordre de la fenêtre ; null : tout y est. Relu à chaque frappe une fois l'envoi demandé : le
   * message disparaît dès que c'est fait. `telQuel` : les passages entre crochets partent comme ils sont.
   */
  obstacle(e: Etat, telQuel = false): Obstacle | null {
    const attendue = this.d.client.personnes.find((p) => !joignable(p) && e.enSaisie.adresses[p.id]?.trim())
    if (attendue) return { champ: 'personne', texte: `L’adresse de ${prenomOuNom(attendue) || 'cette personne'} n’est pas encore ajoutée. Touchez « Ajouter », ou effacez-la.` }
    if (e.a.length === 0) return { champ: 'a', texte: 'Choisissez au moins un destinataire.' }
    const personne = e.a.map((d) => this.sansAdresse(d)).find((x) => x !== null)
    if (personne) return { champ: 'refus', texte: personne.phrase, dossier: true }
    const copie = this.copieRefusee(e)
    if (copie) return { champ: 'copie', texte: copie }
    if (!e.objet.trim()) return { champ: 'objet', texte: 'Il manque l’objet du mail.' }
    if (e.objet.trim().length > OBJET_MAX) return { champ: 'objet', texte: `L’objet est trop long : ${OBJET_MAX} caractères au plus.` }
    if (!e.corps.trim()) return { champ: 'corps', texte: 'Il manque le texte du mail.' }
    const piece = e.pieces.map((p) => this.indisponible(p)).find((x) => x !== null)
    if (piece) return { champ: 'refus', texte: piece.phrase, dossier: true }
    if (e.pieces.some((p) => p.type !== 'document' && p.erreur)) return { champ: 'refus', texte: 'Une fiche n’a pas pu être préparée. Réessayez-la, ou retirez-la.' }
    if (e.pieces.length > PIECES_MAX) return { champ: 'pieces', texte: `${PIECES_MAX} pièces au plus par mail.` }
    const lourd = this.tropLourd(e)
    if (lourd) return { champ: 'pieces', texte: lourd }
    if (telQuel) return null
    const passages = [...passagesACompleter(e.objet).map((passage) => ({ champ: 'objet' as const, passage })), ...passagesACompleter(e.corps).map((passage) => ({ champ: 'corps' as const, passage }))]
    if (passages.length === 0) return null
    const textes = [...new Set(passages.map((p) => p.passage.texte))]
    const reste = textes.length - PASSAGES_CITES
    return { ...passages[0], texte: enumerer(reste > 0 ? [...textes.slice(0, PASSAGES_CITES), `${reste} autre${reste > 1 ? 's' : ''}`] : textes) }
  }

  /** Ce qui partirait, pour le comparer à ce qui est déjà parti (memeContenu). */
  contenu(e: Etat): ContenuMail {
    return {
      destinataires: this.adresses(e), copies: e.copies, objet: e.objet, corps: e.corps,
      pieces: e.pieces.map((p) => (p.type === 'document' ? p.id : p.type === 'formulaire' ? FICHE_CRITERES.version : pieceDeFiche(p.ficheId, p.pdf?.version ?? this.fiche(p.ficheId)?.version ?? null))),
    }
  }

  /** Ce qu'on demande au serveur d'envoyer. Jamais une pièce ni une personne en moins : sans elles, le mail ne part pas. */
  demande(e: Etat): { destinataires: string[]; copies: string[]; objet: string; corps: string; pieces: string[] } {
    const [destinataires, fichiers] = [this.adresses(e), e.pieces.map(fichierDe).filter((f) => f !== null)]
    if (fichiers.length < e.pieces.length || destinataires.length < e.a.length) throw new Error('refus')
    return { destinataires, copies: e.copies, objet: e.objet.trim(), corps: e.corps.trim(), pieces: fichiers.map((f) => f.id) }
  }

  // ─── Le dossier a changé ────────────────────────────────────────────────────

  /**
   * Le mail, avec ce que le dossier dit maintenant de ses personnes et de ses pièces : un prénom ou une adresse corrigés suivent
   * dans le texte, une fiche modifiée se refait (`refaites` : leurs noms). Ce qui n'est plus là reste, comme on le connaissait.
   */
  actualiser(e: Etat, maintenant: number): { etat: Etat; refaites: string[] } {
    const refaites: string[] = []
    const pieces = e.pieces.map((p): Piece => {
      if (p.type === 'document') { const d = this.document(p.id); return d ? pieceDocument(d) : p }
      if (p.type === 'formulaire') {
        if (!p.pdf || !fichePerimee(p.pdf, FICHE_CRITERES.version, maintenant)) return p
        refaites.push(p.nom)
        return ficheARefaire(p)
      }
      const f = this.fiche(p.ficheId)
      if (!f) return p
      const suite = { ...p, bien: bienDe(f), nom: nomPiece(bienDe(f), p.rang) }
      if (!p.pdf || !fichePerimee(p.pdf, f.version, maintenant)) return suite
      if (!this.indisponible(p)) refaites.push(suite.nom)
      return ficheARefaire(suite)
    })
    // Une adresse tapée ici, enregistrée ailleurs entre-temps : la personne reçoit le mail, et son champ se ferme
    const { adresses } = e.enSaisie
    const servies = this.d.client.personnes.filter((p) => joignable(p) && adresses[p.id]?.trim() && !e.a.some((d) => d.id === p.id))
    const a = [...e.a.map((d) => { const p = this.personne(d.id); return p ? destinataire(p) : d }), ...servies.map(destinataire)]
    const attendues = Object.fromEntries(Object.entries(adresses).filter(([id]) => { const p = this.personne(id); return p && !joignable(p) }))
    return { refaites, etat: { ...this.changer(e, { a, pieces }), enSaisie: { ...e.enSaisie, adresses: attendues } } }
  }

  // ─── Brouillon ──────────────────────────────────────────────────────────────

  garder(e: Etat, suite: Pick<MailGarde, 'origine' | 'cle' | 'tente'>): MailGarde {
    return { ...suite, ...e, pieces: e.pieces.map((p) => (p.type === 'document' ? p : { ...p, essai: 0, pdf: null, erreur: null })) }
  }

  /** Un brouillon repris là où il en était ; `note` : ce qu'il faut savoir avant de le finir. */
  reprendre({ modele, objet, corps, a, copies, enSaisie, pieces }: MailGarde, enregistreLe: Date): { etat: Etat; note: string | null } {
    const connu = this.modeles.some((m) => cleModele(m) === modele)
    const { etat } = this.actualiser({ modele: connu ? modele : '', objet, corps, a, copies, enSaisie, pieces }, 0)   // aucun PDF gardé, donc aucun d'un autre jour
    // « Envoyer à Nora » depuis une fiche, puis un mail commencé ailleurs : cette fiche-là n'y est pas
    const demandee = this.d.fiches.find((f) => f.id === this.amorce.ficheId && !pieces.some((p) => clePiece(p) === f.id))
    const parties = etat.pieces.flatMap((p) => (p.type === 'fiche' && Date.parse(this.d.envois.get(p.ficheId) ?? '') > enregistreLe.getTime() ? [p.nom] : []))
    const notes = [demandee && `${nomPiece(bienDe(demandee), 1)} n’y est pas jointe.`, ...phraseFiches(parties, 'a été envoyée à ce client depuis.', 'ont été envoyées à ce client depuis.')].filter(Boolean)
    return { etat, note: notes.join(' ') || null }
  }
}

/** De quoi savoir si un mail diffère d'un autre pour la personne qui l'écrit : ce qu'elle perdrait en fermant. */
export const empreinte = (e: Etat): string =>
  JSON.stringify([e.modele, e.objet, e.corps, e.a.map((d) => d.id), e.copies, e.enSaisie.copie?.trim() || null, Object.entries(e.enSaisie.adresses).filter(([, t]) => t.trim()), e.pieces.map(clePiece)])

// ─── Ce que sait la fenêtre a changé ──────────────────────────────────────────

/** L'adresse d'une personne vient d'être enregistrée sur sa fiche, depuis la fenêtre : elle reçoit le mail. */
export function adresseAjoutee(amorce: AmorceMail, { donnees, etat }: EtatFenetre, id: string, email: string): EtatFenetre {
  const personnes = donnees.client.personnes.map((p) => (p.id === id ? { ...p, email } : p))
  const suite = { ...donnees, client: { ...donnees.client, personnes } }
  const neuve = personnes.filter((p) => p.id === id && !etat.a.some((d) => d.id === id)).map(destinataire)
  const adresses = Object.fromEntries(Object.entries(etat.enSaisie.adresses).filter(([k]) => k !== id))
  return { donnees: suite, etat: { ...new Redacteur(amorce, suite).changer(etat, { a: [...etat.a, ...neuve] }), enSaisie: { ...etat.enSaisie, adresses } }, retour: null }
}

/** Des fichiers viennent d'être rangés au dossier depuis la fenêtre : joints aussitôt. */
export function documentsAjoutes(amorce: AmorceMail, { donnees, etat }: EtatFenetre, ranges: DocumentRange[]): EtatFenetre {
  const neufs = ranges.filter((x) => !etat.pieces.some((p) => clePiece(p) === x.document.id))
  const connus = donnees.documents.filter((d) => !ranges.some((x) => x.document.id === d.id))
  const suite = { ...donnees, documents: [...ranges.filter((x) => x.lisible).map((x) => x.document), ...connus] }
  const pieces = [...etat.pieces, ...neufs.map((x) => ({ ...pieceDocument(x.document), illisible: !x.lisible }))]
  return { donnees: suite, etat: new Redacteur(amorce, suite).changer(etat, { pieces }), retour: null }
}

/** Un modèle vient d'être enregistré : le mail se range sous lui. Son texte ne change que s'il en venait, sans rien d'écrit dessus. */
export function modeleEnregistre(amorce: AmorceMail, { donnees, etat }: EtatFenetre, garde: ModeleMail): EtatFenetre {
  const suite = { ...donnees, miens: [...donnees.miens.filter((m) => m.id !== garde.id && !(garde.base && m.base === garde.base)), garde] }
  const modele = cleModele(garde)
  const suit = etat.modele === modele && !new Redacteur(amorce, donnees).retouche(etat)
  return { donnees: suite, etat: suit ? new Redacteur(amorce, suite).remplir(etat) : { ...etat, modele }, retour: null }
}

/** Un modèle retiré, ou revenu au texte de base : jamais le texte du mail, peut-être le dernier endroit où il est écrit. */
export function modeleRetire({ donnees, etat }: EtatFenetre, id: string): EtatFenetre {
  const miens = donnees.miens.filter((m) => m.id !== id)
  return { donnees: { ...donnees, miens }, etat: mesModeles(miens).some((m) => cleModele(m) === etat.modele) ? etat : { ...etat, modele: '' }, retour: null }
}

/**
 * Le dossier relu, avant l'envoi ou de retour sur la fenêtre. Une adresse corrigée ailleurs est la bonne, sans rien dire. Une fiche
 * refaite, une fiche partie entre-temps ou un texte qui a suivi se disent (`retour`) : la personne regarde avant d'envoyer.
 */
export function confronter(amorce: AmorceMail, f: EtatFenetre, lu: DossierMail, maintenant: number): EtatFenetre {
  const donnees = { ...f.donnees, ...lu }
  const { etat, refaites } = new Redacteur(amorce, donnees).actualiser(f.etat, maintenant)
  const parties = etat.pieces.flatMap((p) => (p.type === 'fiche' && lu.envois.get(p.ficheId) !== f.donnees.envois.get(p.ficheId) ? [p.nom] : []))
  const dire = [
    ...phraseFiches(refaites, 'n’était plus à jour : elle se refait. Regardez-la si besoin, puis envoyez.', 'n’étaient plus à jour : elles se refont. Regardez-les si besoin, puis envoyez.'),
    ...phraseFiches(parties, 'vient d’être envoyée à ce client. Retirez-la si besoin, puis envoyez.', 'viennent d’être envoyées à ce client. Retirez-les si besoin, puis envoyez.'),
  ]
  // Un prénom corrigé sur la fiche du client : rien d'écrit à la personne ne change sans qu'elle le voie
  if (dire.length === 0 && (etat.objet !== f.etat.objet || etat.corps !== f.etat.corps)) dire.push('Le texte a suivi un changement sur la fiche du client. Relisez-le, puis envoyez.')
  // Ce qu'on lui disait déjà (un envoi refusé) vaut toujours
  const neuf = dire.filter((t) => !f.retour?.texte.includes(t))
  return { donnees, etat, retour: neuf.length === 0 ? f.retour : { ton: f.retour?.ton === 'erreur' ? 'erreur' : 'attention', texte: [f.retour?.texte, ...neuf].filter(Boolean).join(' ') } }
}
