import type { DiagnosticPayload, MarketData } from './types'
import {
  amortissement,
  anneeDuRapport,
  cascadeMensuelle,
  coutTotalProjet,
  dateLisible,
  loyerEquilibre,
  prenomAffiche,
  projectionCredit,
  realisationsProches,
  titreVerdict,
} from './calculations'

/** Entrée du sommaire de la page « L'essentiel ». */
export interface EntreeSommaire {
  num: number
  titre: string
  desc: string
}

const COMPTE_PISTES = ['', 'Une piste', 'Deux pistes', 'Trois pistes']

/**
 * Tout ce que les pages affichent, calculé une seule fois. Les montants du mois
 * viennent de la cascade : les phrases et les tableaux s'additionnent donc
 * exactement au cash-flow du simulateur.
 */
export function preparerRapport(p: DiagnosticPayload, market: MarketData) {
  const credit = amortissement(p)
  const cascade = cascadeMensuelle(p)
  const retrait = (libelle: string) => -(cascade.find((m) => m.libelle === libelle)?.montant ?? 0)

  const pistes = [
    { titre: p.levier1Titre, texte: p.levier1Description },
    { titre: p.levier2Titre, texte: p.levier2Description },
    { titre: p.levier3Titre, texte: p.levier3Description },
  ].filter((x) => x.titre?.trim() && x.texte?.trim())

  return {
    p,
    market,
    prenom: prenomAffiche(p),
    date: dateLisible(p),
    verdict: titreVerdict(p),
    cashFlow: Math.round(p.cashFlowMensuel),
    loyerNet: Math.round(p.loyerMensuel) - retrait('Vacance locative'),
    mensualiteAffichee: retrait('Mensualité de crédit'),
    chargesAffichees: retrait('Charges de copropriété') + retrait('Taxe foncière') + retrait('Assurance PNO'),
    cascade,
    loyerEquilibre: loyerEquilibre(p),
    credit,
    avecCredit: credit.length > 0,
    projection: credit.length > 0 ? projectionCredit(p, credit) : null,
    anneeFin: anneeDuRapport(p) + credit.length,
    coutTotal: coutTotalProjet(p),
    travaux: Math.max(0, p.coutTotalAcquisition - p.prixBien),
    realisations: realisationsProches(coutTotalProjet(p), market.villeConnue ? market.villeNom ?? null : null),
    pistes,
    comptePistes: COMPTE_PISTES[pistes.length] ?? 'Trois pistes',
  }
}

export type Rapport = ReturnType<typeof preparerRapport>
