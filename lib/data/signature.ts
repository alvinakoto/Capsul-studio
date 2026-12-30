// Signature des mails aux clients (v2, sprint 5, étape 3) : l'image de chacun (table signatures_mails), placée au bas du
// mail ; sans image, ses coordonnées en texte. Règles pures, testées par test/mails.ts. Importer, ne jamais recopier.

import { SOCIETE } from './societe'
import { afficherTelephone } from '@/lib/utils/telephone'

export interface Signataire {
  /** full_name, « Prénom NOM ». */
  nom: string
  email: string
  /** users.phone, saisi librement. */
  telephone: string | null
}

export interface ImageSignature {
  type: 'image/png' | 'image/jpeg'
  /** Base64, sans préfixe. */
  contenu: string
  largeur: number
  hauteur: number
}

/** Fichier choisi, avant réduction (route /api/mails/signature) ; image gardée, en caractères de base64 (contrainte de la table). */
export const SIGNATURE_ENVOI_MAX = 4 * 1024 * 1024
export const SIGNATURE_BASE64_MAX = 280000
/** L'image est gardée au plus à cette largeur, et montrée à la moitié : nette sur un écran d'iPhone. */
export const SIGNATURE_LARGEUR_MAX = 1040
const LARGEUR_AFFICHEE = 520

/** Taille affichée dans le mail, en pixels. */
export function tailleAffichee({ largeur, hauteur }: Pick<ImageSignature, 'largeur' | 'hauteur'>): { largeur: number; hauteur: number } {
  const l = Math.min(largeur, LARGEUR_AFFICHEE)
  return { largeur: l, hauteur: Math.round((hauteur * l) / largeur) }
}

/** Identifiant de l'image dans le mail (« cid: »). */
export const CID_SIGNATURE = 'signature-capsul'

const telephoneLisible = (t: string | null) => (t?.trim() ? afficherTelephone(t.trim()) : null)

/** Lignes de la signature en texte ; servent aussi de texte de remplacement à l'image, que certaines messageries bloquent. */
export function lignesSignature(s: Signataire): string[] {
  return [s.nom.trim(), SOCIETE.nom, telephoneLisible(s.telephone), s.email, SOCIETE.site].filter((l): l is string => !!l)
}

const echapper = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** `source` : « cid:… » dans le mail, « data:… » dans un aperçu. */
export function signatureHtml(s: Signataire, image: ImageSignature | null, source = `cid:${CID_SIGNATURE}`): string {
  if (image) {
    const t = tailleAffichee(image)
    return `<p style="margin:0"><img src="${source}" width="${t.largeur}" height="${t.hauteur}" alt="${echapper(lignesSignature(s).join(', '))}" style="display:block;border:0;width:${t.largeur}px;max-width:100%;height:auto"></p>`
  }
  const tel = telephoneLisible(s.telephone)
  return `<p style="margin:0"><strong>${echapper(s.nom.trim())}</strong><br>${SOCIETE.nom}${tel ? `<br>${echapper(tel)}` : ''}<br><a href="https://${SOCIETE.site}">${SOCIETE.site}</a></p>\n`
    + `<p style="margin:8pt 0 0;font-size:9pt;color:#5f5f64">${SOCIETE.nom}, ${SOCIETE.adresse}. SIRET ${SOCIETE.siret}</p>`
}
