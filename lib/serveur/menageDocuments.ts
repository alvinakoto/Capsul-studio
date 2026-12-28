// Effacement définitif des documents (v2, sprint 5) : corbeille de plus de 30 jours, envois jamais confirmés depuis
// 24 heures. Les fichiers d'abord, par le service de stockage ; les lignes ensuite, et seulement celles dont le fichier a
// bien disparu (public.purger_documents). Ce qui résiste reste pour la nuit suivante, et se voit dans le bandeau des
// admins. Règles pures : test/documents.ts.

export interface AccesMenage {
  aEffacer: (limite: number) => Promise<{ id: string; storage_path: string }[]>
  retirerFichiers: (chemins: string[]) => Promise<void>
  /** Rend le nombre de lignes retirées. */
  retirerLignes: (ids: string[]) => Promise<number>
}

/** Documents par passage. */
export const LOT_MENAGE = 100
/** La base attend la réponse 30 secondes : au-delà, le reste part la nuit suivante. */
const DUREE_MAX = 20_000

export async function effacerDocuments(acces: AccesMenage, maintenant: () => number = Date.now): Promise<{ effaces: number; echecs: { restants: number }[] }> {
  const debut = maintenant()
  let effaces = 0
  for (;;) {
    const lot = await acces.aEffacer(LOT_MENAGE)
    if (lot.length === 0) return { effaces, echecs: [] }
    await acces.retirerFichiers(lot.map((d) => d.storage_path))
    const retires = await acces.retirerLignes(lot.map((d) => d.id))
    effaces += retires
    // Un fichier qui reste reviendrait à chaque tour : on s'arrête, et on le dit
    if (retires < lot.length) return { effaces, echecs: [{ restants: lot.length - retires }] }
    if (lot.length < LOT_MENAGE || maintenant() - debut > DUREE_MAX) return { effaces, echecs: [] }
  }
}
