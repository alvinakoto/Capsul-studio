import sharp from 'sharp'
import { SIGNATURE_BASE64_MAX, SIGNATURE_LARGEUR_MAX, type ImageSignature } from '@/lib/data/signature'

// Signature des mails (v2, sprint 5, étape 3) : l'image choisie, refaite à la bonne taille et sans rien d'autre que l'image (ni
// lieu, ni appareil). Serveur seulement (sharp) ; pas de 'server-only', pour que test/mails-serveur.ts puisse l'essayer.

/** Du plus net au plus léger : un PNG en 256 couleurs garde un texte net ; une photo passe en JPEG, de plus en plus petit. */
const ESSAIS: { cote: number; jpeg: number | null }[] = [
  { cote: SIGNATURE_LARGEUR_MAX, jpeg: null }, { cote: SIGNATURE_LARGEUR_MAX, jpeg: 82 }, { cote: SIGNATURE_LARGEUR_MAX, jpeg: 66 }, { cote: 760, jpeg: 66 }, { cote: 520, jpeg: 60 },
]
const LIMITES = { limitInputPixels: 40_000_000 }

/** null : ce n'est pas une image lisible (PNG, JPEG ou WebP). */
export async function refaireSignature(recu: Buffer): Promise<ImageSignature | null> {
  const lue = await sharp(recu, LIMITES).metadata().catch(() => null)
  if (!lue || !['png', 'jpeg', 'webp'].includes(lue.format ?? '')) return null
  for (const { cote, jpeg } of ESSAIS) {
    // Toujours sur fond blanc : en mode sombre, un texte bleu marine sur fond transparent ne se lit plus
    const image = sharp(recu, LIMITES).rotate().resize({ width: cote, height: cote, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' })
    const { data, info } = await (jpeg === null ? image.png({ palette: true, quality: 95, effort: 8 }) : image.jpeg({ quality: jpeg, mozjpeg: true })).toBuffer({ resolveWithObject: true })
    if (Math.ceil(data.length / 3) * 4 <= SIGNATURE_BASE64_MAX) return { type: jpeg === null ? 'image/png' : 'image/jpeg', contenu: data.toString('base64'), largeur: info.width, hauteur: info.height }
  }
  return null
}
