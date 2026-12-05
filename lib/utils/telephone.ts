// ============================================================
// Téléphones des personnes d'un client (v2)
// ============================================================
// La base n'accepte que le format international E.164 (contrainte de
// contacts.telephone : « + », indicatif, 8 à 15 chiffres en tout, sans espace).
// Les chargés saisissent un numéro français comme ils l'écrivent :
// « 06 12 34 56 78 » donne « +33612345678 ». Les numéros d'outre-mer, qui
// s'écrivent aussi à dix chiffres (0690…), reçoivent l'indicatif de leur
// territoire. Un numéro étranger se saisit avec son indicatif (+44…, 0044…).

/** Même règle que la contrainte de la base. */
export const TELEPHONE_E164 = /^\+[1-9][0-9]{7,14}$/

// Numéros à dix chiffres des outre-mer : préfixe national (sans le 0) → indicatif.
const OUTRE_MER: [RegExp, string][] = [
  [/^(590|690|691)/, '590'], // Guadeloupe, Saint-Martin, Saint-Barthélemy
  [/^(594|694)/, '594'],     // Guyane
  [/^(596|696|697)/, '596'], // Martinique
  [/^(262|263|692|693)/, '262'], // La Réunion
  [/^(269|639)/, '262'],     // Mayotte
]
const INDICATIFS_FRANCAIS = ['33', ...new Set(OUTRE_MER.map(([, indicatif]) => indicatif))]

/**
 * Numéro saisi → format E.164, ou null s'il n'est pas reconnu (ou vide).
 * Accepte espaces, points, tirets, barres obliques, parenthèses et le « (0) »
 * des cartes de visite ; refuse toute lettre.
 */
export function telephoneE164(saisie: string | null | undefined): string | null {
  if (!saisie) return null
  let t = saisie.trim().replace(/\(0\)/g, '')
  if (!t || /[^0-9+\s.\-/()  ]/.test(t)) return null
  t = t.replace(/[\s.\-/()  ]/g, '')
  if (t.startsWith('00')) t = '+' + t.slice(2)

  let numero: string
  if (t.startsWith('+')) {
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
 * Numéro enregistré (E.164) → affichage : « 06 12 34 56 78 » pour la France et
 * les outre-mer, tel quel pour un numéro étranger.
 */
export function afficherTelephone(e164: string | null | undefined): string {
  if (!e164) return ''
  const national = numeroNational(e164)
  return national ? national.replace(/(\d{2})(?=\d)/g, '$1 ') : e164
}

/** Formes chiffrées d'un numéro, pour la recherche : « 33612345678 » et « 0612345678 ». */
export function chiffresTelephone(e164: string): string[] {
  const national = numeroNational(e164)
  return national ? [e164.slice(1), national] : [e164.slice(1)]
}

/** Lien d'appel. */
export function lienTel(e164: string): string {
  return `tel:${e164}`
}

/** Conversation WhatsApp avec ce numéro (wa.me attend l'indicatif sans le « + »). */
export function lienWhatsApp(e164: string): string {
  return `https://wa.me/${e164.slice(1)}`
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
