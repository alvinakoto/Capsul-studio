import { effacerDocuments } from '@/lib/serveur/menageDocuments'
import { lu, repondreCron } from '@/lib/serveur/routeCron'

// Route du ménage (v2, sprint 5, spécification section 5), appelée chaque nuit par la tâche planifiée capsul-menage quand
// des documents sont à effacer pour de bon. Secret et réponses : lib/serveur/routeCron.ts ; les fichiers partent par le
// service de stockage, les lignes ensuite (une suppression en SQL laisserait le fichier).

export const dynamic = 'force-dynamic'

export const POST = (request: Request) => repondreCron(request, 'menage', () => null, ({ service }) => effacerDocuments({
  aEffacer: async (limite) => await lu<{ id: string; storage_path: string }[] | null>('liste', service.rpc('documents_a_purger', { p_limite: limite })) ?? [],
  retirerFichiers: async (chemins) => { await lu('fichiers', service.storage.from('documents').remove(chemins)) },
  retirerLignes: async (ids) => await lu<number>('lignes', service.rpc('purger_documents', { p_ids: ids })) ?? 0,
}))
