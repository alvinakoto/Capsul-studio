import fs from 'fs'
import path from 'path'

/**
 * Photo de réalisation (page « Capsul » du rapport du simulateur) :
 * public/rapport/realisations/<slug>.jpg, copie allégée de public/realisations/<slug>.jpg
 * (1 100 px, qualité 75) pour que le PDF envoyé par e-mail reste léger.
 * Lue via le système de fichiers, null si absente : la réalisation est alors
 * simplement retirée de la mosaïque plutôt que de faire échouer le rendu.
 */
export function findRealisationPhotoPath(slug: string): string | null {
  const candidate = path.join(process.cwd(), 'public', 'rapport', 'realisations', `${slug}.jpg`)
  return fs.existsSync(candidate) ? candidate : null
}
