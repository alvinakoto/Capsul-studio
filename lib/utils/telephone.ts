// ============================================================
// Téléphones des personnes d'un client (v2)
// ============================================================
// La base n'accepte que le format international E.164 (contrainte de
// contacts.telephone : « + », indicatif, 8 à 15 chiffres en tout, sans espace).
// Chaque numéro se saisit avec le pays choisi à côté (France par défaut) :
// - France : « 06 12 34 56 78 » donne « +33612345678 ». Les numéros d'outre-mer,
//   qui s'écrivent aussi à dix chiffres (0690…), reçoivent l'indicatif de leur
//   territoire.
// - Autre pays : le numéro s'écrit comme dans ce pays, et les règles du pays
//   s'appliquent (libphonenumber-js) : le 0 initial tombe (« 079 123 45 67 » en
//   Suisse donne « +41791234567 »), sauf là où il fait partie du numéro (Italie).
// - Avec l'indicatif (« +41… » ou « 0041… »), le numéro vaut quel que soit le
//   pays choisi, et le pays suit le numéro.

// Version « core » avec ses métadonnées passées à chaque appel : la version par
// défaut charge les siennes elle-même, et tsx (tests) les lui livre mal.
import { getCountries, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/core'
import metadonnees from 'libphonenumber-js/metadata.min.json'
import exemples from 'libphonenumber-js/mobile/examples'

/** Même règle que la contrainte de la base. */
export const TELEPHONE_E164 = /^\+[1-9][0-9]{7,14}$/

/** Pays proposé pour un nouveau numéro. */
export const PAYS_PAR_DEFAUT = 'FR'

// Numéros à dix chiffres des outre-mer : préfixe national (sans le 0) → indicatif.
const OUTRE_MER: [RegExp, string][] = [
  [/^(590|690|691)/, '590'], // Guadeloupe, Saint-Martin, Saint-Barthélemy
  [/^(594|694)/, '594'],     // Guyane
  [/^(596|696|697)/, '596'], // Martinique
  [/^(262|263|692|693)/, '262'], // La Réunion
  [/^(269|639)/, '262'],     // Mayotte
]
const INDICATIFS_FRANCAIS = ['33', ...new Set(OUTRE_MER.map(([, indicatif]) => indicatif))]

const CODES_PAYS = new Set<string>(getCountries(metadonnees))

function estPays(code: string | null | undefined): code is CountryCode {
  return !!code && CODES_PAYS.has(code)
}

/**
 * Numéro saisi → format E.164, ou null s'il n'est pas reconnu (ou vide).
 * `pays` : code ISO du pays choisi à côté du numéro (France par défaut), qui
 * compte seulement pour un numéro écrit sans son indicatif.
 * Accepte espaces, points, tirets, barres obliques, parenthèses et le « (0) »
 * des cartes de visite ; refuse toute lettre.
 */
export function telephoneE164(saisie: string | null | undefined, pays: string = PAYS_PAR_DEFAUT): string | null {
  if (!saisie) return null
  let t = saisie.trim().replace(/\(0\)/g, '')
  if (!t || /[^0-9+\s.\-/()  ]/.test(t)) return null
  t = t.replace(/[\s.\-/()  ]/g, '')
  if (t.startsWith('00')) t = '+' + t.slice(2)

  const international = t.startsWith('+')
  if (international ? !INDICATIFS_FRANCAIS.some((i) => t.startsWith(`+${i}`)) : pays !== PAYS_PAR_DEFAUT) {
    return numeroEtranger(t, international ? undefined : pays)
  }

  let numero: string
  if (international) {
    numero = t
  } else if (/^0[1-9][0-9]{8}$/.test(t)) {
    // Numéro français à dix chiffres
    const national = t.slice(1)
    const outreMer = OUTRE_MER.find(([prefixe]) => prefixe.test(national))
    numero = `+${outreMer ? outreMer[1] : '33'}${national}`
  } else if (/^33[1-9][0-9]{8}$/.test(t)) {
    // Indicatif français tapé sans le « + »
    numero = '+' + t
  } else {
    return null
  }

  for (const indicatif of INDICATIFS_FRANCAIS) {
    if (!numero.startsWith(`+${indicatif}`)) continue
    // « +33 06 12 34 56 78 » : le 0 du format national gardé après l'indicatif
    const reste = numero.slice(indicatif.length + 1).replace(/^0(?=[0-9]{9}$)/, '')
    // Numéro français ou d'outre-mer : 9 chiffres après l'indicatif, jamais plus ni moins
    if (!/^[1-9][0-9]{8}$/.test(reste)) return null
    numero = `+${indicatif}${reste}`
  }
  return TELEPHONE_E164.test(numero) ? numero : null
}

/**
 * Numéro hors de France, selon les règles de son pays : `pays` pour un numéro
 * écrit sans indicatif, aucun pour un numéro qui commence par « + ». Retenu si
 * sa longueur est possible dans ce pays (un chiffre de trop ou de moins est refusé).
 */
function numeroEtranger(t: string, pays?: string): string | null {
  if (pays !== undefined && !estPays(pays)) return null
  try {
    const numero = pays ? parsePhoneNumberFromString(t, pays as CountryCode, metadonnees) : parsePhoneNumberFromString(t, metadonnees)
    if (!numero || !numero.isPossible()) return null
    return TELEPHONE_E164.test(numero.number) ? numero.number : null
  } catch {
    return null
  }
}

/** Numéro enregistré (E.164) hors de France, analysé ; null s'il n'est pas lisible. */
function analyser(e164: string) {
  try {
    return parsePhoneNumberFromString(e164, metadonnees) ?? null
  } catch {
    return null
  }
}

/** Pays d'un indicatif quand le numéro ne dit pas lequel : le pays principal s'il est partagé (+1 : États-Unis, +44 : Royaume-Uni). */
function paysPrincipal(indicatif: string): string | null {
  return metadonnees.country_calling_codes[indicatif]?.[0] ?? null
}

/**
 * Numéro enregistré (E.164) → affichage : « 06 12 34 56 78 » pour la France et
 * les outre-mer, format international du pays sinon (« +41 79 123 45 67 »).
 */
export function afficherTelephone(e164: string | null | undefined): string {
  if (!e164) return ''
  const national = numeroNational(e164)
  if (national) return grouperFrancais(national)
  return analyser(e164)?.formatInternational() ?? e164
}

/**
 * Numéro enregistré (E.164) → saisie : pays et numéro tel qu'on l'écrit dans
 * ce pays. `paysActuel` est gardé s'il a le même indicatif (Canada et
 * États-Unis, outre-mer choisi à la main…). Un numéro de France ou d'outre-mer
 * reste en France, écrit à dix chiffres.
 */
export function telephonePourSaisie(e164: string | null | undefined, paysActuel: string = PAYS_PAR_DEFAUT): { pays: string; telephone: string } {
  if (!e164) return { pays: estPays(paysActuel) ? paysActuel : PAYS_PAR_DEFAUT, telephone: '' }
  const national = numeroNational(e164)
  if (national && paysActuel === PAYS_PAR_DEFAUT) return { pays: PAYS_PAR_DEFAUT, telephone: grouperFrancais(national) }
  const numero = analyser(e164)
  if (!numero) return { pays: PAYS_PAR_DEFAUT, telephone: e164 }
  const indicatif = numero.countryCallingCode
  const pays = estPays(paysActuel) && getCountryCallingCode(paysActuel, metadonnees) === indicatif
    ? paysActuel
    : numero.country ?? paysPrincipal(indicatif) ?? PAYS_PAR_DEFAUT
  if (pays === PAYS_PAR_DEFAUT && national) return { pays, telephone: grouperFrancais(national) }
  return { pays, telephone: numero.formatNational() }
}

/** Formes chiffrées d'un numéro, pour la recherche : « 33612345678 » et « 0612345678 ». */
export function chiffresTelephone(e164: string): string[] {
  const national = numeroNational(e164)
  if (national) return [e164.slice(1), national]
  const numero = analyser(e164)
  if (!numero) return [e164.slice(1)]
  return [...new Set([e164.slice(1), numero.formatNational().replace(/\D/g, ''), numero.nationalNumber])]
}

/** Lien d'appel. */
export function lienTel(e164: string): string {
  return `tel:${e164}`
}

/** Conversation WhatsApp avec ce numéro (wa.me attend l'indicatif sans le « + »). */
export function lienWhatsApp(e164: string): string {
  return `https://wa.me/${e164.slice(1)}`
}

// ─── Pays proposés à côté du numéro ───────────────────────────────────────────

export interface PaysTelephone {
  /** Code ISO 3166 (« CH »). */
  code: string
  /** Nom en français (« Suisse »). */
  nom: string
  /** Indicatif sans le « + » (« 41 »). */
  indicatif: string
}

let listeEnCache: PaysTelephone[] | null = null

/** Tous les pays, la France en tête puis les autres par nom. */
export function listePays(): PaysTelephone[] {
  if (listeEnCache) return listeEnCache
  const noms = nomsDesPays()
  const pays = getCountries(metadonnees).map((code) => ({ code, nom: noms(code), indicatif: getCountryCallingCode(code, metadonnees) }))
  const france = pays.filter((p) => p.code === PAYS_PAR_DEFAUT)
  const autres = pays.filter((p) => p.code !== PAYS_PAR_DEFAUT).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }))
  listeEnCache = [...france, ...autres]
  return listeEnCache
}

/** Pays d'un code (repli sur la France pour un code inconnu). */
export function paysTelephone(code: string): PaysTelephone {
  const liste = listePays()
  return liste.find((p) => p.code === code) ?? liste[0]
}

/** Exemple de numéro mobile écrit comme dans le pays (« 079 123 45 67 »). */
export function exempleTelephone(code: string): string {
  if (code === PAYS_PAR_DEFAUT) return '06 12 34 56 78'
  if (!estPays(code)) return ''
  return getExampleNumber(code, exemples, metadonnees)?.formatNational() ?? ''
}

/** Drapeau du pays (lettres régionales Unicode : « CH » → 🇨🇭). */
export function drapeau(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return ''
  return String.fromCodePoint(...[...code].map((lettre) => 0x1f1e6 + lettre.charCodeAt(0) - 65))
}

function nomsDesPays(): (code: string) => string {
  try {
    const noms = new Intl.DisplayNames(['fr'], { type: 'region' })
    return (code) => noms.of(code) ?? code
  } catch {
    return (code) => code
  }
}

// ─── France et outre-mer ──────────────────────────────────────────────────────

function grouperFrancais(national: string): string {
  return national.replace(/(\d{2})(?=\d)/g, '$1 ')
}

/** Numéro français ou d'outre-mer à dix chiffres (« 0612345678 »), sinon null. */
function numeroNational(e164: string): string | null {
  for (const indicatif of INDICATIFS_FRANCAIS) {
    const reste = e164.startsWith(`+${indicatif}`) ? e164.slice(indicatif.length + 1) : null
    if (reste === null || !/^[1-9][0-9]{8}$/.test(reste)) continue
    // Outre-mer : le numéro national commence par le préfixe du territoire (+590 590…, +262 692…)
    if (indicatif !== '33' && !OUTRE_MER.some(([prefixe, ind]) => ind === indicatif && prefixe.test(reste))) continue
    return '0' + reste
  }
  return null
}
