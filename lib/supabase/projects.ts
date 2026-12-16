import { createBrowserClient } from '@supabase/ssr'
import { WizardState } from '@/components/wizard/WizardShell'
import { formToVilleInfos } from '@/lib/data/villes'
import { surfaceTotale, type ImmeubleSaisie } from '@/lib/data/immeuble'
import { surfacesPourEnregistrement } from '@/lib/data/surfaces'
import { copierPhotosProjet } from '@/lib/supabase/storage'
import { ecritureVerifiee, FichiersNonSupprimes, supprimerFichiers } from '@/lib/supabase/ecriture'

function getClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

// Écriture refusée par la RLS ou projet supprimé entre-temps : 0 ligne touchée, sans erreur de la base
const REFUS_MODIFICATION = 'Les modifications n’ont pas été enregistrées. Ce projet a peut-être été supprimé, ou vous n’avez pas le droit de le modifier.'
const REFUS_SUPPRESSION = 'Le projet n’a pas été supprimé : il n’existe peut-être plus, ou vous n’avez pas le droit de le supprimer.'

/** Nom par défaut d'un projet : l'adresse du bien. */
export function nomProjetAuto(adresse?: string | null, ville?: string | null): string {
  if (adresse && ville) return `${adresse}, ${ville}`
  if (ville) return ville
  if (adresse) return adresse
  return 'Nouveau projet'
}

/**
 * Champs qui dépendent du découpage en lots. Immeuble détaillé : la surface est
 * celle des lots (sans type) et le DPE se lit lot par lot (colonnes uniques
 * vidées) ; bien simple ou immeuble non détaillé : saisie habituelle, `immeuble`
 * à null. Les surfaces en plus valent pour les deux (lib/data/surfaces.ts).
 */
function champsBienOuLots(state: WizardState) {
  const immeuble = state.type_bien === 'immeuble' ? state.immeuble : null
  if (immeuble) {
    return {
      immeuble, surface_m2: surfaceTotale(immeuble.lots), surface_type: null,
      surfaces: surfacesPourEnregistrement(state.surfaces, null),
      dpe_actuel: null, dpe_apres_travaux: null, dpe: null,
    }
  }
  return {
    immeuble: null,
    surface_m2: state.surface_m2 || null,
    surface_type: state.surface_type || null,
    surfaces: surfacesPourEnregistrement(state.surfaces, state.surface_type || null),
    dpe_actuel: state.dpe_actuel || null,
    dpe_apres_travaux: state.dpe_apres_travaux || null,
    dpe: state.dpe_actuel || null,
  }
}

/** Nom saisi par le chargé s'il y en a un, sinon l'adresse du bien. */
function genererNomProjet(state: WizardState): string {
  const saisi = state.nom_projet?.trim()
  if (saisi) return saisi
  return nomProjetAuto(state.adresse, state.ville)
}

export async function createProject(
  state: WizardState,
  userId: string,
  scenario?: { scenarioType: string }
): Promise<string> {
  const supabase = getClient()

  const { data, error } = await supabase
    .from('projects')
    .insert({
      // Champs obligatoires
      charge_id: userId,
      name: genererNomProjet(state),
      city: state.ville || '',
      prix_achat: state.prix_achat || 0,
      status: 'draft',
      // Loyer cible saisi plus tard dans le simulateur (ScenarioPanel)
      ...(scenario && { scenario_type: scenario.scenarioType }),

      // Client (v2, suivi allumé) : la fiche se lit depuis son dossier
      client_id: state.client_id || null,

      // Infos bien
      adresse: state.adresse || null,
      ville: state.ville || null,
      ville_id: state.ville_id || null,
      ville_infos: formToVilleInfos(state.ville_infos),
      type_bien: state.type_bien || null,
      description_bien: state.description_bien || null,

      // Surface, DPE (colonnes dpe_actuel, dpe_apres_travaux et « dpe » gardée pour compat) et lots
      ...champsBienOuLots(state),

      // Finances
      frais_notaire_pct: state.frais_notaire_pct,
      travaux: state.travaux || 0,
      travaux_postes: state.travaux_postes,
      commentaire_travaux: state.commentaire_travaux.trim() || null,
      mobilier: state.mobilier || 0,
      honoraires_capsul: state.honoraires_capsul || null,
      honoraires_override: state.honoraires_override,
      autres_frais: state.autres_frais,
      travaux_estime: state.travaux_estime,
      frais_notaire_estime: state.frais_notaire_estime,
      negociation_envisagee: state.negociation_envisagee,
      prix_affiche_origine: state.prix_affiche_origine === '' ? null : state.prix_affiche_origine,
      frais_agence: state.frais_agence === '' ? null : state.frais_agence,

      // Financement
      is_comptant: state.is_comptant,
      apport: state.apport === '' ? null : state.apport,
      duree_annees: state.duree_annees,
      taux_interet_pct: state.taux_interet_pct || null,
      taux_assurance_pct: state.taux_assurance_pct,
      taux_interet_estime: state.taux_interet_estime,
      taux_assurance_estime: state.taux_assurance_estime,

      // Charges
      taxe_fonciere: state.taxe_fonciere || null,
      charges_copro_annuelles: state.charges_copro_annuelles || null,
      assurance_pno: state.assurance_pno || null,
      frais_comptabilite: state.frais_comptabilite || null,
      electricite_eau: state.electricite_eau,
      internet: state.internet,
      chauffage: state.chauffage,
      cfe: state.cfe,
      autres_charges: state.autres_charges,
      charges_copro_estime: state.charges_copro_estime,
      taxe_fonciere_estime: state.taxe_fonciere_estime,
      assurance_pno_estime: state.assurance_pno_estime,
      frais_comptabilite_estime: state.frais_comptabilite_estime,
      cfe_estime: state.cfe_estime,
      autres_charges_estime: state.autres_charges_estime,
    })
    .select('id')
    .single()

  if (error) throw error
  return data.id
}

export async function getProjects(userId: string) {
  const supabase = getClient()

  const { data, error } = await supabase
    .from('projects')
    .select(`
      id, name, city, adresse, type_bien, surface_m2, immeuble,
      prix_achat, frais_notaire_pct, travaux, mobilier, autres_frais, frais_agence,
      honoraires_capsul, honoraires_override,
      apport, taux_interet_pct, taux_assurance_pct, duree_annees, is_comptant,
      status, created_at
    `)
    .eq('charge_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  if (!data || data.length === 0) return []

  // Photo de couverture de chaque carte (repli sur la photo principale)
  const { data: photos } = await supabase
    .from('project_images')
    .select('project_id, type, public_url')
    .in('project_id', data.map((p) => p.id))
    .in('type', ['cover', 'main'])

  const couverture = new Map<string, string>()
  for (const ph of photos ?? []) {
    if (ph.type === 'cover' || !couverture.has(ph.project_id)) couverture.set(ph.project_id, ph.public_url)
  }

  return data.map((p) => ({ ...p, cover_url: couverture.get(p.id) ?? null }))
}

export async function updateProject(
  projectId: string,
  state: WizardState,
): Promise<void> {
  // Pas de filtre sur le propriétaire : la RLS limite déjà la modification au propriétaire et aux admins
  // (un admin enregistre aussi la fiche d'un collègue).
  const supabase = getClient()

  await ecritureVerifiee(supabase
    .from('projects')
    .update({
      name: genererNomProjet(state),
      city: state.ville || '',
      prix_achat: state.prix_achat || 0,

      client_id: state.client_id || null,
      adresse: state.adresse || null,
      ville: state.ville || null,
      ville_id: state.ville_id || null,
      ville_infos: formToVilleInfos(state.ville_infos),
      type_bien: state.type_bien || null,
      description_bien: state.description_bien || null,
      ...champsBienOuLots(state),

      frais_notaire_pct: state.frais_notaire_pct,
      travaux: state.travaux || 0,
      travaux_postes: state.travaux_postes,
      commentaire_travaux: state.commentaire_travaux.trim() || null,
      mobilier: state.mobilier || 0,
      honoraires_capsul: state.honoraires_capsul || null,
      honoraires_override: state.honoraires_override,
      autres_frais: state.autres_frais,
      travaux_estime: state.travaux_estime,
      frais_notaire_estime: state.frais_notaire_estime,
      negociation_envisagee: state.negociation_envisagee,
      prix_affiche_origine: state.prix_affiche_origine === '' ? null : state.prix_affiche_origine,
      frais_agence: state.frais_agence === '' ? null : state.frais_agence,

      is_comptant: state.is_comptant,
      apport: state.apport === '' ? null : state.apport,
      duree_annees: state.duree_annees,
      taux_interet_pct: state.taux_interet_pct || null,
      taux_assurance_pct: state.taux_assurance_pct,
      taux_interet_estime: state.taux_interet_estime,
      taux_assurance_estime: state.taux_assurance_estime,

      taxe_fonciere: state.taxe_fonciere || null,
      charges_copro_annuelles: state.charges_copro_annuelles || null,
      assurance_pno: state.assurance_pno || null,
      frais_comptabilite: state.frais_comptabilite || null,
      electricite_eau: state.electricite_eau,
      internet: state.internet,
      chauffage: state.chauffage,
      cfe: state.cfe,
      autres_charges: state.autres_charges,
      charges_copro_estime: state.charges_copro_estime,
      taxe_fonciere_estime: state.taxe_fonciere_estime,
      assurance_pno_estime: state.assurance_pno_estime,
      frais_comptabilite_estime: state.frais_comptabilite_estime,
      cfe_estime: state.cfe_estime,
      autres_charges_estime: state.autres_charges_estime,
    })
    .eq('id', projectId)
    .select('id'), REFUS_MODIFICATION)
}

export async function updateProjectScenario(
  projectId: string,
  loyerCible: number,
  scenarioType: 'lmnp_meuble' | 'colocation' | 'courte_duree',
  extras?: {
    fraisGestionPct?: number; conciergePct?: number; vacancePct?: number
    nuitsConservateur?: number; nuitsOptimiste?: number; nbChambres?: number
    scenarioComparaisonType?: 'lmnp_meuble' | 'colocation' | 'courte_duree' | null
    scenarioComparaisonData?: Record<string, number> | null
  }
): Promise<void> {
  const supabase = getClient()
  await ecritureVerifiee(supabase
    .from('projects')
    .update({
      loyer_cible: loyerCible,
      scenario_type: scenarioType,
      status: 'simulation',
      ...(extras?.fraisGestionPct !== undefined && { frais_gestion_pct: extras.fraisGestionPct }),
      ...(extras?.conciergePct !== undefined && { concierge_pct: extras.conciergePct }),
      ...(extras?.vacancePct !== undefined && { vacance_pct: extras.vacancePct }),
      ...(extras?.nuitsConservateur !== undefined && { nuits_conservateur: extras.nuitsConservateur }),
      ...(extras?.nuitsOptimiste !== undefined && { nuits_optimiste: extras.nuitsOptimiste }),
      ...(extras?.nbChambres !== undefined && { nb_chambres: extras.nbChambres }),
      ...(extras?.scenarioComparaisonType !== undefined && { scenario_comparaison_type: extras.scenarioComparaisonType }),
      ...(extras?.scenarioComparaisonData !== undefined && { scenario_comparaison_data: extras.scenarioComparaisonData }),
    })
    .eq('id', projectId)
    .select('id'), REFUS_MODIFICATION)
}

/**
 * Simulateur d'un immeuble : enregistre les lots (exploitations, comparaisons,
 * paramètres communs). Statut « simulation » dès que tous les lots sont chiffrés,
 * comme pour un bien simple (updateProjectScenario).
 */
export async function updateProjectImmeuble(
  projectId: string,
  immeuble: ImmeubleSaisie,
  complet: boolean,
): Promise<void> {
  const supabase = getClient()
  await ecritureVerifiee(supabase
    .from('projects')
    .update({
      immeuble,
      surface_m2: surfaceTotale(immeuble.lots),
      ...(complet && { status: 'simulation' }),
    })
    .eq('id', projectId)
    .select('id'), REFUS_MODIFICATION)
}

export async function updateProjectStatus(
  projectId: string,
  status: 'draft' | 'simulation' | 'validated' | 'archived'
): Promise<void> {
  const supabase = getClient()
  await ecritureVerifiee(supabase
    .from('projects')
    .update({ status })
    .eq('id', projectId)
    .select('id'), REFUS_MODIFICATION)
}

/** Renomme un projet ; un nom vide rétablit le nom par défaut (adresse du bien). */
export async function updateProjectName(
  projectId: string,
  nom: string,
  fallback: { adresse?: string | null; ville?: string | null }
): Promise<string> {
  const supabase = getClient()
  const name = nom.trim() || nomProjetAuto(fallback.adresse, fallback.ville)
  await ecritureVerifiee(supabase
    .from('projects')
    .update({ name })
    .eq('id', projectId)
    .select('id'), REFUS_MODIFICATION)
  return name
}

/**
 * Duplique une fiche, la sienne ou celle d'un collègue rattachée à un client
 * (consultation) : la copie appartient à celui qui duplique, garde le client et
 * les photos. Rend son identifiant et le nombre de photos non copiées.
 */
export async function duplicateProject(projectId: string, userId: string): Promise<{ id: string; photosNonCopiees: number }> {
  const supabase = getClient()
  const project = await getProjectById(projectId)

  const { data, error } = await supabase
    .from('projects')
    .insert({
      charge_id: userId,
      client_id: project.client_id ?? null,
      name: `Copie — ${project.name}`,
      status: 'draft',
      city: project.city,

      adresse: project.adresse,
      ville: project.ville,
      ville_id: project.ville_id,
      immeuble: project.immeuble,
      ville_infos: project.ville_infos,
      surface_m2: project.surface_m2,
      surface_type: project.surface_type,
      surfaces: project.surfaces,
      type_bien: project.type_bien,
      description_bien: project.description_bien,
      dpe_actuel: project.dpe_actuel,
      dpe_apres_travaux: project.dpe_apres_travaux,
      dpe: project.dpe_actuel,

      prix_achat: project.prix_achat,
      frais_notaire_pct: project.frais_notaire_pct,
      travaux: project.travaux,
      travaux_postes: project.travaux_postes,
      mobilier: project.mobilier,
      honoraires_capsul: project.honoraires_capsul,
      honoraires_override: project.honoraires_override,
      autres_frais: project.autres_frais,
      travaux_estime: project.travaux_estime,
      frais_notaire_estime: project.frais_notaire_estime,
      negociation_envisagee: project.negociation_envisagee,
      prix_affiche_origine: project.prix_affiche_origine,
      frais_agence: project.frais_agence,

      is_comptant: project.is_comptant,
      apport: project.apport,
      duree_annees: project.duree_annees,
      taux_interet_pct: project.taux_interet_pct,
      taux_assurance_pct: project.taux_assurance_pct,
      taux_interet_estime: project.taux_interet_estime,
      taux_assurance_estime: project.taux_assurance_estime,

      taxe_fonciere: project.taxe_fonciere,
      charges_copro_annuelles: project.charges_copro_annuelles,
      assurance_pno: project.assurance_pno,
      frais_comptabilite: project.frais_comptabilite,
      electricite_eau: project.electricite_eau,
      internet: project.internet,
      chauffage: project.chauffage,
      cfe: project.cfe,
      autres_charges: project.autres_charges,
      charges_copro_estime: project.charges_copro_estime,
      taxe_fonciere_estime: project.taxe_fonciere_estime,
      assurance_pno_estime: project.assurance_pno_estime,
      frais_comptabilite_estime: project.frais_comptabilite_estime,
      cfe_estime: project.cfe_estime,
      autres_charges_estime: project.autres_charges_estime,
      frais_gestion_pct: project.frais_gestion_pct,
      concierge_pct: project.concierge_pct,

      loyer_cible: project.loyer_cible,
      scenario_type: project.scenario_type,
      vacance_pct: project.vacance_pct,
      nuits_conservateur: project.nuits_conservateur,
      nuits_optimiste: project.nuits_optimiste,
      nb_chambres: project.nb_chambres,
      commentaire_travaux: project.commentaire_travaux,
      scenario_comparaison_type: project.scenario_comparaison_type,
      scenario_comparaison_data: project.scenario_comparaison_data,
    })
    .select('id')
    .single()

  if (error) throw error

  // Photos recopiées (demande Lucas et Jules). Le projet est déjà créé : une photo
  // qui ne passe pas ne bloque pas la duplication, elle peut être ajoutée à la main.
  let photosNonCopiees = 0
  try {
    photosNonCopiees = await copierPhotosProjet(projectId, data.id)
  } catch (err) {
    console.error('Photos non copiées à la duplication :', err)
    photosNonCopiees = -1
  }
  return { id: data.id, photosNonCopiees }
}

/**
 * Supprime le projet, puis ses photos, seulement une fois la ligne effectivement
 * supprimée. Si des photos restent dans le stockage, le projet est tout de même
 * supprimé et `FichiersNonSupprimes` le signale.
 */
export async function deleteProject(projectId: string): Promise<void> {
  const supabase = getClient()

  // Photos du projet (toutes rangées sous `<projectId>/`, cf. uploadPhoto). Listées avant
  // la suppression : la cascade efface les lignes project_images mais pas les fichiers.
  // Sans cette liste, les photos resteraient dans le stockage : rien n'est supprimé.
  const { data: files, error: listError } = await supabase.storage
    .from('project-images')
    .list(projectId, { limit: 1000 })
  if (listError) throw listError

  await ecritureVerifiee(supabase
    .from('projects')
    .delete()
    .eq('id', projectId)
    .select('id'), REFUS_SUPPRESSION)

  // Dossier vide (projet sans photo) : rien à supprimer. Les sous-dossiers (id nul) ne sont pas des fichiers.
  const chemins = (files ?? []).filter((f) => f.id !== null).map((f) => `${projectId}/${f.name}`)
  const restants = await supprimerFichiers(supabase, 'project-images', chemins)
  if (restants.length > 0) {
    const n = restants.length
    throw new FichiersNonSupprimes(
      n > 1
        ? `Le projet est supprimé, mais ${n} photos sont restées dans le stockage. Prévenez un administrateur pour les effacer.`
        : 'Le projet est supprimé, mais une photo est restée dans le stockage. Prévenez un administrateur pour l’effacer.',
      restants,
    )
  }
}

// La RLS limite la lecture au propriétaire et aux admins : un admin ouvre aussi la fiche d'un collègue.
export async function getProjectById(projectId: string) {
  const supabase = getClient()

  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .single()

  if (error) throw error
  return data
}