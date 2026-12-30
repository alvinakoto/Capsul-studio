import type { VilleInfos } from '@/lib/data/villes'
import type { PosteTravaux } from '@/lib/data/travaux'
import type { ImmeubleSaisie } from '@/lib/data/immeuble'
import type { ResultatsImmeuble } from '@/lib/calculs/types'
import type { FluxMensuelsImmeuble } from '@/lib/calculs/immeuble'

/** Immeuble détaillé lot par lot (null pour un bien simple). */
export interface ImmeublePdf {
  saisie: ImmeubleSaisie
  resultats: ResultatsImmeuble | null     // null tant qu'un lot reste à chiffrer
  flux: FluxMensuelsImmeuble | null
}

export interface PhotoInfo {
  url: string
  legende: string | null
}

export interface LigneAmortissement {
  annee: number
  capitalRembourse: number
  interets: number
  capitalRestant: number
}

export interface RapportData {
  project: any
  chargeNom: string
  scenarioType: string
  loyer: number
  isComptant: boolean
  prixProjetTotal: number
  fraisNotaireEuros: number
  honorairesCapsul: number
  capitalEmprunte: number
  mensualiteCredit: number
  assuranceMensuelle: number
  mensualiteTotale: number
  coutTotalInterets: number
  scenarioResult: any | null
  tableauAmortissement: LigneAmortissement[]
  projectionConservateur: any[]
  projectionRealiste: any[]
  immeuble: ImmeublePdf | null
}

export interface FicheData {
  project: {
    id: string
    name: string
    adresse: string | null
    ville: string | null
    ville_infos: VilleInfos | null
    city: string
    surface_m2: number | null
    /** Type de la surface principale (lib/data/surfaces.ts) ; absent des fiches d'avant décembre 2026 */
    surface_type?: string | null
    /** Surfaces en plus, lues par lireSurfaces() */
    surfaces?: unknown
    type_bien: string | null
    dpe_actuel: string | null
    dpe_apres_travaux: string | null
    description_bien: string | null
    prix_achat: number
    frais_notaire_pct: number
    travaux: number | null
    travaux_postes: string[] | null
    mobilier: number | null
    honoraires_capsul: number | null
    honoraires_override: boolean | null
    autres_frais: number | null
    apport: number | null
    duree_annees: number | null
    taux_interet_pct: number | null
    taux_assurance_pct: number | null
    taxe_fonciere: number | null
    charges_copro_annuelles: number | null
    assurance_pno: number | null
    frais_comptabilite: number | null
    frais_gestion_pct: number | null
    autres_charges: number | null
    electricite_eau: number | null
    internet: number | null
    chauffage: number | null
    cfe: number | null
    scenario_type: string | null
    loyer_cible: number | null
    nb_chambres?: number | null       // colocation : nombre de chambres (3 par défaut)
    travaux_estime: boolean | null
    frais_notaire_estime: boolean | null
    charges_copro_estime: boolean | null
    taxe_fonciere_estime: boolean | null
    assurance_pno_estime: boolean | null
    frais_comptabilite_estime: boolean | null
    cfe_estime: boolean | null
    autres_charges_estime: boolean | null
    taux_interet_estime: boolean | null
    taux_assurance_estime: boolean | null
    negociation_envisagee: boolean | null
    prix_affiche_origine: number | null
    frais_agence: number | null
    concierge_pct: number | null
    nuits_conservateur: number | null
    nuits_optimiste: number | null
    commentaire_travaux: string | null
  }
  chargeNom: string
  chargeEmail: string | null
  chargeTelephone: string | null
  coverPhotoUrl: string | null
  mainPhotoUrl: string | null
  mainPhotoLegende: string | null
  localisationPhotoUrl: string | null
  secondaryPhotos: PhotoInfo[]
  scenarioResult: any | null
  prixProjetTotal: number
  capitalEmprunte: number
  mensualiteTotale: number
  vacancePct: number
  projectionConservateur: any[]
  projectionRealiste: any[]

  // Page « La ville » — ville_infos du projet, sinon catalogue `villes` ; null → page omise
  villeNom: string                   // nom du catalogue si la ville y est, sinon project.city
  villeInfos: VilleInfos | null
  villePhotoSrc: string | null       // photo de bandeau : URL publique (catalogue) ou chemin local (scripts de test)
  villeCarte: { src: string; largeur: number; hauteur: number } | null  // carte des quartiers, dimensions en px

  // Page « La ville » — champs du catalogue uniquement, jamais modifiables par
  // projet ; null/vide si non renseigné pour la ville
  villeAireAttraction: number | null
  villeCroissanceDemographiquePct: number | null
  villeQuartiers: string[]
  villeProjetsAVenir: string[]

  // Page « Travaux » — postes résolus dans l'ordre du catalogue ; vide → page omise
  travauxPostes: PosteTravaux[]

  // Scénario de comparaison optionnel (ScenarioPanel) — encart sur la page Scénario
  comparaison: { type: string; cashflowMensuel: number; rentabiliteBrutePct: number } | null

  // Immeuble détaillé lot par lot : page « Les lots » et page Scénario consolidée
  immeuble: ImmeublePdf | null

  /** Fiche jointe à un mail : photos déjà réduites (lib/serveur/allegerFiche.ts) et fonds légers */
  allegee?: boolean
}