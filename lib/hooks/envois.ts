import { FORMATS_LISIBLES, TAILLE_MAX_DOCUMENT, devinerCategorie, formatDocument, nomPropose, tailleFichier, type CategorieDocument } from '@/lib/data/documents'

// Fichiers en cours d'envoi dans la fenêtre « Ajouter des documents » (v2, sprint 5). L'envoi part dès le choix du fichier,
// trois à la fois, et reste invisible des autres : le temps de choisir le type, il est souvent déjà arrivé. Une coupure est
// réessayée d'elle-même une fois ; ensuite, un bouton. Sans React ni réseau (accès donnés au constructeur) : test/documents.ts.
// Importer, ne jamais recopier.

/** attente : pas encore parti ; refuse : ne partira pas (format, taille) ; erreur : peut repartir. */
export type EtatEnvoi = 'attente' | 'envoi' | 'pret' | 'erreur' | 'refuse'

export interface Envoi {
  /** Identifiant du futur document. */
  id: string
  /** Nom du fichier choisi, puis de celui qui part (« IMG_1234.HEIC » devient « IMG_1234.jpg »). */
  fichier: string
  /** Type et poids du fichier qui part, une fois arrivé. */
  mime: string | null
  taille: number
  image: boolean
  /** null : à choisir. */
  categorie: CategorieDocument | null
  etat: EtatEnvoi
  /** De 0 à 1. */
  part: number
  erreur: string | null
}

export interface AccesEnvois {
  identifiant: () => string
  /** Photo reconnue d'après son type ou son nom (HEIC compris). */
  estPhoto: (f: File) => boolean
  /** Photo d'iPhone convertie, réduite et remise droite ; les autres fichiers partent tels quels. */
  convertir: (f: File) => Promise<File>
  envoyer: (d: { id: string; fichier: File; extension: string; mime: string }, options: { onAvancement: (part: number) => void; signal: AbortSignal }) => Promise<void>
  /** Coupure du réseau : le même envoi peut repartir. */
  estCoupure: (err: unknown) => boolean
  messageErreur: (err: unknown) => string
  attendre: (ms: number) => Promise<void>
}

const ENSEMBLE = 3
/** Avant le second essai d'un envoi coupé. */
const PAUSE = 2000

export class FileEnvois {
  private liste: readonly Envoi[] = []
  private fichiers = new Map<string, File>()
  private arrets = new Map<string, AbortController>()
  private abonnes = new Set<() => void>()

  constructor(private acces: AccesEnvois) {}

  lire = () => this.liste
  abonner = (f: () => void) => {
    this.abonnes.add(f)
    return () => { this.abonnes.delete(f) }
  }

  private poser(liste: readonly Envoi[]) {
    this.liste = liste
    this.abonnes.forEach((f) => f())
  }
  private changer(id: string, m: Partial<Envoi>) {
    this.poser(this.liste.map((e) => (e.id === id ? { ...e, ...m } : e)))
  }

  /** `categorie` : type connu d'avance (« + Ajouter un devis ») ; sinon deviné d'après le nom. */
  ajouter(fichiers: File[], categorie: CategorieDocument | null = null) {
    const nouveaux = fichiers.map((f): Envoi => {
      const id = this.acces.identifiant()
      const image = this.acces.estPhoto(f)
      const refus = this.refus(f, image)
      if (!refus) this.fichiers.set(id, f)
      return { id, fichier: f.name, mime: null, taille: f.size, image, categorie: categorie ?? devinerCategorie(f.name), etat: refus ? 'refuse' : 'attente', part: 0, erreur: refus }
    })
    this.poser([...this.liste, ...nouveaux])
    this.avancer()
  }

  private refus(f: File, image: boolean): string | null {
    if (f.size === 0) return 'Ce fichier est vide.'
    if (image) return null   // sa taille se juge une fois réduite
    if (!formatDocument(f)) return `Format non accepté. ${FORMATS_LISIBLES} : enregistrez-le en PDF, puis ajoutez-le.`
    return f.size > TAILLE_MAX_DOCUMENT ? `Ce fichier fait ${tailleFichier(f.size)}, pour ${tailleFichier(TAILLE_MAX_DOCUMENT)} au plus.` : null
  }

  choisirCategorie(ids: string[], categorie: CategorieDocument) {
    this.poser(this.liste.map((e) => (ids.includes(e.id) ? { ...e, categorie } : e)))
  }

  /** Retire un fichier de la fenêtre ; son envoi s'arrête. */
  retirer(id: string) {
    this.arrets.get(id)?.abort()
    this.fichiers.delete(id)
    this.poser(this.liste.filter((e) => e.id !== id))
    this.avancer()
  }

  reessayer(id: string) {
    if (!this.fichiers.has(id)) return
    this.changer(id, { etat: 'attente', part: 0, erreur: null })
    this.avancer()
  }
  /** Le réseau est revenu : tout ce qui a échoué repart. */
  reessayerTout() {
    for (const e of this.liste) if (e.etat === 'erreur') this.reessayer(e.id)
  }
  /** Le document n'a pas pu être rangé : l'écran le dit sur sa ligne. `perdu` : son fichier n'est plus au stockage, il doit repartir. */
  signaler(id: string, erreur: string | null, perdu = false) { this.changer(id, perdu ? { etat: 'erreur', part: 0, erreur } : { erreur }) }

  /** Fenêtre fermée : les envois en cours s'arrêtent. */
  arreter() {
    this.arrets.forEach((a) => a.abort())
    this.fichiers.clear()
    this.poser([])
  }

  private avancer() {
    const enCours = this.liste.filter((e) => e.etat === 'envoi').length
    for (const e of this.liste.filter((x) => x.etat === 'attente').slice(0, Math.max(0, ENSEMBLE - enCours))) void this.envoyer(e)
  }

  private async envoyer({ id, image }: Envoi) {
    const arret = new AbortController()
    this.arrets.set(id, arret)
    this.changer(id, { etat: 'envoi', part: 0, erreur: null })
    const finir = (m: Partial<Envoi>) => {
      if (this.arrets.get(id) !== arret) return
      this.arrets.delete(id)
      if (!arret.signal.aborted) this.changer(id, m)
      this.avancer()
    }
    try {
      const origine = this.fichiers.get(id)
      if (!origine) return finir({})
      const fichier = image ? await this.convertirPhoto(origine) : origine
      const format = formatDocument(fichier)
      if (!format) return finir({ etat: 'refuse', erreur: 'Cette photo ne s’ouvre pas : enregistrez-la en JPEG, puis ajoutez-la.' })
      if (fichier.size > TAILLE_MAX_DOCUMENT) return finir({ etat: 'refuse', erreur: `Cette photo dépasse ${tailleFichier(TAILLE_MAX_DOCUMENT)}.` })
      if (fichier.name !== origine.name && !arret.signal.aborted) this.changer(id, { fichier: fichier.name })
      for (let essai = 1; ; essai++) {
        if (arret.signal.aborted) return finir({})
        try {
          await this.acces.envoyer({ id, fichier, ...format }, { signal: arret.signal, onAvancement: (part) => { if (!arret.signal.aborted) this.changer(id, { part }) } })
          return finir({ etat: 'pret', part: 1, mime: format.mime, taille: fichier.size })
        } catch (err) {
          if (essai > 1 || !this.acces.estCoupure(err)) throw err
          await this.acces.attendre(PAUSE)
        }
      }
    } catch (err) {
      finir({ etat: 'erreur', part: 0, erreur: this.acces.messageErreur(err) })
    }
  }

  // Une conversion à la fois : plusieurs photos d'iPhone d'un coup satureraient la mémoire d'un téléphone
  private conversion: Promise<unknown> = Promise.resolve()
  private convertirPhoto(f: File): Promise<File> {
    const suite = this.conversion.then(() => this.acces.convertir(f))
    this.conversion = suite.catch(() => undefined)
    return suite.catch(() => f)   // illisible ici : le format, contrôlé ensuite, tranche
  }
}

/** Nom affiché de chaque fichier : le sien, ou celui de son type quand il ne dit rien, sans deux fois le même. */
export function nomsEnvois(envois: readonly Envoi[], deja: string[]): Map<string, string> {
  const pris = [...deja]
  return new Map(envois.map((e) => {
    const nom = nomPropose(e.fichier, e.categorie, pris)
    pris.push(nom)
    return [e.id, nom]
  }))
}
