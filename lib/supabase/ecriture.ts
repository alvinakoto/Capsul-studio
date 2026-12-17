import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'

// ============================================================
// Écritures vérifiées (spécification v2, « Principes », point 9)
// ============================================================
// La RLS ne lève aucune erreur sur ce qu'elle refuse : un update ou un delete
// refusé touche simplement 0 ligne, et storage.remove() rend une liste vide.
// Sans vérification, l'écran affiche « Enregistré » sur une écriture perdue.
// Toute écriture passe par ces fonctions : importer, ne jamais recopier.

/** Écriture qui n'a touché aucune ligne, sans erreur de la base : refus de la RLS, ou ligne supprimée entre-temps. */
export class EcritureRefusee extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EcritureRefusee'
  }
}

/**
 * Attend une écriture (update, delete, upsert) et vérifie qu'elle a touché au
 * moins une ligne. La requête doit demander les lignes en retour, par exemple
 * `.select('id')` : sans elles, rien ne distingue une écriture faite d'une
 * écriture refusée. Lève l'erreur de la base telle quelle (son `code` reste
 * lisible par l'appelant), ou `EcritureRefusee` avec `messageRefus`, affiché à
 * l'utilisateur, si aucune ligne n'est touchée. Rend les lignes touchées.
 */
export async function ecritureVerifiee<T>(
  requete: PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
  messageRefus: string,
): Promise<T[]> {
  const { data, error } = await requete
  if (error) throw error
  if (!data) throw new Error('ecritureVerifiee : la requête doit demander les lignes en retour, avec .select(\'id\').')
  if (data.length === 0) throw new EcritureRefusee(messageRefus)
  return data
}

/**
 * Fichiers restés dans le stockage alors qu'ils devaient être supprimés. Selon
 * l'appelant, c'est tout l'échec (photo non supprimée) ou un échec partiel : la
 * ligne est déjà supprimée ou enregistrée, seul le stockage n'a pas suivi.
 */
export class FichiersNonSupprimes extends Error {
  readonly chemins: string[]

  constructor(message: string, chemins: string[]) {
    super(message)
    this.name = 'FichiersNonSupprimes'
    this.chemins = chemins
  }
}

/**
 * Supprime des fichiers d'un bucket et rend ceux qui y sont restés (liste vide :
 * tout est supprimé). `remove()` ne signale pas un refus : il rend la liste des
 * fichiers effectivement supprimés, vide ou incomplète, sans erreur. Un fichier
 * qui manque à cette liste mais n'existe déjà plus (supprimé à la main, essai
 * précédent) n'est pas un échec : seuls ceux que le bucket contient encore sont
 * rendus. Ne lève jamais : un fichier dont la disparition n'a pas pu être
 * vérifiée compte comme resté.
 */
export async function supprimerFichiers(supabase: SupabaseClient, bucket: string, chemins: string[]): Promise<string[]> {
  if (chemins.length === 0) return []
  let supprimes = new Set<string>()
  try {
    const { data } = await supabase.storage.from(bucket).remove(chemins)
    supprimes = new Set((data ?? []).map((f) => f.name))
  } catch {
    // Rien de confirmé : chaque fichier est vérifié ci-dessous
  }
  const nonConfirmes = chemins.filter((c) => !supprimes.has(c))
  const presents = await Promise.all(nonConfirmes.map((c) => fichierPresent(supabase, bucket, c)))
  return nonConfirmes.filter((_, i) => presents[i])
}

/** Vrai si le bucket contient encore ce fichier, ou si on ne peut pas le vérifier. */
async function fichierPresent(supabase: SupabaseClient, bucket: string, chemin: string): Promise<boolean> {
  const i = chemin.lastIndexOf('/')
  const dossier = i < 0 ? '' : chemin.slice(0, i)
  const nom = chemin.slice(i + 1)
  try {
    const { data, error } = await supabase.storage.from(bucket).list(dossier, { search: nom, limit: 100 })
    if (error || !data) return true
    // Un sous-dossier homonyme (id nul) n'est pas le fichier
    return data.some((f) => f.name === nom && f.id !== null)
  } catch {
    return true
  }
}
