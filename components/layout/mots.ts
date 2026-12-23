'use client'

import { useSuiviActif } from './suivi'

// Un seul mot pour la fiche d'analyse (table projects), dans tous les écrans : « fiche » quand le suivi est allumé,
// comme le menu « Fiches » (un « projet » s'y confondrait avec l'opération), « projet » sinon, l'application
// d'aujourd'hui. « Prix projet total » est un terme financier : il ne change pas. Importer, ne jamais recopier.

const s = (n: number) => (n > 1 ? 's' : '')

const PROJET = {
  liste: 'Projets',
  mesListe: 'Mes projets',
  un: 'Projet',
  nouveau: 'Nouveau projet',
  aucun: 'Aucun projet',
  rechercher: 'Rechercher un projet',
  compte: (n: number) => `${n} projet${s(n)} en portefeuille`,
  affiches: (n: number) => `${n} projets affichés`,
  modifier: 'Modifier le projet',
  retour: 'Retour au projet',
  nomDe: 'Nom du projet',
  nomAide: 'Optionnel : laissé vide, le projet prend l\'adresse du bien. Modifiable à tout moment.',
  renommer: 'Renommer le projet',
  supprimer: 'Supprimer le projet',
  supprimerQuestion: 'Supprimer ce projet ?',
  supprimerAide: 'Les photos sont supprimées avec lui. Impossible d’annuler.',
  enregistrer: 'Enregistrer le projet',
  recap: 'Récapitulatif du projet',
  voirRecap: 'Voir le récapitulatif du projet',
  infosVille: 'Page « La ville » de la fiche, ajustable pour ce projet. La photo, la carte et les quartiers viennent de la fiche de la ville, commune à tous les projets.',
  villeAjoutee: 'elle apparaît maintenant dans le choix de ville des projets',
  villeCopies: 'Les chiffres et l’accroche sont copiés dans chaque nouveau projet, qui peut les ajuster pour son dossier.',
  villePartout: 'La photo, la carte et les encarts « Où investir » s’appliquent à tous les projets de la ville, dès le prochain téléchargement de leur fiche.',
  villeVerification: 'Vérification des projets rattachés…',
  villeUtilisee: (n: number) => `${n} projet${n > 1 ? 's utilisent' : ' utilise'} cette ville`,
  villeInutilisee: 'Aucun projet ne l’utilise.',
  villeVide: 'Ajoutez une première ville pour la proposer dans les projets.',
}

const FICHE: typeof PROJET = {
  liste: 'Fiches',
  mesListe: 'Mes fiches',
  un: 'Fiche',
  nouveau: 'Nouvelle fiche',
  aucun: 'Aucune fiche',
  rechercher: 'Rechercher une fiche',
  compte: (n) => `${n} fiche${s(n)} d’analyse`,
  affiches: (n) => `${n} fiches affichées`,
  modifier: 'Modifier la fiche',
  retour: 'Retour à la fiche',
  nomDe: 'Nom de la fiche',
  nomAide: 'Optionnel : laissé vide, la fiche prend l’adresse du bien. Modifiable à tout moment.',
  renommer: 'Renommer la fiche',
  supprimer: 'Supprimer la fiche',
  supprimerQuestion: 'Supprimer cette fiche ?',
  supprimerAide: 'Les photos sont supprimées avec elle. Impossible d’annuler.',
  enregistrer: 'Enregistrer la fiche',
  recap: 'Récapitulatif de la fiche',
  voirRecap: 'Voir le récapitulatif de la fiche',
  infosVille: 'Page « La ville » du document client, ajustable pour cette fiche. La photo, la carte et les quartiers viennent du catalogue de villes, commun à toutes les fiches.',
  villeAjoutee: 'elle apparaît maintenant dans le choix de ville des fiches',
  villeCopies: 'Les chiffres et l’accroche sont copiés dans chaque nouvelle fiche, qui peut les ajuster pour son dossier.',
  villePartout: 'La photo, la carte et les encarts « Où investir » s’appliquent à toutes les fiches de la ville, dès leur prochain téléchargement.',
  villeVerification: 'Vérification des fiches rattachées…',
  villeUtilisee: (n) => `${n} fiche${n > 1 ? 's utilisent' : ' utilise'} cette ville`,
  villeInutilisee: 'Aucune fiche ne l’utilise.',
  villeVide: 'Ajoutez une première ville pour la proposer dans les fiches.',
}

export type Mots = typeof PROJET

export function useMots(): Mots {
  return useSuiviActif() ? FICHE : PROJET
}
