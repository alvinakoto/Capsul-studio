// Rendu local du rapport du simulateur (diagnostic), sans base ni Make.
//   npx tsx test/render-test.tsx          → test-diagnostic-render.pdf (cas de référence)
//   npx tsx test/render-test.tsx tous     → + les cas limites et une version par ville
//                                          du catalogue, dans le dossier temporaire du système
import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { mkdirSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { DiagnosticDocument } from '../lib/pdf/diagnostic/DiagnosticDocument';
import { normalizePayload } from '../lib/pdf/diagnostic/calculations';
import { getMarketData, type MarcheVille } from '../lib/pdf/diagnostic/marketData';
import type { DiagnosticPayloadRaw } from '../lib/pdf/diagnostic/types';

// Chiffres de marché tels qu'enregistrés dans le catalogue `villes` (le script tourne sans base)
const CATALOGUE: Record<string, MarcheVille> = {
  reims: { nom: 'Reims', prixM2Min: 2200, prixM2Max: 3600, rendementMoyenPct: 6 },
  toulouse: { nom: 'Toulouse', prixM2Min: 3000, prixM2Max: 5500, rendementMoyenPct: 5.8 },
  chalons: { nom: 'Châlons-en-Champagne', prixM2Min: 900, prixM2Max: 1500, rendementMoyenPct: 9 },
  amiens: { nom: 'Amiens', prixM2Min: 1700, prixM2Max: 2300, rendementMoyenPct: 7.5 },
  nancy: { nom: 'Nancy', prixM2Min: 1800, prixM2Max: 2600, rendementMoyenPct: 7 },
  troyes: { nom: 'Troyes', prixM2Min: 1400, prixM2Max: 1900, rendementMoyenPct: 8.2 },
  epernay: { nom: 'Épernay', prixM2Min: 1400, prixM2Max: 2100, rendementMoyenPct: 7.2 },
};

const leviers = {
  levier1Titre: 'Passer en location meublée',
  levier1Description:
    "En meublant le bien pour cibler les étudiants ou les jeunes actifs, vous pouvez viser un loyer 8 à 12 % supérieur à la location nue, ce qui améliorerait votre cash-flow.",
  levier2Titre: "Renégocier l'assurance emprunteur",
  levier2Description:
    "En faisant jouer la concurrence sur l'assurance emprunteur, vous pouvez souvent réduire son coût de 20 à 30 %, sans changer de crédit.",
  levier3Titre: 'Optimiser la mise en location',
  levier3Description:
    'Reims est un marché dynamique à faible vacance locative. Une annonce soignée et des photos professionnelles réduisent le délai de location.',
};

// Cas de référence (fichier suivi dans git). Chiffres cohérents entre eux, calculés
// comme le simulateur : mensualité 974 € (165 000 € sur 20 ans à 3,7 %) + 41 €
// d'assurance ; cash-flow = loyer − 5 % de vacance − charges − mensualité.
const reference: DiagnosticPayloadRaw = {
  prenom: 'Sophie', villeProjet: 'Reims', dateRapport: '22 juin 2026',
  rentabiliteBrute: 6.82, rentabiliteNette: 5.08, cashFlowMensuel: -211, cashFlowAnnuel: -2528,
  verdictNiveau: 'negatif_modere', verdictTitre: "Effort d'épargne modéré", verdictMessage: '',
  mensualiteTotale: 1015, coutTotalAcquisition: 190000, capitalEmprunte: 165000, fraisNotaire: 14250, coutTotalCredit: 78600,
  prixBien: 190000, apport: 25000, dureeAnnees: 20, tauxInteret: 3.7, tauxMensuel: 0.003083,
  mensualiteCredit: 974, interetsMois: 509, capitalMois: 465, assuranceMensuelle: 41,
  loyerMensuel: 1080, loyerAnnuelNet: 12312, taxeFonciere: 1400, chargesCoproMensuelles: 85, assurancePnoAnnuelle: 240,
  recettesMensuelles: 1026, depensesMensuelles: 1237,
  ...leviers,
};

// Cas limites : chiffres de vraies demandes du simulateur (prénoms changés)
const CAS: Record<string, { raw: DiagnosticPayloadRaw; ville?: string }> = {
  'effort-reims': {
    ville: 'reims',
    raw: {
      ...reference, prenom: 'camille', dateRapport: '1 décembre 2026',
      prixBien: 400000, apport: 40000, dureeAnnees: 20, tauxInteret: 3.4, tauxMensuel: 0.00283,
      interetsMois: 1020, capitalMois: 1049, loyerMensuel: 2001, taxeFonciere: 3600, chargesCoproMensuelles: 40,
      coutTotalAcquisition: 400000, fraisNotaire: 30000, capitalEmprunte: 360000, mensualiteCredit: 2069,
      assuranceMensuelle: 108, mensualiteTotale: 2177, coutTotalCredit: 162577, loyerAnnuelNet: 22811,
      rentabiliteBrute: 6, rentabiliteNette: 4.63, recettesMensuelles: 1901, depensesMensuelles: 2534,
      cashFlowMensuel: -633, cashFlowAnnuel: -7597, verdictNiveau: 'negatif_fort', assurancePnoAnnuelle: 200,
    },
  },
  'autofinance-travaux-25-ans': {
    ville: 'reims',
    raw: {
      ...reference, prenom: 'Thomas', dateRapport: '22 juin 2026',
      prixBien: 85000, apport: 10000, dureeAnnees: 25, tauxInteret: 3.8, tauxMensuel: 0.00317,
      capitalMois: 162, interetsMois: 257, fraisNotaire: 6375, loyerMensuel: 700, taxeFonciere: 600,
      chargesCoproMensuelles: 50, coutTotalAcquisition: 91000, capitalEmprunte: 81000, mensualiteCredit: 419,
      assuranceMensuelle: 24, mensualiteTotale: 443, coutTotalCredit: 51886, loyerAnnuelNet: 7980,
      rentabiliteBrute: 9.23, rentabiliteNette: 7.23, recettesMensuelles: 665, depensesMensuelles: 560,
      cashFlowMensuel: 105, cashFlowAnnuel: 1265, verdictNiveau: 'positif', assurancePnoAnnuelle: 200,
    },
  },
  'hors-catalogue': {
    raw: {
      ...reference, prenom: 'Julie', villeProjet: 'Chalautre la petite', dateRapport: '12 novembre 2026',
      prixBien: 200000, apport: 5000, dureeAnnees: 20, tauxInteret: 3.4, tauxMensuel: 0.00283,
      interetsMois: 553, capitalMois: 568, loyerMensuel: 1250, taxeFonciere: 1800, chargesCoproMensuelles: 40,
      coutTotalAcquisition: 200000, fraisNotaire: 15000, capitalEmprunte: 195000, mensualiteCredit: 1121,
      assuranceMensuelle: 59, mensualiteTotale: 1179, coutTotalCredit: 88062, loyerAnnuelNet: 14250,
      rentabiliteBrute: 7.5, rentabiliteNette: 5.89, recettesMensuelles: 1188, depensesMensuelles: 1386,
      cashFlowMensuel: -199, cashFlowAnnuel: -2383, verdictNiveau: 'negatif_modere', assurancePnoAnnuelle: 200,
    },
  },
  'loyer-zero': {
    raw: {
      ...reference, prenom: 'Saliu', villeProjet: 'Saint-Louis environ', dateRapport: '15 novembre 2026',
      prixBien: 200000, apport: 20000, dureeAnnees: 20, tauxInteret: 3.4, tauxMensuel: 0.00283,
      interetsMois: 510, capitalMois: 525, loyerMensuel: 0, taxeFonciere: 1800, chargesCoproMensuelles: 40,
      coutTotalAcquisition: 200000, fraisNotaire: 15000, capitalEmprunte: 180000, mensualiteCredit: 1035,
      assuranceMensuelle: 54, mensualiteTotale: 1089, coutTotalCredit: 81288, loyerAnnuelNet: 0,
      rentabiliteBrute: 0, rentabiliteNette: -1.24, recettesMensuelles: 0, depensesMensuelles: 1295,
      cashFlowMensuel: -1295, cashFlowAnnuel: -15544, verdictNiveau: 'negatif_fort', assurancePnoAnnuelle: 200,
    },
  },
  'comptant': {
    ville: 'reims',
    raw: {
      ...reference, prenom: 'Marc', dateRapport: '3 octobre 2026',
      prixBien: 120000, apport: 120000, dureeAnnees: 20, tauxInteret: 3.5, tauxMensuel: 0.00292,
      interetsMois: 0, capitalMois: 0, loyerMensuel: 650, taxeFonciere: 900, chargesCoproMensuelles: 60,
      coutTotalAcquisition: 120000, fraisNotaire: 9000, capitalEmprunte: 0, mensualiteCredit: 0,
      assuranceMensuelle: 0, mensualiteTotale: 0, coutTotalCredit: 0, loyerAnnuelNet: 7410,
      rentabiliteBrute: 6.5, rentabiliteNette: 4.66, recettesMensuelles: 618, depensesMensuelles: 152,
      cashFlowMensuel: 466, cashFlowAnnuel: 5590, verdictNiveau: 'positif', assurancePnoAnnuelle: 200,
    },
  },
  'chalons-deux-pistes': {
    ville: 'chalons',
    raw: {
      ...reference, prenom: 'Marie-Christine', villeProjet: 'Châlons-en-Champagne', dateRapport: '18 novembre 2026',
      prixBien: 98000, apport: 15000, dureeAnnees: 22, tauxInteret: 3.6, tauxMensuel: 0.003,
      interetsMois: 249, capitalMois: 207, loyerMensuel: 700, taxeFonciere: 850, chargesCoproMensuelles: 55,
      coutTotalAcquisition: 98000, fraisNotaire: 7350, capitalEmprunte: 83000, mensualiteCredit: 456,
      assuranceMensuelle: 25, mensualiteTotale: 481, coutTotalCredit: 43984, loyerAnnuelNet: 7980,
      rentabiliteBrute: 8.57, rentabiliteNette: 6.4, recettesMensuelles: 665, depensesMensuelles: 624,
      cashFlowMensuel: 42, cashFlowAnnuel: 498, verdictNiveau: 'neutre', assurancePnoAnnuelle: 200,
      levier3Titre: '', levier3Description: '',
    },
  },
  'grand-budget-toulouse-30-ans': {
    ville: 'toulouse',
    raw: {
      ...reference, prenom: 'Alexandre', villeProjet: 'Toulouse', dateRapport: '27 novembre 2026',
      prixBien: 1250000, apport: 150000, dureeAnnees: 30, tauxInteret: 3.9, tauxMensuel: 0.00325,
      interetsMois: 3575, capitalMois: 1613, loyerMensuel: 6900, taxeFonciere: 9800, chargesCoproMensuelles: 320,
      coutTotalAcquisition: 1250000, fraisNotaire: 93750, capitalEmprunte: 1100000, mensualiteCredit: 5188,
      assuranceMensuelle: 330, mensualiteTotale: 5518, coutTotalCredit: 886624, loyerAnnuelNet: 78660,
      rentabiliteBrute: 6.62, rentabiliteNette: 5.19, recettesMensuelles: 6555, depensesMensuelles: 6671,
      cashFlowMensuel: -116, cashFlowAnnuel: -1396, verdictNiveau: 'negatif_modere', assurancePnoAnnuelle: 200,
    },
  },
};

async function rendre(raw: DiagnosticPayloadRaw, ville: string | undefined, fichier: string) {
  const payload = normalizePayload(raw);
  const market = getMarketData(payload.villeProjet, ville ? CATALOGUE[ville] : null);
  const buf = await renderToBuffer(<DiagnosticDocument payload={payload} market={market} />);
  writeFileSync(fichier, buf);
  console.log(`PDF généré : ${Math.round(buf.byteLength / 1024)} Ko -> ${fichier}`);
}

async function main() {
  await rendre(reference, 'reims', 'test-diagnostic-render.pdf');
  if (process.argv[2] === 'tous') {
    const dossier = path.join(os.tmpdir(), 'diagnostic-cas');
    mkdirSync(dossier, { recursive: true });
    for (const [nom, cas] of Object.entries(CAS)) {
      await rendre(cas.raw, cas.ville, path.join(dossier, `${nom}.pdf`));
    }
    // Une couverture et une page Ville par ville du catalogue : photos et crédits
    for (const ville of ['amiens', 'epernay', 'nancy', 'troyes']) {
      const raw = { ...reference, villeProjet: CATALOGUE[ville].nom };
      await rendre(raw, ville, path.join(dossier, `ville-${ville}.pdf`));
    }
  }
}

main().catch((e) => {
  console.error('ERREUR:', e?.stack ?? e);
  process.exit(1);
});
