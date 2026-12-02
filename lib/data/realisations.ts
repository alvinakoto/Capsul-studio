// ============================================================
// CAPSUL STUDIO — Réalisations mises en avant (page « Capsul » du rapport du simulateur)
// ============================================================
// Sélection à la main parmi les projets publiés sur
// capsul-france.com/projets-investissement-locatif (CMS Framer « Projets
// investissement locatif ») — pas de fetch live sur ce site depuis la
// génération PDF (dépendance externe fragile, cf. leçon PageScenario.tsx sur
// les données dupliquées à la main).
//
// Critères de la sélection (02/12/2026) : meilleure rentabilité de chaque
// tranche de budget, photos nettes et sans déformation grand angle, budgets
// de 66 k€ à 524 k€ pour qu'un prospect trouve toujours des projets proches
// du sien. Le rapport en montre 3, choisis par calculations.ts
// (realisationsProches : budget le plus proche, ville du prospect d'abord).
//
// Jamais le projet « Lucas » (Troyes) : c'est celui du dirigeant, pas un client.
//
// Photo : public/rapport/realisations/<slug>.jpg, une photo du projet réduite
// à 1 100 px (qualité 75). Un projet sans photo est ignoré par le rapport.
// Chiffres recopiés du CMS : à rafraîchir à la main de temps en temps,
// comme lib/data/villes.ts.

export interface Realisation {
  slug: string          // photo : public/rapport/realisations/<slug>.jpg
  client: string
  ville: string
  typologie: string
  budgetTotal: number
  rentabiliteBrutePct: number
}

export const REALISATIONS: Realisation[] = [
  { slug: 'victor-troyes', client: 'Victor', ville: 'Troyes', typologie: 'Location meublée', budgetTotal: 65_800, rentabiliteBrutePct: 7.29 },
  { slug: 'maxime-reims', client: 'Maxime', ville: 'Reims', typologie: 'Location courte durée', budgetTotal: 121_650, rentabiliteBrutePct: 8.9 },
  { slug: 'romain-troyes', client: 'Romain', ville: 'Troyes', typologie: 'Colocation', budgetTotal: 122_200, rentabiliteBrutePct: 7.36 },
  { slug: 'alexandre-reims', client: 'Alexandre', ville: 'Reims', typologie: 'Colocation', budgetTotal: 168_818, rentabiliteBrutePct: 9.59 },
  { slug: 'jules-reims', client: 'Jules', ville: 'Reims', typologie: 'Location courte durée', budgetTotal: 169_448, rentabiliteBrutePct: 12.74 },
  { slug: 'felix-toulouse', client: 'Félix', ville: 'Toulouse', typologie: 'Colocation', budgetTotal: 177_853, rentabiliteBrutePct: 10 },
  { slug: 'mickael-dijon', client: 'Mickaël', ville: 'Dijon', typologie: 'Colocation', budgetTotal: 200_000, rentabiliteBrutePct: 10 },
  { slug: 'patricia-nancy', client: 'Patricia', ville: 'Nancy', typologie: 'Colocation', budgetTotal: 213_123, rentabiliteBrutePct: 9 },
  { slug: 'valerie-reims', client: 'Valérie', ville: 'Reims', typologie: 'Location courte durée', budgetTotal: 228_855, rentabiliteBrutePct: 11.01 },
  { slug: 'baptiste-reims', client: 'Baptiste', ville: 'Reims', typologie: 'Location courte durée', budgetTotal: 235_080, rentabiliteBrutePct: 10.21 },
  { slug: 'sylvain-reims', client: 'Sylvain', ville: 'Reims', typologie: 'Location courte durée', budgetTotal: 250_371, rentabiliteBrutePct: 13.42 },
  { slug: 'hugues-reims', client: 'Hugues', ville: 'Reims', typologie: 'Location courte durée', budgetTotal: 262_960, rentabiliteBrutePct: 12.41 },
  { slug: 'olivier-toulouse', client: 'Olivier', ville: 'Toulouse', typologie: 'Location courte durée', budgetTotal: 300_000, rentabiliteBrutePct: 10.8 },
  { slug: 'martine-reims', client: 'Martine', ville: 'Reims', typologie: 'Immeuble', budgetTotal: 441_103, rentabiliteBrutePct: 7.07 },
  { slug: 'amaury-reims', client: 'Amaury', ville: 'Reims', typologie: 'Immeuble', budgetTotal: 524_000, rentabiliteBrutePct: 6.6 },
]
