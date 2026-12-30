// ============================================================
// Mails aux clients (v2, sprint 5, étape 3, docs/v2/sprint-5/README.md, section 10)
// ============================================================
// Règles pures, testées par test/mails.ts : modèles de base, champs que Studio remplit, passages à compléter, adresses,
// poids, texte en HTML, messages. La base impose les siennes (migration v2_mails). Importer, ne jamais recopier.

import { tailleFichier } from './documents'
import { avecLiens, sansAccents } from './mentions'

// ─── Limites ──────────────────────────────────────────────────────────────────

/** Destinataires et copies réunis, objet, texte, pièces : contraintes de la table emails. */
export const ADRESSES_MAX = 10
export const OBJET_MAX = 200
export const CORPS_MAX = 20000
export const PIECES_MAX = 20
/** En-tête des demandes de la fenêtre : le compte pour qui elle est ouverte (deux comptes peuvent se suivre dans un navigateur). */
export const ENTETE_COMPTE = 'x-capsul-compte'
/** Un modèle (contraintes de la table modeles_mails). */
export const NOM_MODELE_MAX = 60
export const CORPS_MODELE_MAX = 10000

/**
 * Pièces jointes et signature réunies, en octets. Une demande à Microsoft tient en 4 Mo, et un fichier y prend un tiers de
 * plus. Au-delà, il faudrait un droit de lecture sur les boîtes : écarté (plan du 30 décembre 2026).
 */
export const TAILLE_MAX_MAIL = 2_900_000
/** La même, comme les tailles s'affichent partout, arrondie en dessous : « 2,7 Mo ». */
export const TAILLE_MAX_AFFICHEE = tailleFichier(Math.floor((TAILLE_MAX_MAIL / 1024 / 1024) * 10) / 10 * 1024 * 1024)

/** null si les pièces tiennent dans un mail, sinon la phrase à montrer. */
export function mailTropLourd(octets: number, pieces: number): string | null {
  if (octets <= TAILLE_MAX_MAIL) return null
  return pieces > 1 ? `Ces pièces pèsent ${tailleFichier(octets)}, un mail en porte ${TAILLE_MAX_AFFICHEE} au plus. Retirez-en une, ou envoyez-la dans un second mail.`
    : `Cette pièce pèse ${tailleFichier(octets)}, un mail en porte ${TAILLE_MAX_AFFICHEE} au plus. Retirez-la, et ajoutez-la depuis Outlook, qui accepte plus lourd.`
}

// ─── Modèles ──────────────────────────────────────────────────────────────────

export const CODES_MODELE = ['proposition', 'documents', 'satisfaction'] as const
export type CodeModele = (typeof CODES_MODELE)[number]

export interface TexteModele { nom: string; objet: string; corps: string }

/** Un modèle tel que la personne le voit : un texte de base, sa version de ce texte, ou un modèle à elle. */
export interface ModeleMail extends TexteModele {
  /** Ligne de modeles_mails ; null : le texte de base, jamais modifié. */
  id: string | null
  base: CodeModele | null
}

/**
 * Textes de base (plan validé par Alvin le 30 décembre 2026) : un point de départ, chacun garde sa version. Ce qui est entre
 * crochets se remplit à l'écriture du mail ; écrits pour un bien comme pour plusieurs, une personne comme deux.
 */
export const MODELES_BASE: Record<CodeModele, TexteModele> = {
  proposition: {
    nom: 'Proposition',
    objet: '[Nombre de biens] pour votre projet à [ville]',
    corps: `Bonjour [prénoms],

Voici [nombre de biens] pour votre recherche :
[liste des biens]

En pièce jointe, vous trouverez tout le détail : le bien, le budget complet et la simulation de location. Les montants sont des estimations, que nous préciserons ensemble si vous souhaitez aller plus loin.

Quand pourrions-nous en parler ?

Bonne lecture,`,
  },
  documents: {
    nom: 'Documents à fournir',
    objet: 'Les documents pour votre dossier',
    corps: `Bonjour [prénoms],

Pour avancer sur votre projet, j’ai besoin de ces documents :
- la fiche de critères en pièce jointe, à remplir et à me renvoyer
- vos trois derniers bulletins de salaire
- vos deux derniers avis d’imposition
- vos trois derniers relevés de compte
- le tableau d’amortissement de vos crédits en cours

Vous pouvez me les envoyer en réponse à ce mail, en plusieurs fois si c’est plus simple.

Merci d’avance,`,
  },
  satisfaction: {
    nom: 'Satisfaction',
    objet: 'Votre avis sur votre projet, [adresse]',
    corps: `Bonjour [prénoms],

Votre projet au [adresse] est terminé. Toute l’équipe vous remercie de votre confiance.

Qu’avez-vous pensé de notre accompagnement ? Ce qui vous a plu, ce que nous pouvons améliorer : quelques mots en réponse à ce mail nous aident à progresser.

Et si vous avez une question sur votre bien, écrivez-moi.

À bientôt,`,
  },
}

/** Sans modèle : le bonjour ; et depuis une opération, son adresse en objet. */
export const sansModele = (operation: boolean): TexteModele => ({ nom: 'Aucun', objet: operation ? '[adresse]' : '', corps: 'Bonjour [prénoms],\n\n' })

/** Les modèles de base, dans l'ordre, dans la version de la personne si elle en a une, puis les siens, par nom. */
export function mesModeles(lignes: ModeleMail[]): ModeleMail[] {
  return [
    ...CODES_MODELE.map((base) => lignes.find((l) => l.base === base) ?? { id: null, base, ...MODELES_BASE[base] }),
    ...lignes.filter((l) => l.base === null).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })),
  ]
}

/** Clé d'un modèle dans la fenêtre et dans un brouillon : elle ne change pas quand un texte de base devient le sien. */
export const cleModele = (m: Pick<ModeleMail, 'id' | 'base'>): string => m.base ?? m.id ?? ''

/** Tâches de la liste (identifiants fixes, migration v2_taches) qui se font en écrivant un mail. `suffit` : le mail parti, la tâche est faite. */
const MAILS_ATTENDUS: Record<string, { modele: CodeModele; suffit: boolean }> = {
  '7ac4e000-0000-4000-8000-000000000001': { modele: 'documents', suffit: false },      // récupérer la fiche et les documents
  '7ac4e000-0000-4000-8000-000000000002': { modele: 'proposition', suffit: true },     // envoyer une première sélection
  '7ac4e000-0000-4000-8000-000000000043': { modele: 'satisfaction', suffit: false },   // envoyer puis analyser
}
export const mailAttendu = (modeleId: string | null) => (modeleId ? MAILS_ATTENDUS[modeleId] ?? null : null)
/** « Envoyer une première sélection » : faite dès qu'une fiche d'analyse part au client, d'où que le mail soit écrit. */
export const TACHE_PREMIERE_SELECTION = '7ac4e000-0000-4000-8000-000000000002'
/** Modèles attendus, pour test/mails.ts. */
export const TACHES_AVEC_MAIL = Object.keys(MAILS_ATTENDUS)

/** Ce qui change le PDF d'une fiche : sa dernière modification, et ses photos (une autre table, sans date de modification). */
export const versionFiche = (modifieeLe: string, photos: string[]): string => `${modifieeLe} ${[...photos].sort().join()}`.trim()
/** Une fiche jointe, dans ContenuMail : la même fiche corrigée depuis en est une autre, le même PDF refait est le même. */
export const pieceDeFiche = (ficheId: string, version: string | null): string => `${ficheId} ${version ?? ''}`

/** Nom d'une fiche jointe, chez le client et au dossier ; `rang` : la seconde à la même adresse porte « (2) ». */
export const nomFiche = (adresse: string, rang = 1): string => `Fiche ${adresse.trim()}${rang > 1 ? ` (${Math.min(Math.trunc(rang), PIECES_MAX)})` : ''}.pdf`

// ─── Champs remplis par Studio ────────────────────────────────────────────────

export interface Bien { adresse: string; ville: string | null }

/** Ce que Studio sait au moment d'écrire. */
export interface ContexteMail {
  /** Prénoms des destinataires, dans l'ordre. */
  prenoms: string[]
  /** Biens des fiches jointes. */
  biens: Bien[]
  /** Ville de l'opération, ou villes recherchées par le client. */
  villes: string[]
  /** Adresse de l'opération. */
  adresse: string | null
}

export type NomChamp = 'prenoms' | 'nombre' | 'biens' | 'ville' | 'adresse'

/** Champs proposés dans un modèle : comment ils s'écrivent, et ce qu'ils deviennent. */
export const CHAMPS: Record<NomChamp, { jeton: string; exemple: string }> = {
  prenoms: { jeton: '[prénoms]', exemple: 'Nora et Hugo' },
  nombre: { jeton: '[nombre de biens]', exemple: 'deux biens' },
  biens: { jeton: '[liste des biens]', exemple: '- 14 rue de Courcelles, à Reims' },
  ville: { jeton: '[ville]', exemple: 'Reims' },
  adresse: { jeton: '[adresse]', exemple: '14 rue de Courcelles' },
}
export const NOMS_CHAMP = Object.keys(CHAMPS) as NomChamp[]

/** Écritures reconnues, sans accents ni majuscules : on tape « [prénom] » autant que « [prénoms] ». */
const ALIAS: Record<string, NomChamp> = {
  prenoms: 'prenoms', prenom: 'prenoms', 'nombre de biens': 'nombre', 'liste des biens': 'biens', 'liste de biens': 'biens', biens: 'biens',
  ville: 'ville', villes: 'ville', adresse: 'adresse', 'adresse du projet': 'adresse', 'adresse de l operation': 'adresse',
}
const champDe = (contenu: string): NomChamp | null => ALIAS[sansAccents(contenu).replace(/[^a-z]+/g, ' ').trim()] ?? null

/** « Nora », « Nora et Hugo », « Nora, Hugo et Léa ». */
export const enumerer = (noms: string[]): string =>
  noms.length < 2 ? noms[0] ?? '' : `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`

const NOMBRES = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix']
const majuscule = (t: string) => t.charAt(0).toLocaleUpperCase('fr') + t.slice(1)
const uniques = (t: string[]) => [...new Set(t.map((x) => x.trim()).filter(Boolean))]

/** « 14 rue de Courcelles, à Reims » ; la ville n'est pas répétée si l'adresse la donne déjà. */
export function nomBien({ adresse, ville }: Bien): string {
  const [a, v] = [adresse.trim(), ville?.trim() ?? '']
  return !v || sansAccents(a).includes(sansAccents(v)) ? a : a_ville(`${a}, à ${v}`)
}
/** « à Le Mans » → « au Mans », « à Les Mesneux » → « aux Mesneux ». */
const a_ville = (t: string) => t.replace(/(^|\s)à Le (?=\p{Lu})/gu, '$1au ').replace(/(^|\s)à Les (?=\p{Lu})/gu, '$1aux ')
const ligneBien = (b: Bien) => `- ${nomBien(b)}`

/** Valeur de chaque champ ; null : Studio ne sait pas. */
function valeurs(c: ContexteMail): Record<NomChamp, string | null> {
  const villes = uniques(c.biens.map((b) => b.ville ?? ''))
  const recherche = uniques(c.villes)
  const n = c.biens.length
  return {
    prenoms: enumerer(uniques(c.prenoms)) || null,
    nombre: n === 0 ? null : n === 1 ? 'un bien' : `${NOMBRES[n] ?? n} biens`,
    biens: n === 0 ? null : c.biens.map(ligneBien).join('\n'),
    // Au-delà de deux villes recherchées, aucune n'est celle du projet
    ville: villes.length ? enumerer(villes) : recherche.length > 0 && recherche.length <= 2 ? enumerer(recherche) : null,
    adresse: c.adresse?.trim() || null,
  }
}

/** Un morceau de modèle rempli : du texte, ou ce qu'un champ est devenu, avec ce qui l'annonce (« à Reims »). */
interface Morceau { champ: NomChamp | null; texte: string }

/**
 * Un prénom ou une ville inconnus disparaissent avec ce qui les annonce (« Bonjour, », « pour votre projet ») ; les autres
 * restent entre crochets, à compléter avant l'envoi, comme tout crochet inconnu.
 */
function morceaux(modele: string, contexte: ContexteMail): Morceau[] {
  const v = valeurs(contexte)
  const suite: Morceau[] = []
  let fin = 0
  for (const m of modele.matchAll(/( ?(?:à|sur|dans|de) )?( ?)\[([^[\]\n]{2,80})\]/g)) {
    const [tout, annonce, espace, contenu] = m as unknown as [string, string | undefined, string, string]
    const champ = champDe(contenu)
    if (!champ) continue
    const valeur = v[champ]
    const texte = valeur !== null ? a_ville(`${annonce ?? ''}${espace}${/^\p{Lu}/u.test(contenu) ? majuscule(valeur) : valeur}`)
      : champ === 'prenoms' ? annonce ?? ''
        : champ === 'ville' && annonce ? '' : tout
    suite.push({ champ: null, texte: modele.slice(fin, m.index) }, { champ, texte })
    fin = m.index + tout.length
  }
  return [...suite, { champ: null, texte: modele.slice(fin) }]
}
const accoler = (m: Morceau[]) => m.map((x) => x.texte).join('')

/** Le texte d'un modèle, champs remplis. */
export const remplirChamps = (texte: string, contexte: ContexteMail): string => accoler(morceaux(texte, contexte))

/**
 * Le texte du mail suit ce qui change dans la fenêtre (une fiche jointe, un destinataire retiré). Jamais retouché, il se
 * recompose. Retouché, seuls changent les passages que Studio y a posés, reconnus aux mots qui les entourent dans le modèle :
 * une phrase écrite par la personne lui appartient, même si elle cite une ville ou « un bien ».
 */
export function suivreChamps(texte: string, modele: string, avant: ContexteMail, apres: ContexteMail): string {
  const [a, b] = [morceaux(modele, avant), morceaux(modele, apres)]
  if (texte === accoler(a)) return accoler(b)
  let suite = a.some((m) => m.champ === 'biens') ? suivreBiens(texte, avant.biens, apres.biens) : texte
  const passages = a.flatMap((m, i) => {
    if (m.champ === null || m.champ === 'biens' || m.texte === b[i].texte) return []
    return situer(suite, m, b[i].texte, accoler(a.slice(0, i)), accoler(a.slice(i + 1))) ?? []
  })
  for (const p of passages.sort((x, y) => y.debut - x.debut)) suite = suite.slice(0, p.debut) + p.par + suite.slice(p.fin)
  return suite
}

const echapperRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const LETTRE = '[\\p{L}\\p{N}]'

/** Le seul endroit où l'expression se trouve ; null : nulle part, ou plusieurs fois. */
function seul(texte: string, expression: string, options = ''): number | null {
  const trouves = [...texte.matchAll(new RegExp(expression, `gmu${options}`))]
  return trouves.length === 1 ? trouves[0].index : null
}

/** Rien à accorder autour de ces mots : « un bien à voir » devient « deux biens à voir », pas « un bien rare », ni « c'est un bien », ni « ces deux biens ». */
const ACCORDE_AVANT = '(?<!(?<!\\p{L})(?:ces|les|mes|ses|nos|vos|leurs|des|aux|autres|premiers|derniers|est)\\s|[\'’])'
const SANS_ACCORD = '(?=$|\\s*[,.:;!?)]|\\s+(?:à|au|aux|pour|de|du|des|dans|en|sur)(?!\\p{L}))'

/** Où Studio a posé ce passage dans un texte retouché depuis, et ce qu'il y devient ; null : introuvable, ou plus à lui. */
function situer(texte: string, { champ, texte: pose }: Morceau, vers: string, avant: string, apres: string): { debut: number; fin: number; par: string } | null {
  const ligneAvant = avant.slice(avant.lastIndexOf('\n') + 1)
  const ligneApres = apres.split('\n', 1)[0]
  // Les mots voisins, jusqu'à `n` de chaque côté ; le bord de la ligne compte quand il n'y en a plus
  const gauche = (n: number) => { const t = new RegExp(`(?:\\S+\\s*){0,${n}}$`).exec(ligneAvant)![0]; return `(?<=${t === ligneAvant ? '^' : ''}${echapperRegex(t)})` }
  const droite = (n: number) => { const t = new RegExp(`^(?:\\s*\\S+){0,${n}}`).exec(ligneApres)![0]; return `(?=${echapperRegex(t)}${t === ligneApres ? '$' : ''})` }
  const corps = echapperRegex(pose)
  // Entre les mêmes mots, sinon à côté de deux d'entre eux
  const place = seul(texte, `${gauche(1)}${corps}${droite(1)}`)
    ?? (/\S/.test(ligneAvant) ? seul(texte, `${gauche(2)}${corps}${/[\p{L}\p{N}]$/u.test(pose) ? `(?!${LETTRE})` : ''}`) : null)
    ?? (/\S/.test(ligneApres) ? seul(texte, `${/^[\p{L}\p{N}]/u.test(pose) ? `(?<!${LETTRE})` : ''}${corps}${droite(2)}`) : null)
  if (place !== null) return { debut: place, fin: place + pose.length, par: vers }

  // Phrase refaite autour. Un crochet encore vide se reconnaît partout ; les prénoms, dans la ligne du bonjour ; le nombre de
  // biens, tant que rien autour n'aurait à s'accorder
  const [nu, suite] = [pose.trim(), vers.trim()]
  if (!nu) return null
  const la = (debut: number | null, decalage = 0) => {
    if (debut === null) return null
    const lettre = texte.charAt(debut + decalage)   // la casse trouvée : « Deux biens » en tête d'une phrase refaite, « deux biens » au milieu
    const par = !/\p{L}/u.test(lettre) ? suite : /\p{Lu}/u.test(lettre) ? majuscule(suite) : champ === 'nombre' ? suite.charAt(0).toLocaleLowerCase('fr') + suite.slice(1) : suite
    return { debut: debut + decalage, fin: debut + decalage + nu.length, par }
  }
  const entier = `(?<!${LETTRE})${echapperRegex(nu)}(?!${LETTRE})`
  if (/^\[.*\]$/.test(nu)) return la(seul(texte, echapperRegex(nu)))
  if (champ === 'prenoms') {
    const debut = Math.max(texte.search(/\S/), 0)
    return la(seul(texte.slice(debut).split('\n', 1)[0], entier), debut)
  }
  if (champ !== 'nombre') return null
  if (/biens$/.test(nu) && /biens$/.test(suite)) return la(seul(texte, entier, 'i'))
  return la(seul(texte, /biens$/.test(nu) ? `${ACCORDE_AVANT}${entier}${SANS_ACCORD}` : `^${entier}${SANS_ACCORD}`, 'i'))
}

/** Une ligne de la liste des biens, même complétée à la main (« …, à Reims : T3 rénové »). */
const estLigneBien = (l: string, liste: string[]) => liste.some((x) => l === x || (l.startsWith(x) && !/[\p{L}\p{N}]/u.test(l.charAt(x.length))))

/** La liste des biens, ligne à ligne : ce que la personne a écrit au bout d'une ligne (« …, à Reims : T3 ») y reste. */
function suivreBiens(texte: string, avant: Bien[], apres: Bien[]): string {
  const [a, b] = [avant.map(ligneBien), apres.map(ligneBien)]
  const [retires, ajoutes] = [a.filter((l) => !b.includes(l)), b.filter((l) => !a.includes(l))]
  if (retires.length === 0 && ajoutes.length === 0) return texte
  const lignes = texte.split('\n')
  const jeton = lignes.findIndex((l) => champDe(l.trim().replace(/^\[|\]$/g, '')) === 'biens' && /^\[.*\]$/.test(l.trim()))
  if (a.length === 0) {
    if (jeton >= 0) lignes.splice(jeton, 1, ...b)
    return lignes.join('\n')
  }
  const derniere = lignes.findLastIndex((l) => estLigneBien(l, a))
  if (derniere < 0) return texte   // liste réécrite à la main : elle lui appartient
  const suite: string[] = []
  lignes.forEach((l, i) => {
    if (!estLigneBien(l, retires)) suite.push(l)
    if (i === derniere) suite.push(...ajoutes)
  })
  if (b.length === 0) suite.splice(lignes.findIndex((l) => estLigneBien(l, a)), 0, CHAMPS.biens.jeton)
  return suite.join('\n')
}

/** « Garder ce texte comme modèle » : ce que Studio avait rempli redevient des champs, une ligne de bien complétée à la main aussi. */
export function versModele(texte: string, contexte: ContexteMail): string {
  const v = valeurs(contexte)
  const lignes = contexte.biens.map(ligneBien)
  let vu = false
  let suite = texte.split('\n').flatMap((l) => {
    if (!estLigneBien(l, lignes)) return [l]
    const premiere = !vu
    vu = true
    return premiere ? [CHAMPS.biens.jeton] : []
  }).join('\n')
  const remettre = (valeur: string | null, jeton: string, avant = '', apres = '') => {
    if (valeur) suite = suite.replace(new RegExp(`${avant}(?<!${LETTRE})${echapperRegex(valeur)}(?!${LETTRE})${apres}`, 'gmu'), jeton)
  }
  remettre(v.adresse, CHAMPS.adresse.jeton)
  // « C'est un bien rare » reste ainsi : chez le client suivant, « c'est deux biens rare »
  remettre(v.nombre, CHAMPS.nombre.jeton, ACCORDE_AVANT, SANS_ACCORD)
  remettre(v.nombre && majuscule(v.nombre), '[Nombre de biens]', ACCORDE_AVANT, SANS_ACCORD)
  remettre(v.prenoms, CHAMPS.prenoms.jeton)
  remettre(v.ville, CHAMPS.ville.jeton, '(?<=à )')
  return suite
}

/** Ce qui reste d'un client (`mots` : noms de ses personnes, adresses de ses biens) dans un texte gardé comme modèle : le client suivant le lirait. */
export const restesDuClient = (texte: string, mots: string[]): string[] =>
  uniques(mots).filter((m) => m.length > 2 && new RegExp(`(?<!${LETTRE})${echapperRegex(m)}(?!${LETTRE})`, 'u').test(texte))

/** Destinataires d'un mail, comme on les nomme : leur prénom, sinon leur nom, sinon l'adresse. */
export const destinatairesLisibles = (adresses: string[], personnes: { prenom: string | null; nom: string | null; email: string | null }[]): string =>
  enumerer(adresses.map((a) => { const p = personnes.find((x) => x.email === a); return p?.prenom?.trim() || p?.nom?.trim() || a }))

/** `texte` : comme on le cite à l'écran, sur une ligne et court. */
export interface Passage { texte: string; debut: number; fin: number }

/** Entre crochets, de « [X] » à trois lignes ; un crochet jamais refermé va jusqu'au bout de sa ligne. */
const CROCHETS = /\[[^[\]]*\]|\[[^[\]\n]*/g
const CITATION_MAX = 60
const citer = (t: string) => { const l = t.replace(/\s+/g, ' ').trim(); return l.length > CITATION_MAX ? `${l.slice(0, CITATION_MAX - 1).trimEnd()}…` : l }

/** Passages entre crochets encore à compléter : un client ne doit pas les recevoir. */
export const passagesACompleter = (texte: string): Passage[] => [...texte.matchAll(CROCHETS)].map((m) => ({ texte: citer(m[0]), debut: m.index, fin: m.index + m[0].length }))

/**
 * Où se retrouve le curseur quand Studio change le texte (un prénom corrigé ailleurs) : entre les mêmes mots, sinon à côté de ceux
 * d'un seul côté, sinon à la même distance de la fin.
 */
export function suivrePlace(avant: string, apres: string, place: number): number {
  const entre = (gauche: string, droite: string): number | null => {
    const debut = apres.indexOf(gauche + droite)
    return gauche + droite && debut >= 0 && apres.indexOf(gauche + droite, debut + 1) < 0 ? debut + gauche.length : null
  }
  const [gauche, droite] = [(n: number) => avant.slice(Math.max(0, place - n), place), (n: number) => avant.slice(place, place + n)]
  return entre(gauche(40), droite(40)) ?? entre(gauche(15), droite(15)) ?? entre(gauche(5), droite(5)) ?? entre('', droite(15)) ?? entre(gauche(15), '')
    ?? Math.max(0, apres.length - (avant.length - place))
}

// ─── Adresses ─────────────────────────────────────────────────────────────────

/** Même forme que private.emails_avant. Un point à la fin la fait refuser par Microsoft. */
const ADRESSE = /^[^@\s,;<>"()]+@[^@\s,;<>"()]+\.[^@\s,;<>"().]+$/
export const adresseValide = (a: string): boolean => a.length <= 254 && ADRESSE.test(a)

/**
 * Une adresse telle qu'on la colle (« Nora Lefèvre <nora@exemple.fr>; », « mailto:… », caractères invisibles d'Outlook), sans ce qui
 * l'entoure. Deux adresses collées d'un coup restent telles quelles, donc refusées : rien ne dit laquelle est la bonne.
 */
export function adresseNue(t: string): string {
  const colle = t.replace(/\p{Cf}/gu, '').trim()
  const [, nom = '', entre = colle] = /^([^]*)<([^<>]*)>[\s,;.]*$/.exec(colle) ?? []
  const nue = entre.trim().replace(/^mailto:([^?]*).*$/i, '$1').replace(/^[\s,;'"]+|[\s,;.'"]+$/g, '').toLowerCase()
  return (nom.match(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g) ?? []).some((a) => a.toLowerCase() !== nue) ? colle : nue
}

/** « Me Petit <petit@etude.fr> Mme Roux <roux@etude.fr> », copié d'Outlook avec ou sans séparateur : les adresses, sans les noms. */
const sansNoms = (t: string): string => (t.includes('<') ? t.replace(/>/g, '>;').replace(/(^|[\s,;])(?:"[^"]*"|[^<>@,;"])*<([^<>]+)>/g, '$1;$2') : t)

/** Adresses tapées ou collées : « Nom <a@b.fr>; c@d.fr ». Ce qui n'en est pas une est rendu tel quel, pour le dire. */
export function lireAdresses(saisie: string): { valides: string[]; refusees: string[] } {
  const morceaux = sansNoms(saisie).split(/[,;\n]+|\s+(?=[^\s<]+@)/).map((m) => m.trim()).filter(Boolean)
  const lues = morceaux.map(adresseNue)
  return { valides: uniques(lues.filter(adresseValide)), refusees: uniques(morceaux.filter((_, i) => !adresseValide(lues[i]))) }
}

/** Pourquoi cette saisie n'est pas l'adresse d'une personne ; null : elle l'est. */
export const erreurAdresse = (saisie: string): string | null =>
  adresseValide(adresseNue(saisie)) ? null : lireAdresses(saisie).valides.length > 1 ? 'Une seule adresse par personne.' : 'Adresse invalide (exemple : prenom.nom@exemple.fr).'

// ─── Texte en HTML ────────────────────────────────────────────────────────────

const echapper = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const ligneHtml = (ligne: string) => avecLiens(ligne).map((m) => (
  m.type === 'lien' ? `<a href="${echapper(m.url)}">${echapper(m.texte)}</a>` : m.type === 'texte' ? echapper(m.texte) : ''
)).join('')

const PUCE = /^\s*[-•–*]\s+/

/**
 * Police et taille d'un mail tapé dans Outlook : le client reçoit une lettre, pas une lettre d'information. Calibri en tête, que
 * tous les Outlook connaissent : l'ancien Outlook pour Windows remplace une première police absente (Aptos) par du Times.
 */
const STYLE_MAIL = 'font-family:Calibri,Arial,sans-serif;font-size:12pt;line-height:1.4;color:#1a1a1a'

/** Paragraphes, retours à la ligne, listes à tirets et liens. Retrait des listes en marge : l'ancien Outlook ignore `padding`. */
export function texteVersHtml(texte: string): string {
  return texte.replace(/\r\n?/g, '\n').trim().split(/\n{2,}/).map((bloc) => {
    const morceaux: { puces: boolean; lignes: string[] }[] = []
    for (const ligne of bloc.split('\n')) {
      const puces = PUCE.test(ligne)
      const dernier = morceaux[morceaux.length - 1]
      if (dernier?.puces === puces) dernier.lignes.push(ligne)
      else morceaux.push({ puces, lignes: [ligne] })
    }
    return morceaux.map((m, i) => (m.puces
      ? `<ul style="margin:0 0 12pt 25px;padding:0">${m.lignes.map((l) => `<li style="margin:0 0 2pt">${ligneHtml(l.replace(PUCE, ''))}</li>`).join('')}</ul>`
      : `<p style="margin:0 0 ${morceaux[i + 1]?.puces ? '4pt' : '12pt'}">${m.lignes.map(ligneHtml).join('<br>')}</p>`)).join('')
  }).join('\n')
}

/** Le mail complet, tel que le client le reçoit. `signature` : HTML de lib/data/signature.ts. */
export const corpsHtml = (texte: string, signature: string): string =>
  `<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"></head>\n<body style="${STYLE_MAIL}">\n${texteVersHtml(texte)}\n${signature}\n</body></html>`

// ─── Résultat d'un envoi ──────────────────────────────────────────────────────

export type StatutMail = 'en_cours' | 'envoye' | 'echec' | 'incertain'

/** Ce que contient un mail, pour le comparer à un autre. */
export interface ContenuMail {
  destinataires: string[]
  copies: string[]
  objet: string
  corps: string
  /** Identifiants des documents ; pour un PDF préparé à chaque ouverture de la fenêtre : pieceDeFiche, ou la version de la fiche de critères. */
  pieces: string[]
}

/**
 * La fiche de critères vierge, que le client remplit (lib/pdf/formulaires) : jointe avec le modèle « Documents à fournir ».
 * `version` : gardée avec chaque envoi (documents.fiche_version, sans fiche d'analyse) ; la changer quand le PDF change.
 */
export const FICHE_CRITERES = { cle: 'fiche-de-criteres', nom: 'Fiche de critères', version: 'fiche-de-criteres 1' }

/** Où en est un mail : réponse de la route /api/mails, ou lecture de la base. */
export interface EtatEnvoi {
  /** null : jamais inscrit, rien n'est parti. */
  id: string | null
  statut: StatutMail
  /** Raison d'un échec (messageErreurMail). */
  code: string | null
  simule: boolean
  /** Le mail inscrit sous cette clé, quand il l'était déjà : ce n'est peut-être plus celui qui est à l'écran. */
  inscrit?: ContenuMail
  /** Quand il l'a été. */
  inscritLe?: string
}

/** `documents` : les fiches préparées pour ce mail, et ce que chacune était alors. */
export const COLONNES_ENVOI = 'id, statut, erreur, simule, created_at, destinataires, copies, objet, corps, pieces_jointes, documents(id, fiche_id, fiche_version)'
export interface LigneEnvoi {
  id: string; statut: StatutMail; erreur: string | null; simule: boolean; created_at: string
  destinataires: string[]; copies: string[]; objet: string; corps: string; pieces_jointes: string[]
  documents: { id: string; fiche_id: string | null; fiche_version: string | null }[]
}
export const ligneVersEtat = (l: LigneEnvoi): EtatEnvoi => ({
  id: l.id, statut: l.statut, code: l.statut === 'echec' ? l.erreur : null, simule: l.simule, inscritLe: l.created_at,
  inscrit: {
    destinataires: l.destinataires, copies: l.copies, objet: l.objet, corps: l.corps,
    pieces: l.pieces_jointes.map((id) => { const f = l.documents.find((d) => d.id === id); return f?.fiche_id ? pieceDeFiche(f.fiche_id, f.fiche_version) : f?.fiche_version === FICHE_CRITERES.version ? f.fiche_version : id }),
  },
})

/** Un objet comme la base le garde (private.emails_avant) : sur une ligne. */
const objetPropre = (t: string) => t.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim()
const memes = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/**
 * Le mail déjà inscrit est-il celui qu'on voulait envoyer ? Une réponse perdue laisse retoucher le texte : dire « envoyé » du
 * second parce que le premier est parti ferait croire au client averti d'une correction qu'il n'a jamais reçue.
 */
export const memeContenu = (inscrit: ContenuMail, voulu: ContenuMail): boolean =>
  memes(inscrit.destinataires, voulu.destinataires) && memes(inscrit.copies, voulu.copies) && memes(inscrit.pieces, voulu.pieces)
  && objetPropre(inscrit.objet) === objetPropre(voulu.objet) && inscrit.corps.trim() === voulu.corps.trim()

/** Raisons d'un refus ou d'un échec : codes de la base, de la route /api/mails et de Microsoft (lib/microsoft/graph.ts). */
const RAISONS: Record<string, string> = {
  destinataire_inconnu: 'Une adresse n’est plus celle d’une personne de ce client. Vérifiez les destinataires.',
  adresse_invalide: 'Une adresse est mal écrite. Vérifiez les destinataires et les copies.',
  piece_jointe_invalide: 'Une pièce jointe n’était plus disponible. Réessayez ; si cela continue, retirez-la, puis joignez-la de nouveau.',
  trop_d_envois: 'Vous avez envoyé 30 mails en une heure, la limite de Studio. Réessayez un peu plus tard.',
  mail_trop_lourd: `Les pièces jointes sont trop lourdes : ${TAILLE_MAX_AFFICHEE} au plus par mail.`,
  boite_non_autorisee: 'Votre boîte Outlook n’est pas encore reliée à Studio. Demandez à Alvin de l’ajouter, ou ouvrez le mail dans Outlook.',
  boite_introuvable: 'Votre boîte Outlook est introuvable chez Microsoft : l’adresse de votre compte Studio doit être celle de la boîte. Prévenez Alvin.',
  boite_pleine: 'Votre boîte Outlook est pleine, ou a atteint sa limite d’envoi du jour. Le mail n’est pas parti : faites de la place, ou réessayez demain.',
  adresse_refusee: 'Microsoft a refusé une adresse. Vérifiez-les',
  microsoft_occupe: 'Microsoft est trop sollicité pour l’instant. Le mail n’est pas parti : réessayez dans une minute.',
  liaison_en_panne: 'La liaison avec Outlook ne répond pas. Le mail n’est pas parti : ouvrez-le dans Outlook, et prévenez Alvin.',
  mails_eteints: 'L’envoi depuis Studio est arrêté pour l’instant. Ouvrez le mail dans Outlook.',
  mode_change: 'L’envoi depuis Studio a été réglé autrement depuis l’ouverture de cette page. Le mail n’est pas parti : rechargez la page, puis envoyez-le. Votre texte est gardé.',
  acces_refuse: 'Seuls le chargé du client, les intervenants de ses opérations et les admins lui écrivent depuis Studio.',
  // Déconnecté, le navigateur ne garde plus aucun brouillon : le texte n'est que dans la fenêtre
  session_perdue: 'Vous n’êtes plus connecté. Laissez cette fenêtre ouverte, reconnectez-vous dans un autre onglet, puis réessayez.',
  autre_compte: 'Un autre compte s’est connecté dans ce navigateur : le mail serait parti de sa boîte. Laissez cette fenêtre ouverte, reconnectez-vous avec le vôtre dans un autre onglet, puis réessayez.',
  client_introuvable: 'Ce client n’existe plus, ou a été réuni avec un autre. Votre texte est encore là : copiez-le, puis rechargez la page.',
  reseau: 'Pas de connexion. Votre texte est gardé : réessayez une fois le réseau revenu.',
  sans_reponse: 'Studio ne répond pas : le mail n’est pas parti. Vérifiez la connexion, puis réessayez : votre texte est gardé.',
  fiche_impossible: 'La fiche n’a pas pu être préparée. Réessayez.',
}
export const RAISON_INCERTAIN =
  'Microsoft n’a pas répondu à temps : impossible de savoir si le mail est parti. Attendez deux minutes, puis regardez dans vos éléments envoyés, dans Outlook.'
/** Ni le serveur ni la base n'ont répondu : le même envoi peut repartir, sa clé l'empêche de partir deux fois. */
export const RAISON_SANS_NOUVELLE =
  'Pas de réponse, et la connexion manque pour savoir si le mail est parti. Réessayez une fois le réseau revenu : il ne partira pas deux fois.'
/** La connexion est revenue, et la base le dit : ce mail ne lui est jamais arrivé. */
export const RAISON_JAMAIS_PARTI = 'Le mail n’est pas parti : la connexion a manqué. Vous pouvez l’envoyer.'
/** Une version d'avant est partie (memeContenu) ; celle de l'écran, non. */
export const RAISON_DEJA_PARTI =
  'Un premier envoi était déjà parti, sans vos dernières modifications : il se relit dans le fil. « Envoyer » fera partir celui-ci en plus.'

/** `adresses` : celles du mail, que la fenêtre ne montre que par des noms ; dites quand l'une d'elles est refusée. */
export const messageErreurMail = (code: string | null | undefined, adresses: string[] = []): string =>
  code === 'adresse_refusee' ? `${RAISONS.adresse_refusee}${adresses.length > 0 ? ` : ${adresses.join(', ')}` : ''}.`
    : (code && RAISONS[code]) || 'Le mail n’est pas parti. Votre texte est gardé : réessayez, ou ouvrez-le dans Outlook.'
/** Codes reconnus, pour test/mails.ts. */
export const CODES_ERREUR_MAIL = Object.keys(RAISONS)

/** La même raison, dite aux admins à propos du mail d'un autre (page Notifications). */
const RAISONS_ADMIN: Record<string, string> = {
  boite_non_autorisee: 'sa boîte Outlook n’est pas reliée à Studio',
  boite_introuvable: 'sa boîte Outlook est introuvable chez Microsoft',
  boite_pleine: 'sa boîte Outlook est pleine, ou a atteint sa limite d’envoi',
  adresse_refusee: 'Microsoft a refusé une adresse',
  microsoft_occupe: 'Microsoft était trop sollicité',
  liaison_en_panne: 'la liaison avec Microsoft est en panne',
  mail_trop_lourd: 'pièces jointes trop lourdes',
  non_parti: 'introuvable dans ses éléments envoyés',
}
export const raisonPourAdmin = (statut: StatutMail, code: string | null): string =>
  statut === 'echec' ? (code && RAISONS_ADMIN[code]) || 'refusé par Microsoft' : 'sans réponse de Microsoft, son auteur doit vérifier'

/** « Mail envoyé à Nora et Hugo. » ; simulé, la phrase le dit d'abord. `objet` : dit quand un autre mail est à l'écran. */
export function phraseEnvoye(noms: string[], simule: boolean, objet?: string): string {
  const a = noms.length > 0 && noms.length <= 3 ? ` à ${enumerer(noms)}` : noms.length > 3 ? ` à ${noms.length} personnes` : ''
  const lequel = objet?.trim() ? ` : « ${objet.trim()} »` : ''
  return simule ? `Mail simulé${a}${lequel}${lequel ? '. Rien' : ' : rien'} n’est parti.` : `Mail envoyé${a}${lequel}.`
}
