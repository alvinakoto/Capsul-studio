// Règles de reprise partagées par l'inventaire et, aux sprints suivants, par l'import (spécification v2,
// section 10). Importer, ne jamais recopier : une règle recopiée diverge dès qu'elle change ailleurs.
import { trouverDiagnostic } from '../../lib/data/villesDiagnostic'
import { EMAIL_VALIDE } from '../../lib/supabase/clients'

const sansAccents = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** « Prénom et nom » → personnes, découpées sur « et », « / », « & », « , » et « + » (« Steve/Damien/Nathaniel » = 3). */
export function personnesDuNom(nom: string): string[] {
  return nom.split(/\s+et\s+|[/&,+]/i).map((p) => p.trim()).filter(Boolean)
}

export interface AdressesDuChamp {
  /** Adresses valides, en minuscules, dans l'ordre du champ, sans doublon. */
  adresses: string[]
  /** Morceaux qui ne sont pas des adresses valides : anomalie bloquante pour tout le champ. */
  invalides: string[]
}

/**
 * Champ mail de Notion → adresses. Un champ peut en porter plusieurs (décision d'Alvin du 9 décembre 2026),
 * séparées par une espace, « / », « ; », « , » ou « et » ; un tiret isolé (« a@x.fr - b@y.fr ») est ignoré.
 * Un mot qui n'est pas une adresse (« mme a@x.fr ») rend le champ invalide plutôt que d'être écarté en silence :
 * ce peut être une adresse coupée par une espace.
 */
export function adressesDuChamp(champ: string | null | undefined): AdressesDuChamp {
  const adresses: string[] = []
  const invalides: string[] = []
  for (const morceau of (champ ?? '').trim().toLowerCase().split(/\s+et\s+|\s*[;,/]\s*|\s+/)) {
    if (!morceau || /^[-–—]+$/.test(morceau)) continue
    if (!EMAIL_VALIDE.test(morceau)) invalides.push(morceau)
    else if (!adresses.includes(morceau)) adresses.push(morceau)
  }
  return { adresses, invalides }
}

/**
 * Prénom de chaque personne pour la répartition : le premier mot d'au moins 3 lettres, sans accents, qui
 * n'appartient qu'à elle dans le nom. C'est en général le prénom, même écrit après un nom de famille commun
 * (« Dupont Jean / Dupont Marie »). Aucun mot propre : null.
 */
function prenoms(personnes: string[]): (string | null)[] {
  const mots = personnes.map((p) => sansAccents(p).split(/[^a-z]+/).filter((m) => m.length >= 3))
  return mots.map((liste, i) => liste.find((m) => mots.every((autres, j) => j === i || !autres.includes(m))) ?? null)
}

export interface Repartition {
  /** Adresse de chaque personne, au même rang que les personnes du nom ; null : personne sans mail (à vérifier). */
  parPersonne: (string | null)[]
  /** Adresses plus nombreuses que les personnes : dans les notes, à vérifier. */
  enTrop: string[]
  /** Adresses attribuées par le prénom lu dans l'adresse ; les autres le sont dans l'ordre. */
  parPrenom: number
}

/**
 * Répartit les adresses d'un champ entre les personnes du nom (décision d'Alvin du 9 décembre 2026). Chaque
 * adresse va à la personne dont le prénom se lit avant le @, si ce prénom est le seul reconnu dans l'adresse et
 * l'adresse la seule à le contenir ; les adresses restantes vont dans l'ordre aux personnes restantes. Une adresse
 * seule va à la première personne, la personne principale, comme avant la décision.
 */
export function repartirAdresses(personnes: string[], adresses: string[]): Repartition {
  const parPersonne: (string | null)[] = personnes.map(() => null)
  const parLePrenom = new Set<number>()
  if (adresses.length > 1) {
    const reperes = prenoms(personnes)
    const cibles = adresses.map((a) => {
      const avantArobase = sansAccents(a.slice(0, a.indexOf('@')))
      const reconnues = reperes.flatMap((p, i) => (p && avantArobase.includes(p) ? [i] : []))
      return reconnues.length === 1 ? reconnues[0] : -1
    })
    cibles.forEach((cible, i) => {
      if (cible >= 0 && cibles.indexOf(cible) === cibles.lastIndexOf(cible)) {
        parPersonne[cible] = adresses[i]
        parLePrenom.add(i)
      }
    })
  }
  const enTrop: string[] = []
  adresses.forEach((a, i) => {
    if (parLePrenom.has(i)) return
    const libre = parPersonne.indexOf(null)
    if (libre >= 0) parPersonne[libre] = a
    else enTrop.push(a)
  })
  return { parPersonne, enTrop, parPrenom: parLePrenom.size }
}

// ─── Rapprochement des noms (section 10, « Rapprochement des clients ») ────────────────────────────────────────

export interface CleDeNom {
  /** Clé comparable : personnes triées, mots triés dans chaque personne, personnes séparées par « | ». */
  cle: string
  /** Mots de chaque personne, triés. */
  personnes: string[][]
  /** Initiales seules (« T. »), mises à part : elles ne comptent pas dans la clé. */
  initiales: string[]
}

/**
 * Clé de nom : minuscules, accents et ponctuation retirés, découpage en personnes, initiales seules mises à part,
 * mots triés dans chaque personne, personnes triées. « Katelyne et Hugo » et « Hugo et Katelyne », « Cyprien Bigo »
 * et « Bigo Cyprien » ont la même clé. L'apostrophe soude (« D'Almeida » : « dalmeida »), le tiret sépare.
 */
export function cleDeNom(nom: string): CleDeNom {
  const personnes: string[][] = []
  const initiales: string[] = []
  for (const personne of personnesDuNom(nom)) {
    const mots: string[] = []
    for (const brut of sansAccents(personne).replace(/['’]/g, '').split(/[^a-z0-9.]+/)) {
      if (!brut) continue
      if (/^[a-z]\.?$/.test(brut)) { initiales.push(brut[0]); continue }
      const mot = brut.replace(/\./g, '')
      if (mot) mots.push(mot)
    }
    if (mots.length) personnes.push(mots.sort())
  }
  personnes.sort((a, b) => (a.join(' ') < b.join(' ') ? -1 : a.join(' ') > b.join(' ') ? 1 : 0))
  return { cle: personnes.map((p) => p.join(' ')).join(' | '), personnes, initiales }
}

/** Similarité de trigrammes, calculée comme pg_trgm (mots complétés de deux espaces devant, un derrière). */
export function similariteTrigrammes(a: string, b: string): number {
  const trigrammes = (t: string) => {
    const s = new Set<string>()
    for (const mot of sansAccents(t).split(/[^a-z0-9]+/).filter(Boolean)) {
      const w = `  ${mot} `
      for (let i = 0; i + 3 <= w.length; i++) s.add(w.slice(i, i + 3))
    }
    return s
  }
  const x = trigrammes(a)
  const y = trigrammes(b)
  if (!x.size || !y.size) return 0
  let communs = 0
  for (const t of x) if (y.has(t)) communs++
  return communs / (x.size + y.size - communs)
}

/** Nombre de lettres à changer, ajouter ou retirer pour passer d'un mot à l'autre (distance de Levenshtein). */
export function ecartDeLettres(a: string, b: string): number {
  let precedente = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i]
    for (let j = 1; j <= b.length; j++) {
      ligne[j] = Math.min(precedente[j] + 1, ligne[j - 1] + 1, precedente[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    precedente = ligne
  }
  return precedente[b.length]
}

export interface Proximite {
  /** cle : fusion automatique ; probable et a_valider : jamais automatique, décision humaine. */
  niveau: 'cle' | 'probable' | 'a_valider'
  motif: 'cle_identique' | 'cle_incluse' | 'groupe_partiel' | 'prenom_proche' | 'trigrammes'
  /** Similarité de trigrammes, pour le motif « trigrammes ». */
  score?: number
}

/** Seuil de similarité de trigrammes du niveau « à valider » (section 10). */
export const SEUIL_TRIGRAMMES = 0.6

/**
 * Niveau de rapprochement de deux noms (section 10), ou null s'ils n'ont rien de commun :
 * - cle : même clé (fusion automatique, comme un mail identique) ;
 * - probable : tous les mots de l'un se retrouvent dans l'autre (« Édouard / Estelle » dans « Edouard Bergoz /
 *   Estelle »), ou une personne en commun dans deux groupes différents ;
 * - a_valider : un seul mot diffère, d'au plus deux lettres (« Aurélien et Amélie » / « Aurélien et Emilie »), ou
 *   une similarité de trigrammes d'au moins 0,6. Ce peut être une autre personne.
 */
export function comparerNoms(a: CleDeNom, b: CleDeNom): Proximite | null {
  if (!a.cle || !b.cle) return null
  if (a.cle === b.cle) return { niveau: 'cle', motif: 'cle_identique' }
  const motsA = new Set(a.personnes.flat())
  const motsB = new Set(b.personnes.flat())
  if ([...motsA].every((m) => motsB.has(m)) || [...motsB].every((m) => motsA.has(m))) return { niveau: 'probable', motif: 'cle_incluse' }
  // Avant « une personne en commun » : « Aurélien et Amélie » / « Aurélien et Emilie » partagent Aurélien, mais la
  // spécification le classe « à valider » (un prénom à deux lettres près)
  const restesA = a.personnes.flat()
  const restesB = b.personnes.flat()
  for (const m of [...restesA]) {
    const i = restesB.indexOf(m)
    if (i >= 0) { restesB.splice(i, 1); restesA.splice(restesA.indexOf(m), 1) }
  }
  if (restesA.length === 1 && restesB.length === 1 && Math.min(restesA[0].length, restesB[0].length) >= 3
    && ecartDeLettres(restesA[0], restesB[0]) <= 2) return { niveau: 'a_valider', motif: 'prenom_proche' }
  const personnesB = new Set(b.personnes.map((p) => p.join(' ')))
  if (a.personnes.some((p) => personnesB.has(p.join(' ')))) return { niveau: 'probable', motif: 'groupe_partiel' }
  const score = similariteTrigrammes(a.cle, b.cle)
  if (score >= SEUIL_TRIGRAMMES) return { niveau: 'a_valider', motif: 'trigrammes', score: Math.round(score * 100) / 100 }
  return null
}

/** Société détectée dans un nom (SCI, SARL, SAS) : type_client « societe », à vérifier (section 10). */
export function societeDetectee(nom: string): boolean {
  return /\b(sci|sarl|sas)\b/.test(sansAccents(nom))
}

// ─── Import des clients (section 10, « Clients Recherche Capsul » et « Autres bases ») ─────────────────────────

/** Mot écrit en majuscules (« ULMANN », « DE ») : au moins deux lettres, aucune minuscule. */
const enMajuscules = (mot: string) => {
  const lettres = mot.replace(/[^\p{L}]/gu, '')
  return lettres.length >= 2 && lettres === lettres.toUpperCase() && lettres !== lettres.toLowerCase()
}

/**
 * Une personne découpée dans un nom → prénom et nom de famille, sans rien inventer. Les mots en majuscules sont
 * le nom de famille (« ULMANN Quentin ») ; sinon le premier mot est le prénom et le reste le nom (« Kevin De
 * Sousa »). Un mot seul est un prénom sans nom de famille (« Marie » dans « Tristan David et Marie »).
 */
export function prenomEtNom(personne: string): { prenom: string | null; nom: string | null } {
  const mots = personne.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (!mots.length) return { prenom: null, nom: null }
  if (mots.length === 1) return { prenom: mots[0], nom: null }
  const majuscules = mots.filter(enMajuscules)
  if (majuscules.length && majuscules.length < mots.length) {
    return { prenom: mots.filter((m) => !enMajuscules(m)).join(' '), nom: majuscules.join(' ') }
  }
  return { prenom: mots[0], nom: mots.slice(1).join(' ') }
}

export type StatutOperation = 'en_cours' | 'standby' | 'terminee' | 'abandonnee'

/**
 * Statut Studio d'une opération Notion, par la table Étape × État de la section 10 : État Terminé ou Étape
 * Terminé (avec un État en cours ou vide) donnent terminee, Archivé donne abandonnee, Standby donne standby.
 * L'option « En ccours » (sic) de Notion est un état en cours.
 */
export function statutOperation(etat: string | null | undefined, etape: string | null | undefined): StatutOperation {
  const e = sansAccents(etat ?? '').trim()
  if (e === 'termine') return 'terminee'
  if (e === 'archive') return 'abandonnee'
  const t = sansAccents(etape ?? '').trim()
  if (t === 'termine') return 'terminee'
  if (t === 'standby') return 'standby'
  return 'en_cours'
}

export type StatutClient = 'libre' | 'sous_proposition' | 'standby' | 'off' | 'termine'

/** État client de Notion → statut Studio. Sous offre et Sous projet : libre, l'affichage les déduit des opérations. */
const STATUTS_CLIENT: Record<string, { statut: StatutClient; parLesOperations: boolean }> = {
  'libre': { statut: 'libre', parLesOperations: false },
  'sous proposition': { statut: 'sous_proposition', parLesOperations: false },
  'standby': { statut: 'standby', parLesOperations: false },
  'off': { statut: 'off', parLesOperations: false },
  'termine': { statut: 'termine', parLesOperations: false },
  'sous offre': { statut: 'libre', parLesOperations: true },
  'sous projet': { statut: 'libre', parLesOperations: true },
}

/** null : option inconnue (nouvelle option dans Notion, à ajouter à la table avant l'import). */
export function statutClient(etat: string | null | undefined): { statut: StatutClient; parLesOperations: boolean } | null {
  if (!etat?.trim()) return { statut: 'libre', parLesOperations: false }
  return STATUTS_CLIENT[sansAccents(etat).replace(/\s+/g, ' ').trim()] ?? null
}

/** Exploitation de Notion → clients.exploitations_recherchees ; null : option inconnue. */
export function exploitation(option: string): 'lld' | 'lcd' | 'rp' | null {
  const o = sansAccents(option).trim()
  return o === 'lld' || o === 'lcd' || o === 'rp' ? o : null
}

/** « Peu importe » dans les villes d'un client : ville_indifferente. */
export function villeIndifferente(option: string): boolean {
  return sansAccents(option).replace(/\s+/g, ' ').trim() === 'peu importe'
}

export interface VilleCatalogue { id: string; slug: string; nom: string }

const enSlug = (t: string) => sansAccents(t).replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/**
 * Ville de Notion → ville du catalogue : même nom ou même slug (accents, casse et ponctuation ignorés), sinon les
 * variantes de nom de villesDiagnostic.ts (« Châlons » = Châlons-en-Champagne). null : hors catalogue.
 */
export function villeDuCatalogue(nom: string, catalogue: VilleCatalogue[]): VilleCatalogue | null {
  const slug = enSlug(nom)
  if (!slug) return null
  const exacte = catalogue.find((v) => v.slug === slug || enSlug(v.nom) === slug)
  if (exacte) return exacte
  const variante = trouverDiagnostic(nom)
  return variante ? catalogue.find((v) => v.slug === variante.slug) ?? null : null
}

export interface CompteStudio { id: string; email: string; actif: boolean; fonctions: string[]; nom?: string | null }

/**
 * Premier chargé actif d'une colonne de personnes Notion, dans l'ordre de la colonne (les personnes sans compte
 * ou sans fonction « charge » sont passées). `directionEnDernier` : la direction ne vient qu'à défaut d'un autre
 * chargé (référent d'une opération : « priorité Eloïse, Florian, Jules, puis Lucas », section 10).
 */
export function premierChargeActif(comptes: (CompteStudio | null)[], { directionEnDernier = false } = {}): CompteStudio | null {
  const charges = comptes.filter((c): c is CompteStudio => !!c && c.actif && c.fonctions.includes('charge'))
  if (!directionEnDernier) return charges[0] ?? null
  return charges.find((c) => !c.fonctions.includes('direction')) ?? charges[0] ?? null
}

// ─── Import des opérations (section 10, « Suivi Projets Client ») ───────────────────────────────────────────────

export type EtapeOperation = 'sous_offre' | 'offre_validee' | 'compromis' | 'acte_authentique' | 'travaux' | 'decoration' | 'terminee'

const ETAPES: Record<string, EtapeOperation> = {
  'sous offre': 'sous_offre', 'offre validee': 'offre_validee', 'compromis': 'compromis', 'acte authentique': 'acte_authentique',
  'travaux': 'travaux', 'decoration': 'decoration', 'termine': 'terminee',
}
const simplifier = (t: string | null | undefined) => sansAccents(t ?? '').replace(/\s+/g, ' ').trim()

export interface EtapeEtStatut {
  etape: EtapeOperation
  statut: StatutOperation
  motif_abandon: 'archive_notion' | null
  /** Cas « à vérifier » de la table, sinon null. */
  aVerifier: 'etat_termine_etape_autre' | 'archive_et_termine' | 'etape_terminee_etat_en_cours' | 'standby_etape_deduite' | null
}

/**
 * Étape et statut d'une opération Notion, par la table Étape × État de la section 10, appliquée dans l'ordre.
 * Standby prend l'étape de la dernière date remplie (acte, sinon compromis, sinon offre validée, sinon sous offre).
 * Archivé avec l'étape Terminé (contradictoire) prend aussi l'étape des dates : la base refuse une étape terminée
 * pour une opération abandonnée (operations_terminee_check). null : étape ou état inconnus de la table.
 */
export function etapeEtStatut(etat: string | null | undefined, etape: string | null | undefined,
  dates: { offre: string | null; compromis: string | null; acte: string | null }): EtapeEtStatut | null {
  const e = simplifier(etat)
  const t = simplifier(etape)
  const parLesDates: EtapeOperation = dates.acte ? 'acte_authentique' : dates.compromis ? 'compromis' : dates.offre ? 'offre_validee' : 'sous_offre'
  const correspondante = t === 'standby' ? parLesDates : ETAPES[t]
  if (!correspondante) return null
  if (e === 'termine') {
    return { etape: 'terminee', statut: 'terminee', motif_abandon: null, aVerifier: correspondante === 'terminee' ? null : 'etat_termine_etape_autre' }
  }
  if (e === 'archive') {
    return correspondante === 'terminee'
      ? { etape: parLesDates, statut: 'abandonnee', motif_abandon: 'archive_notion', aVerifier: 'archive_et_termine' }
      : { etape: correspondante, statut: 'abandonnee', motif_abandon: 'archive_notion', aVerifier: null }
  }
  if (e !== '' && e !== 'en cours' && e !== 'en ccours') return null
  if (correspondante === 'terminee') return { etape: 'terminee', statut: 'terminee', motif_abandon: null, aVerifier: 'etape_terminee_etat_en_cours' }
  if (t === 'standby') return { etape: parLesDates, statut: 'standby', motif_abandon: null, aVerifier: 'standby_etape_deduite' }
  return { etape: correspondante, statut: 'en_cours', motif_abandon: null, aVerifier: null }
}

/** Rang d'une étape dans le déroulé, pour comparer une étape à une date. */
export const ORDRE_ETAPES: EtapeOperation[] = ['sous_offre', 'offre_validee', 'compromis', 'acte_authentique', 'travaux', 'decoration', 'terminee']

const TYPES_BIEN: Record<string, string> = {
  'studio': 'studio', 't1': 'T1', 't2': 'T2', 't3': 'T3', 't4': 'T4', 't5': 'T5', 't6': 'T6+', 't6+': 'T6+',
  'maison': 'maison', 'immeuble': 'immeuble', 'local': 'local', 'lot de deux appartements': 'lot',
}

/** Type de Notion → operations.type_bien ; vide : null ; option inconnue : undefined. */
export function typeBien(option: string | null | undefined): string | null | undefined {
  if (!option?.trim()) return null
  return TYPES_BIEN[simplifier(option)]
}

/**
 * Étiquettes de Notion → nature et projet supplémentaire : Projet Marchand donne marchand, sinon locatif (« Projet
 * Immo » est le clé en main type Capsul, décision d'Alvin du 9 décembre 2026) ; Projet supp. donne projet_supp.
 */
export function natureDesEtiquettes(options: string[]): { nature: 'locatif' | 'marchand'; projet_supp: boolean; inconnues: string[] } {
  let nature: 'locatif' | 'marchand' = 'locatif'
  let projetSupp = false
  const inconnues: string[] = []
  for (const o of options) {
    const t = simplifier(o).replace(/\.$/, '')
    if (t === 'projet marchand') nature = 'marchand'
    else if (t === 'projet supp') projetSupp = true
    else if (t !== 'projet immo') inconnues.push(o)
  }
  return { nature, projet_supp: projetSupp, inconnues }
}

/**
 * Prix obtenu (prix de l'acte) : prix d'achat moins la remise négociée, « −4 000 » et « 4 000 » donnant la même remise
 * (réponse de Lucas, 3 décembre 2026). Sans remise renseignée, le prix obtenu reste inconnu : rien n'est inventé. Une
 * remise d'au moins la moitié du prix ressemble à un prix saisi par erreur : prix obtenu vide, à vérifier.
 */
export function prixObtenu(prixAffiche: number | null, remise: number | null): { prix: number | null; anomalie: 'remise_trop_grande' | 'remise_sans_prix' | null } {
  if (remise === null) return { prix: null, anomalie: null }
  if (prixAffiche === null) return { prix: null, anomalie: remise === 0 ? null : 'remise_sans_prix' }
  const r = Math.abs(remise)
  if (r === 0) return { prix: prixAffiche, anomalie: null }
  if (r >= prixAffiche / 2) return { prix: null, anomalie: 'remise_trop_grande' }
  return { prix: Math.round((prixAffiche - r) * 100) / 100, anomalie: null }
}

/**
 * Ville d'une opération : celle du catalogue (nom, slug ou variantes), sinon gardée en texte (Albi). « Autre » ou vide :
 * cherchée dans l'adresse, sinon à compléter.
 */
export function villeDeLOperation(option: string | null | undefined, adresse: string, catalogue: VilleCatalogue[]):
  { ville_id: string | null; ville_autre: string | null; aVerifier: 'ville_deduite_de_l_adresse' | 'ville_a_completer' | null } {
  const o = (option ?? '').trim()
  if (o && simplifier(o) !== 'autre') {
    const v = villeDuCatalogue(o, catalogue)
    return v ? { ville_id: v.id, ville_autre: null, aVerifier: null } : { ville_id: null, ville_autre: o.slice(0, 80), aVerifier: null }
  }
  // La ville s'écrit en fin d'adresse (« 12 avenue de Paris, Reims ») : la dernière mention l'emporte
  const dansLAdresse = `-${enSlug(adresse)}-`
  const position = (v: VilleCatalogue) => Math.max(dansLAdresse.lastIndexOf(`-${v.slug}-`), dansLAdresse.lastIndexOf(`-${enSlug(v.nom)}-`))
  const trouvee = catalogue.filter((v) => position(v) >= 0).sort((a, b) => position(b) - position(a))[0]
  const variante = trouvee ? null : trouverDiagnostic(adresse)
  const parVariante = variante ? catalogue.find((v) => v.slug === variante.slug) : undefined
  const ville = trouvee ?? parVariante
  return ville ? { ville_id: ville.id, ville_autre: null, aVerifier: 'ville_deduite_de_l_adresse' } : { ville_id: null, ville_autre: null, aVerifier: 'ville_a_completer' }
}
