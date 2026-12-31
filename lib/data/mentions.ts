// ============================================================
// Commentaires du fil : mentions, liens, point chantier (v2, sprint 3, spécification section 4)
// ============================================================
// En base, une mention est un jeton <@uuid> dans le texte du commentaire ; le trigger b_activites_avant en
// relève les comptes actifs (autres que l'auteur) dans activites.mentions, qui sert aux notifications.
// À l'écran, le jeton s'affiche « @Prénom » avec le nom actuel du compte. Dans la zone de saisie, on écrit
// « @Prénom » (la liste le propose dès « @ ») ; le jeton est posé à l'envoi. Aucun HTML n'est stocké : le texte
// est affiché tel quel, liens rendus cliquables. Importer, ne jamais recopier.

/** Longueur maximale d'un commentaire (contrainte de la table activites). */
export const MAX_COMMENTAIRE = 5000

/** Texte du bouton « Point chantier » : rubriques à compléter, sans obligation. */
export const MODELE_POINT_CHANTIER = 'Point chantier\nAvancement : \nObservations : \nAvis du client : '

export interface CompteMention {
  id: string
  /** full_name, « Prénom NOM ». */
  nom: string
  actif: boolean
}

const JETON = /<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>/g
const LETTRE = /[\p{L}\p{N}_]/u

const prenom = (nom: string): string => nom.trim().split(/\s+/)[0] ?? ''

/** Minuscules, sans accents : pour comparer des noms. */
export const sansAccents = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Nom affiché après « @ » : le prénom s'il est unique dans l'équipe (anciens comptes compris), sinon le nom complet. */
export function nomMention(compte: CompteMention, comptes: CompteMention[]): string {
  const p = prenom(compte.nom)
  const homonymes = comptes.filter((c) => sansAccents(prenom(c.nom)) === sansAccents(p)).length
  return homonymes <= 1 && p ? p : compte.nom.trim()
}

/** Texte d'un commentaire enregistré, pour la zone de saisie : chaque jeton devient « @Nom ». */
export function texteDeSaisie(contenu: string, comptes: CompteMention[]): string {
  return contenu.replace(JETON, (jeton, id: string) => {
    const c = comptes.find((x) => x.id === id.toLowerCase())
    return c ? `@${nomMention(c, comptes)}` : jeton
  })
}

/** Début d'un commentaire sur une ligne, mentions nommées (« @Enzo »), coupé entre deux mots, pour les notifications. */
export function extraitCommentaire(contenu: string | null | undefined, comptes: CompteMention[], max = 280): string | null {
  if (!contenu) return null
  const t = texteDeSaisie(contenu, comptes).replace(JETON, '@ancien compte').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t || null
  const debut = t.slice(0, max - 1)
  return `${(t[max - 1] === ' ' ? debut : debut.replace(/\s+\S*$/, '')).trimEnd()}…`
}

/**
 * Texte saisi → contenu à enregistrer : « @Nom » d'un compte actif devient son jeton. Les noms les plus longs
 * sont essayés d'abord (« @Florian MARTIN » avant « @Florian ») ; une adresse mail (« jean@capsul.fr ») n'est
 * pas une mention ; la casse et les accents ne comptent pas.
 */
export function contenuAvecJetons(saisi: string, comptes: CompteMention[]): string {
  const texte = saisi.normalize('NFC')
  const actifs = comptes
    .filter((c) => c.actif)
    .map((c) => ({ id: c.id, nom: sansAccents(nomMention(c, comptes)) }))
    .sort((a, b) => b.nom.length - a.nom.length)
  let resultat = ''
  let i = 0
  while (i < texte.length) {
    if (texte[i] === '@' && (i === 0 || !LETTRE.test(texte[i - 1]))) {
      const trouve = actifs.find((a) => {
        const suite = texte.slice(i + 1, i + 1 + a.nom.length)
        return suite.length === a.nom.length && sansAccents(suite) === a.nom && !LETTRE.test(texte[i + 1 + a.nom.length] ?? '')
      })
      if (trouve) {
        resultat += `<@${trouve.id}>`
        i += 1 + trouve.nom.length
        continue
      }
    }
    resultat += texte[i]
    i += 1
  }
  return resultat
}

/** Identifiants mentionnés par un contenu (jetons), sans doublon. */
export function idsMentionnes(contenu: string): string[] {
  return [...new Set([...contenu.matchAll(JETON)].map((m) => m[1].toLowerCase()))]
}

export type Morceau =
  | { type: 'texte'; texte: string }
  | { type: 'mention'; id: string; nom: string }
  | { type: 'lien'; url: string; texte: string }

const LIEN = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi

/** Texte sans mention : liens repérés. Sert aussi au texte des mails (lib/data/mails.ts). */
export function avecLiens(texte: string): Morceau[] {
  const morceaux: Morceau[] = []
  let dernier = 0
  for (const m of texte.matchAll(LIEN)) {
    let brut = m[0]
    // Ponctuation de fin de phrase, et parenthèse fermante qui n'appartient pas au lien
    while (/[.,;:!?'»]$/.test(brut) || (brut.endsWith(')') && !brut.includes('('))) brut = brut.slice(0, -1)
    const debut = m.index ?? 0
    if (debut > dernier) morceaux.push({ type: 'texte', texte: texte.slice(dernier, debut) })
    morceaux.push({ type: 'lien', url: /^www\./i.test(brut) ? `https://${brut}` : brut, texte: brut })
    dernier = debut + brut.length
  }
  if (dernier < texte.length) morceaux.push({ type: 'texte', texte: texte.slice(dernier) })
  return morceaux
}

/** Morceaux d'un commentaire à afficher : texte, mentions (nom actuel) et liens. */
export function morceauxCommentaire(contenu: string, comptes: CompteMention[]): Morceau[] {
  const morceaux: Morceau[] = []
  let dernier = 0
  for (const m of contenu.matchAll(JETON)) {
    const debut = m.index ?? 0
    if (debut > dernier) morceaux.push(...avecLiens(contenu.slice(dernier, debut)))
    const id = m[1].toLowerCase()
    const compte = comptes.find((c) => c.id === id)
    morceaux.push({ type: 'mention', id, nom: compte ? nomMention(compte, comptes) : 'ancien compte' })
    dernier = debut + m[0].length
  }
  if (dernier < contenu.length) morceaux.push(...avecLiens(contenu.slice(dernier)))
  return morceaux
}

/**
 * Mention en cours de frappe juste avant le curseur (« @Eli| ») : position du « @ » et texte cherché, sinon
 * null. Pas après une lettre (adresse mail), ni au-delà d'une ligne ou de 30 caractères.
 */
export function mentionEnCours(texte: string, curseur: number): { debut: number; recherche: string } | null {
  const avant = texte.slice(0, curseur)
  const debut = avant.lastIndexOf('@')
  if (debut < 0) return null
  if (debut > 0 && LETTRE.test(avant[debut - 1])) return null
  const recherche = avant.slice(debut + 1)
  if (recherche.length > 30 || /[\n@]|\s\s|^\s/.test(recherche)) return null
  return { debut, recherche }
}

/** Comptes proposés pour « @recherche » : actifs, sans soi, dont le nom ou le prénom commence par la recherche. */
export function comptesProposes(recherche: string, comptes: CompteMention[], moi: string | null, limite = 6): { id: string; nom: string; nomComplet: string }[] {
  const r = sansAccents(recherche.trim())
  return comptes
    .filter((c) => c.actif && c.id !== moi)
    .filter((c) => !r || sansAccents(c.nom).split(/\s+/).some((mot) => mot.startsWith(r)) || sansAccents(c.nom).startsWith(r))
    .map((c) => ({ id: c.id, nom: nomMention(c, comptes), nomComplet: c.nom.trim() }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
    .slice(0, limite)
}

/** Remplace la mention en cours (de `debut` au curseur) par « @Nom » suivi d'une espace ; rend le texte et le curseur. */
export function insererMention(texte: string, debut: number, curseur: number, nom: string): { texte: string; curseur: number } {
  const insertion = `@${nom} `
  return { texte: texte.slice(0, debut) + insertion + texte.slice(curseur), curseur: debut + insertion.length }
}

/** Identifiant de commentaire lu dans une adresse (?activite=123), sinon null. */
export function idActivite(valeur: string | null): number | null {
  if (!valeur || !/^\d{1,15}$/.test(valeur)) return null
  return Number(valeur)
}
