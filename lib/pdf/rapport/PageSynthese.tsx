import React from 'react'
import { Page, View, Text, StyleSheet } from '@react-pdf/renderer'
import { colors, sizes, common } from '../common/styles'
import { euros, pct } from '../helpers'
import type { RapportData } from '../types'
import { calculerDetailHonorairesCapsul } from '@/lib/calculs/communs'
import { titreExploitation } from '../common/immeuble'
import { Encart, encart } from '../common/Encart'
import {
  MENTION_COURTE_DUREE, MENTION_IMPOT, MENTION_LOYERS, MENTION_VERIFICATION_COMPROMIS, mentionFinancement,
} from '../common/mentions'

const SCENARIO_LABELS: Record<string, string> = {
  lmnp_meuble:  'LMNP Meublé',
  colocation:   'Colocation',
  courte_duree: 'Courte durée',
}

const s = StyleSheet.create({
  page:      { ...common.page, paddingBottom: 40 },
  body:      { paddingHorizontal: sizes.marginAccent, paddingTop: 22, flexDirection: 'row', gap: 28, flex: 1 },
  col:       { flex: 1 },
  divider:   { width: 0.5, backgroundColor: colors.rule },

  titleBar: {
    paddingHorizontal: sizes.marginAccent,
    paddingVertical: 15,
    borderBottom: `0.5pt solid ${colors.rule}`,
    backgroundColor: colors.paper,
  },
  projectName: { fontSize: 16, fontWeight: 700, color: colors.navy, letterSpacing: -0.3 },
  projectSub:  { fontSize: 8.5, color: colors.muted, marginTop: 3, fontWeight: 300 },

  secLabel: {
    fontSize: 7.5,
    fontWeight: 700,
    letterSpacing: 1.5,
    color: colors.navy,
    textTransform: 'uppercase',
    paddingBottom: 7,
    borderBottom: `1pt solid ${colors.navy}`,
    marginBottom: 10,
    marginTop: 18,
  },
  secLabelFirst: { marginTop: 0 },

  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5.5,
    borderBottom: `0.5pt solid ${colors.rule}`,
  },
  rowBold: { backgroundColor: colors.paper },
  rowLabel:      { fontSize: 8.5, color: colors.ink, fontWeight: 300, flex: 1 },
  rowLabelBold:  { fontSize: 8.5, color: colors.ink, fontWeight: 600 },
  rowLabelMuted: { fontSize: 8.5, color: colors.muted, fontWeight: 300, fontStyle: 'italic' },
  rowValue:      { fontSize: 8.5, fontWeight: 600, color: colors.ink, textAlign: 'right' },
  rowValueGreen: { fontSize: 9.5, fontWeight: 700, color: colors.posGreen, textAlign: 'right' },
  rowValueRed:   { fontSize: 9.5, fontWeight: 700, color: colors.negRed,   textAlign: 'right' },
  rowValueMuted: { fontSize: 8.5, fontWeight: 300, color: colors.muted,    textAlign: 'right', fontStyle: 'italic' },

  // Mentions de protection (textes : common/mentions.ts). Lignes resserrées
  // (6,5 → 5,5) et note « Négociation envisagée » retirée (redondante avec
  // « Prix négocié envisagé ») pour loger les encarts sans déborder.
  encartColonne: { marginTop: 12 },
  bande: { paddingHorizontal: sizes.marginAccent, paddingTop: 12 },
})

interface RowProps {
  label: string
  value: string
  bold?: boolean
  muted?: boolean
  color?: 'green' | 'red'
}

function Row({ label, value, bold, muted, color }: RowProps) {
  const valueStyle =
    color === 'green' ? s.rowValueGreen :
    color === 'red'   ? s.rowValueRed   :
    muted             ? s.rowValueMuted  : s.rowValue

  const labelStyle = bold ? s.rowLabelBold : muted ? s.rowLabelMuted : s.rowLabel

  return (
    <View style={[s.row, bold ? s.rowBold : {}]}>
      <Text style={labelStyle}>{label}</Text>
      <Text style={valueStyle}>{value}</Text>
    </View>
  )
}

export default function PageSynthese({ data }: { data: RapportData }) {
  const {
    project, chargeNom, scenarioType, loyer, isComptant,
    prixProjetTotal, fraisNotaireEuros, honorairesCapsul,
    capitalEmprunte, mensualiteCredit, assuranceMensuelle, mensualiteTotale,
    coutTotalInterets, scenarioResult,
  } = data

  // Immeuble détaillé : totaux de l'immeuble, gestion et conciergerie additionnées sur les lots
  const immeuble = data.immeuble
  const lotsCalcules = immeuble?.resultats?.lots ?? []
  const scenarioLabel = immeuble
    ? `immeuble de ${immeuble.saisie.lots.length} lots, ${titreExploitation(immeuble.saisie)}`
    : SCENARIO_LABELS[scenarioType] ?? scenarioType
  const footerLabel = [project.adresse, project.city].filter(Boolean).join(' · ')
  const fraisGestionPct = project.frais_gestion_pct ?? 7
  const fraisGestionAnnuel = immeuble
    ? lotsCalcules.reduce((n, l) => n + l.detail.gestion, 0)
    : scenarioType !== 'courte_duree' && scenarioResult
      ? Math.round(scenarioResult.revenusAnnuelsNets * (fraisGestionPct / 100))
      : 0
  const cfeAnnuel = project.cfe ?? 300
  const conciergeriePct = project.concierge_pct ?? 20
  const conciergerieAnnuel = immeuble
    ? lotsCalcules.reduce((n, l) => n + l.detail.conciergerie, 0)
    : scenarioType === 'courte_duree' && scenarioResult
      ? Math.round(scenarioResult.revenusAnnuelsBruts * (conciergeriePct / 100))
      : 0
  const nuitsOptimiste = project.nuits_optimiste ?? 22
  const cashflowOptimiste = (immeuble || scenarioType === 'courte_duree') && scenarioResult?.cashflowOptimiste !== undefined
    ? scenarioResult.cashflowOptimiste
    : null
  const negociationEnvisagee = !!project.negociation_envisagee && !!project.prix_affiche_origine
  const autresFrais = project.autres_frais ?? 0
  const honorairesOverride = !!project.honoraires_override
  const detailHonoraires = calculerDetailHonorairesCapsul(project.prix_achat, project.travaux ?? 0, project.frais_agence ?? undefined)
  // Courte durée : scénario retenu, ou un lot de l'immeuble (retenu ou comparé)
  const courteDuree = immeuble
    ? immeuble.saisie.lots.some((l) => l.exploitation?.type === 'courte_duree' || l.comparaison?.type === 'courte_duree')
    : scenarioType === 'courte_duree'

  return (
    <Page size="A4" style={s.page}>
      <View style={common.accentBar} />

      <View style={common.header}>
        <Text style={common.headerLogo}>CAPSUL</Text>
        <View style={common.headerRight}>
          <Text style={common.eyebrow}>Rapport analytique</Text>
          <Text style={common.pageNum}>01</Text>
        </View>
      </View>

      <View style={s.titleBar}>
        <Text style={s.projectName}>{project.name}</Text>
        <Text style={s.projectSub}>
          {[immeuble ? 'Immeuble' : project.type_bien, immeuble ? `${immeuble.saisie.lots.length} lots` : null,
            project.surface_m2 ? `${project.surface_m2} m²` : null, project.city]
            .filter(Boolean).join(' · ')}
        </Text>
      </View>

      <View style={s.body}>

        {/* Colonne gauche — Prix projet + Financement */}
        <View style={s.col}>
          <Text style={[s.secLabel, s.secLabelFirst]}>Composition du projet</Text>
          {negociationEnvisagee && (
            <Row label="Prix affiché (FAI)" value={euros(project.prix_affiche_origine)} muted />
          )}
          <Row
            label={negociationEnvisagee ? 'Prix négocié envisagé' : "Prix d'achat"}
            value={euros(project.prix_achat)}
          />
          <Row
            label={`Frais de notaire (${project.frais_notaire_pct} %${project.frais_notaire_estime ? ', estimation' : ''})`}
            value={euros(fraisNotaireEuros)}
          />
          {(project.travaux ?? 0) > 0 &&
            <Row label={`Travaux${project.travaux_estime ? ' (estimation)' : ''}`} value={euros(project.travaux)} />}
          {(project.mobilier ?? 0) > 0 && <Row label="Ameublement" value={euros(project.mobilier)} />}
          {honorairesOverride
            ? honorairesCapsul > 0 && <Row label="Honoraires Capsul" value={euros(honorairesCapsul)} />
            : <>
                <Row
                  label={`Honoraires sur acquisition (${detailHonoraires.planchAchatActif ? 'min. 8 280 €' : '8,28 %'})`}
                  value={euros(detailHonoraires.achat)}
                />
                {detailHonoraires.travaux > 0 &&
                  <Row label="Honoraires sur travaux (6 %)" value={euros(detailHonoraires.travaux)} />}
              </>
          }
          {autresFrais > 0 && <Row label="Autres frais" value={euros(autresFrais)} />}
          <Row label="Prix projet total" value={euros(prixProjetTotal)} bold />

          <Text style={s.secLabel}>Plan de financement</Text>
          <Row label="Apport personnel" value={euros(project.apport ?? 0)} />
          {isComptant ? (
            <Row label="Mode d'acquisition" value="Achat comptant" bold />
          ) : (
            <>
              <Row label="Capital emprunté" value={euros(capitalEmprunte)} />
              <Row label="Durée du crédit" value={`${project.duree_annees ?? 20} ans`} />
              <Row label={`Taux d'intérêt${project.taux_interet_estime ? ' (estimation)' : ''}`} value={pct(project.taux_interet_pct ?? 0)} />
              {(project.taux_assurance_pct ?? 0) > 0 &&
                <Row label={`Taux assurance${project.taux_assurance_estime ? ' (estimation)' : ''}`} value={pct(project.taux_assurance_pct)} />}
              <Row label="Mensualité crédit" value={euros(mensualiteCredit)} />
              {assuranceMensuelle > 0 && <Row label="Assurance mensuelle" value={euros(assuranceMensuelle)} />}
              <Row label="Mensualité totale" value={euros(mensualiteTotale)} bold />
              <Row label="Coût total des intérêts" value={euros(coutTotalInterets)} muted />
              <Encart titre="Financement" style={s.encartColonne}>
                <Text style={encart.texte}>
                  {mentionFinancement(pct(project.taux_interet_pct ?? 0), project.duree_annees ?? 20, !!project.taux_interet_estime)}
                </Text>
              </Encart>
            </>
          )}
        </View>

        <View style={s.divider} />

        {/* Colonne droite : scénario retenu */}
        <View style={s.col}>
          <Text style={[s.secLabel, s.secLabelFirst]}>Scénario retenu : {scenarioLabel}</Text>

          {scenarioResult ? (
            <>
              {!immeuble && loyer > 0 && (
                <Row
                  label={scenarioType === 'colocation' ? 'Loyer / chambre' : scenarioType === 'courte_duree' ? 'Prix par nuit' : 'Loyer mensuel brut'}
                  value={euros(loyer)}
                />
              )}
              <Row label="Revenus annuels bruts" value={euros(scenarioResult.revenusAnnuelsBruts)} />
              {conciergerieAnnuel > 0 &&
                <Row label={immeuble ? 'dont conciergerie' : `dont conciergerie (${conciergeriePct} %)`} value={euros(conciergerieAnnuel) + ' /an'} muted />}
              {!immeuble && scenarioType === 'courte_duree' && (
                <Text style={{ fontSize: 6, color: colors.muted, fontStyle: 'italic', marginTop: -2, marginBottom: 4 }}>
                  Le prix par nuit est le tarif brut à la nuitée, hors commission ; celle-ci est bien déduite ci-dessus.
                </Text>
              )}
              <Row label="Revenus nets perçus" value={euros(scenarioResult.revenusAnnuelsNets)} />
              <Row label="Charges annuelles" value={euros(scenarioResult.chargesAnnuelles)} />
              {fraisGestionAnnuel > 0 &&
                <Row label={immeuble ? 'dont frais de gestion des lots' : `dont frais de gestion (${fraisGestionPct} %)`} value={euros(fraisGestionAnnuel) + ' /an'} muted />}
              <Row label={`dont CFE (exonérée 1ère année)${project.cfe_estime ? ', estimation' : ''}`} value={euros(cfeAnnuel) + ' /an'} muted />
              <Row label="Mensualité totale" value={euros(mensualiteTotale)} />
              <Row
                label="Cash-flow mensuel (avant impôt)"
                value={euros(scenarioResult.cashflowMensuel) + ' /mois'}
                bold
                color={scenarioResult.cashflowMensuel >= 0 ? 'green' : 'red'}
              />
              {cashflowOptimiste !== null && (
                <Row
                  label={immeuble ? 'Courte durée, hypothèse optimiste' : `Scénario optimiste (${nuitsOptimiste} nuits/mois)`}
                  value={euros(cashflowOptimiste) + ' /mois'}
                  muted
                />
              )}
              <Row label="Rentabilité brute" value={pct(scenarioResult.rentabiliteBrutePct, 1)} />
              <Row label="Rentabilité nette (avant impôt)" value={pct(scenarioResult.rentabiliteNettePct, 1)} />
              <Encart titre="Loyers estimés" style={s.encartColonne}>
                <Text style={encart.texte}>{MENTION_LOYERS}</Text>
                {courteDuree && (
                  <Text style={[encart.texte, { marginTop: 4 }]}>
                    <Text style={encart.fort}>{`${MENTION_COURTE_DUREE.tete} : `}</Text>
                    {MENTION_COURTE_DUREE.texte}
                  </Text>
                )}
              </Encart>
            </>
          ) : (
            <Text style={{ fontSize: 7, color: colors.muted, fontStyle: 'italic' }}>
              Aucun scénario calculé. Relancez une simulation depuis la page projet.
            </Text>
          )}
        </View>
      </View>

      {/* À savoir, en bas de page : vérification avant compromis et impôt */}
      <View style={s.bande}>
        <Encart titre="À savoir">
          <Text style={encart.texte}>
            <Text style={encart.fort}>{MENTION_VERIFICATION_COMPROMIS}</Text>
            {` ${MENTION_IMPOT}`}
          </Text>
        </Encart>
      </View>

      <View style={common.footer}>
        <Text style={common.footerL}>{footerLabel} · Rapport préparé par {chargeNom}</Text>
        <Text style={common.footerR}>capsul-france.com</Text>
      </View>
    </Page>
  )
}
