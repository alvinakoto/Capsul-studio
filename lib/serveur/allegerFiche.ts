import sharp from 'sharp'
import { colors } from '@/lib/pdf/common/styles'
import type { FicheData } from '@/lib/pdf/types'

// Fiche d'analyse allégée, pour la joindre à un mail (v2, sprint 5, étape 3). Un mail porte 2,7 Mo de pièces au plus et deux
// fiches sur trois les dépassent à elles seules, par leurs photos d'origine : elles sont ramenées à la taille où elles sont
// imprimées. Mesures (30 décembre 2026) : la pire fiche passe de 8,9 à 0,8 Mo, une fiche courante de 5,7 à 0,6 Mo, sans
// différence visible à l'écran. Serveur seulement (sharp) ; pas de 'server-only', pour que test/mails-serveur.ts puisse
// l'essayer.

/** « legere » pour chaque fiche jointe ; « serree » quand toutes ensemble dépassent encore. */
export type Allegement = 'legere' | 'serree'
export const estAllegement = (v: unknown): v is Allegement => v === 'legere' || v === 'serree'

/** Plus grand côté de chaque image, en pixels, selon sa place dans la page ; qualité JPEG. */
const TAILLES: Record<Allegement, { couverture: number; principale: number; localisation: number; secondaire: number; ville: number; carte: number; qualite: number }> = {
  legere: { couverture: 1200, principale: 1000, localisation: 800, secondaire: 640, ville: 1000, carte: 900, qualite: 64 },
  serree: { couverture: 1000, principale: 850, localisation: 700, secondaire: 520, ville: 850, carte: 800, qualite: 58 },
}

const ATTENTE_MS = 15_000

/** Une image, réduite et en data: ; celle d'origine si elle ne se lit pas (react-pdf la tentera lui-même). */
async function reduire(url: string, cote: number, qualite: number, fond = '#ffffff'): Promise<string> {
  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(ATTENTE_MS) })
    if (!reponse.ok) throw new Error(`image : ${reponse.status}`)
    const image = await sharp(Buffer.from(await reponse.arrayBuffer()), { failOn: 'none' }).rotate()
      .resize({ width: cote, height: cote, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: fond })                       // carte détourée : la couleur de son encart
      .jpeg({ quality: qualite, mozjpeg: true }).toBuffer()
    return `data:image/jpeg;base64,${image.toString('base64')}`
  } catch (err) {
    console.error('Image d’une fiche non réduite :', err instanceof Error ? err.message : err)
    return url
  }
}

export async function allegerFiche(data: FicheData, allegement: Allegement): Promise<FicheData> {
  const t = TAILLES[allegement]
  const r = (url: string | null, cote: number, fond?: string) => (url ? reduire(url, cote, t.qualite, fond) : null)
  const [couverture, principale, localisation, ville, carte, secondaires] = await Promise.all([
    r(data.coverPhotoUrl, t.couverture), r(data.mainPhotoUrl, t.principale), r(data.localisationPhotoUrl, t.localisation), r(data.villePhotoSrc, t.ville),
    r(data.villeCarte?.src ?? null, t.carte, colors.paper),
    Promise.all(data.secondaryPhotos.slice(0, 6).map(async (p) => ({ ...p, url: await reduire(p.url, t.secondaire, t.qualite) }))),   // la page en montre 6
  ])
  return {
    ...data, allegee: true, coverPhotoUrl: couverture, mainPhotoUrl: principale, localisationPhotoUrl: localisation, secondaryPhotos: secondaires, villePhotoSrc: ville,
    villeCarte: data.villeCarte && carte ? { ...data.villeCarte, src: carte } : null,
  }
}
