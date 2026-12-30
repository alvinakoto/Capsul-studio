import React from 'react'
import { Page, View, Text, StyleSheet } from '@react-pdf/renderer'
import { colors, sizes, common } from '../common/styles'
import { PdfBackground } from '../common/background'
import { FicheData } from '../types'
import { euros, pct, pageNum, taux } from '../helpers'
import { calculerDetailHonorairesCapsul } from '@/lib/calculs/communs'
import { libelleChargeImmeuble, titreExploitation } from '../common/immeuble'
import { Encart, encart } from '../common/Encart'
import {
  BILAN_EFFORT, BILAN_EXCEDENT, MENTION_AVANT_IMPOT_BANDEAU, MENTION_COURTE_DUREE, MENTION_IMPOT,
  MENTION_LOYERS, MENTION_VERIFICATION_COMPROMIS, mentionFinancement,
} from '../common/mentions'

const SCENARIO_LABELS: Record<string, string> = {
  lmnp_meuble:  'LMNP Meublé',
  colocation:   'Colocation',
  courte_duree: 'Location courte durée',
}

const s = StyleSheet.create({
  page: {
    ...common.page,
    paddingBottom: 32,
  },

  // ─── Hero navy ────────────────────────────────────────────────────────────
  // Marges resserrées (30 → 20/18) pour loger la ligne « avant impôt » et
  // l'encart « À savoir » en bas de page sans déborder (décembre 2026).
  hero: {
    position: 'relative',
    backgroundColor: colors.navy,
    paddingLeft: sizes.marginAccent,
    paddingRight: sizes.margin,
    paddingTop: 20,
    paddingBottom: 18,
  },
  heroOver: {
    fontSize: 6,
    fontWeight: 700,
    letterSpacing: 1.8,
    color: '#b6cbe0',
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 1,
    color: colors.white,
    marginBottom: 12,
    textTransform: 'uppercase',
  },
  heroKpis: {
    flexDirection: 'row',
  },
  heroKpi: {
    flex: 1,
    paddingRight: 20,
    marginRight: 20,
    borderRightWidth: 0.5,
    borderRightColor: '#2a4a6a',
    borderRightStyle: 'solid',
  },
  heroKpiLast: {
    flex: 1,
  },
  heroKpiLabel: {
    fontSize: 6,
    fontWeight: 600,
    letterSpacing: 1.4,
    color: '#b6cbe0',
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  heroKpiValue: {
    fontSize: 26,
    fontWeight: 900,
    color: colors.white,
    letterSpacing: -0.8,
    lineHeight: 1,
  },
  heroKpiValueGold: {
    fontSize: 26,
    fontWeight: 900,
    color: colors.gold,
    letterSpacing: -0.8,
    lineHeight: 1,
  },
  heroKpiUnit: {
    fontSize: 9,
    fontWeight: 300,
    color: '#5a7a9a',
  },
  // Mention « avant impôt » sous les chiffres : même bleu clair que les
  // libellés du bandeau, lisible sur le navy (contraste ≈ 8:1)
  heroNote: {
    fontSize: 6.5,
    fontWeight: 500,
    color: '#b6cbe0',
    marginTop: 10,
  },

  // ─── Corps ────────────────────────────────────────────────────────────────
  body: {
    paddingLeft: sizes.marginAccent,
    paddingRight: sizes.margin,
    paddingTop: 18,
    flex: 1,
    flexDirection: 'row',
    gap: 36,
  },
  col: {
    flex: 1,
  },
  // Titres de section plus serrés que common.secLabel sur cette page, la plus chargée
  secLabelSerre: {
    paddingBottom: 5,
    marginBottom: 6,
  },

  // ─── Tableau ──────────────────────────────────────────────────────────────
  // Lignes resserrées (8,5 → 5) : l'espacement gonflé en S9 pour combler le
  // vide du bas de page sert désormais à l'encart « À savoir ».
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 5,
    paddingBottom: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.rule,
    borderBottomStyle: 'solid',
  },
  tableRowTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 7,
    paddingBottom: 7,
    borderTopWidth: 1.2,
    borderTopColor: colors.navy,
    borderTopStyle: 'solid',
  },
  tableTd: {
    fontSize: 8,
    fontWeight: 300,
    color: colors.ink,
  },
  tableTdVal: {
    fontSize: 8,
    fontWeight: 700,
    color: colors.navy,
  },
  tableTdTotalK: {
    fontSize: 9.5,
    fontWeight: 700,
    color: colors.navy,
  },
  tableTdTotalV: {
    fontSize: 9.5,
    fontWeight: 900,
    color: colors.navy,
  },

  // ─── Cashflow block ───────────────────────────────────────────────────────
  cashBlock: {
    marginTop: 14,
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: colors.paper,
    borderLeftWidth: 2.5,
    borderLeftColor: colors.gold,
    borderLeftStyle: 'solid',
  },
  cashLabel: {
    fontSize: 5.5,
    fontWeight: 500,
    letterSpacing: 1.5,
    color: colors.muted,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  // 16pt (et non 22pt comme les KPI du bandeau) : à cette taille, « Effort de
  // X €/mois » tient sur une seule ligne dans la largeur de l'encart pour les
  // montants réalistes (jusqu'à 4 chiffres) — à 22pt le texte retombait à la
  // ligne, cf. retour Alvin.
  cashValuePos: {
    fontSize: 16,
    fontWeight: 900,
    color: '#246b3e',
    letterSpacing: -0.3,
    marginBottom: 5,
  },
  cashValueNeg: {
    fontSize: 16,
    fontWeight: 900,
    color: colors.negRed,
    letterSpacing: -0.3,
    marginBottom: 5,
  },
  cashNote: {
    fontSize: 7,
    fontWeight: 300,
    color: colors.muted,
    lineHeight: 1.6,
  },
  compareBox: {
    marginTop: 12,
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 9,
    paddingBottom: 9,
    borderWidth: 1.2,
    borderColor: colors.navy,
    borderStyle: 'solid',
    borderRadius: 4,
  },
  compareLabel: {
    fontSize: 5.5,
    fontWeight: 700,
    letterSpacing: 1.5,
    color: colors.goldDeep,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  compareTitle: {
    fontSize: 11,
    fontWeight: 900,
    color: colors.navy,
    marginBottom: 7,
  },
  compareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingTop: 4,
    paddingBottom: 4,
    borderTopWidth: 0.5,
    borderTopColor: colors.rule,
    borderTopStyle: 'solid',
  },
  compareKey: {
    fontSize: 8,
    fontWeight: 300,
    color: colors.ink,
  },
  compareVal: {
    fontSize: 11,
    fontWeight: 900,
    color: colors.navy,
  },
  financementGroup: {
    marginTop: 14,
  },

  // ─── Encart « À savoir », bas de page (textes : common/mentions.ts) ───────
  bande: {
    paddingLeft: sizes.marginAccent,
    paddingRight: sizes.margin,
    paddingTop: 8,
  },
  bandeColonnes: {
    flexDirection: 'row',
    gap: 16,
  },
  bandeColonne: {
    flex: 1,
  },
  bandeSuite: {
    marginTop: 4,
  },
  bandePied: {
    marginTop: 5,
    paddingTop: 5,
    borderTopWidth: 0.5,
    borderTopColor: colors.rule,
    borderTopStyle: 'solid',
  },
})

/** La courte durée apparaît-elle (scénario retenu, comparaison ou un lot) ? */
function afficheCourteDuree(data: FicheData): boolean {
  if (data.immeuble) {
    return data.immeuble.saisie.lots.some(
      (l) => l.exploitation?.type === 'courte_duree' || l.comparaison?.type === 'courte_duree',
    )
  }
  return data.project.scenario_type === 'courte_duree' || data.comparaison?.type === 'courte_duree'
}

interface Props {
  data: FicheData
  pageNumber: number
}

export default function PageScenario({ data, pageNumber }: Props) {
  const { project, scenarioResult } = data
  const sc = scenarioResult
  const footerLabel = [project.adresse, project.city].filter(Boolean).join(' · ')
  const scenarioLabel = SCENARIO_LABELS[project.scenario_type ?? 'lmnp_meuble'] ?? 'LMNP Meublé'
  // Immeuble détaillé : flux de l'immeuble (recettes des lots, charges communes, crédit)
  const immeuble = data.immeuble
  const nbLots = immeuble?.saisie.lots.length ?? 0

  const loyer = project.loyer_cible ?? 0
  const vacancePct = data.vacancePct
  const scenarioType = project.scenario_type ?? 'lmnp_meuble'
  // Colocation : loyer_cible est le loyer d'une chambre. Vacance et gestion se
  // calculent sur toutes les chambres, comme dans le moteur (même défaut de 3
  // chambres que la route) : sinon les lignes ne s'additionnent pas au cash-flow.
  const nbChambres = project.nb_chambres ?? 3
  const loyerMensuelBrut = scenarioType === 'colocation' ? loyer * nbChambres : loyer
  const revenusNetsMensuel = loyerMensuelBrut * (1 - vacancePct / 100)
  const fraisGestionPct = project.frais_gestion_pct ?? 7
  const fraisGestionMois = scenarioType !== 'courte_duree'
    ? Math.round(revenusNetsMensuel * (fraisGestionPct / 100))
    : 0
  const autresChargesMois = Math.round((project.autres_charges ?? 0) / 12)
  const cfeMois = Math.round((project.cfe ?? 300) / 12)
  const fluidesMois = (scenarioType === 'colocation' || scenarioType === 'courte_duree')
    ? Math.round(((project.electricite_eau ?? 0) + (project.internet ?? 0) + (project.chauffage ?? 0)) / 12)
    : 0
  const nuitsConservateur = project.nuits_conservateur ?? 16
  const nuitsOptimiste = project.nuits_optimiste ?? 22
  const revenusMensuelsBrutsCD = Math.round(loyer * nuitsConservateur)
  const conciergeriePct = project.concierge_pct ?? 20
  const conciergerieMois = scenarioType === 'courte_duree'
    ? Math.round(revenusMensuelsBrutsCD * (conciergeriePct / 100))
    : 0
  const cashflowOptimiste = scenarioType === 'courte_duree' && sc ? sc.cashflowOptimiste : null
  const chargesMois = sc ? Math.round(sc.chargesAnnuelles / 12) : null
  const mensualite = Math.round(data.mensualiteTotale)
  const cashflow = sc ? sc.cashflowMensuel : null
  const rentaBrute = sc ? sc.rentabiliteBrutePct : null
  const rentaNette = sc ? sc.rentabiliteNettePct : null

  const travaux = project.travaux ?? 0
  const mobilier = project.mobilier ?? 0
  const fraisNotaire = Math.round(project.prix_achat * (project.frais_notaire_pct / 100))
  const negociationEnvisagee = !!project.negociation_envisagee && !!project.prix_affiche_origine
  const estim = (flag: boolean | null | undefined) => (flag ? ' (estimation)' : '')
  const honorairesOverride = !!project.honoraires_override
  const detailHonoraires = calculerDetailHonorairesCapsul(project.prix_achat, travaux, project.frais_agence ?? undefined)
  const honoraires = honorairesOverride ? (project.honoraires_capsul ?? 0) : detailHonoraires.total
  const autresFrais = project.autres_frais ?? 0
  const budgetTotal = project.prix_achat + travaux + mobilier + fraisNotaire + honoraires + autresFrais
  const dureeAnnees = project.duree_annees ?? 20
  const avecAssurance = (project.taux_assurance_pct ?? 0) > 0
  // Achat comptant : pas de crédit, donc pas de mention de financement
  const comptant = data.capitalEmprunte <= 0
  const courteDuree = afficheCourteDuree(data)

  const lignesFlux: [string, string][] = immeuble
    ? immeuble.flux
      ? [
          [`Recettes nettes des ${nbLots} lots`, euros(immeuble.flux.recettesNettesLots)],
          ...immeuble.flux.charges.map((c): [string, string] => [libelleChargeImmeuble(c.cle, project), `− ${euros(c.montant)}`]),
          ['Mensualité crédit', `− ${euros(immeuble.flux.mensualite)}`],
        ]
      : []
    : ([
              // Prix par nuit et loyer par chambre dans le libellé : une ligne de moins
              // en courte durée, place gagnée pour l'encart « À savoir »
              scenarioType === 'courte_duree'
                ? [`Revenus bruts (${nuitsConservateur} nuits × ${euros(loyer)}/nuit)`, euros(revenusMensuelsBrutsCD)]
                : scenarioType === 'colocation'
                ? [`Loyers (${nbChambres} chambres × ${euros(loyer)})`, euros(loyerMensuelBrut)]
                : ['Loyer mensuel brut', euros(loyer)],
              scenarioType !== 'courte_duree' && vacancePct > 0
                ? [`Vacance locative (${vacancePct} %)`, `− ${euros(Math.round(loyerMensuelBrut * vacancePct / 100))}`]
                : null,
              scenarioType === 'courte_duree'
                ? [`Conciergerie (${conciergeriePct} %)`, `− ${euros(conciergerieMois)}`]
                : null,
              fraisGestionMois > 0
                ? [`Frais de gestion locative (${fraisGestionPct} %)`, `− ${euros(fraisGestionMois)}`]
                : null,
              [`Charges de copropriété${estim(project.charges_copro_estime)}`, `− ${euros(Math.round((project.charges_copro_annuelles ?? 0) / 12))}`],
              [`Taxe foncière${estim(project.taxe_fonciere_estime)}`, `− ${euros(Math.round((project.taxe_fonciere ?? 0) / 12))}`],
              [`Assurance PNO${estim(project.assurance_pno_estime)}`, `− ${euros(Math.round((project.assurance_pno ?? 0) / 12))}`],
              [`Frais de comptabilité${estim(project.frais_comptabilite_estime)}`, `− ${euros(Math.round((project.frais_comptabilite ?? 0) / 12))}`],
              [`CFE (exonérée 1ère année)${estim(project.cfe_estime)}`, `− ${euros(cfeMois)}`],
              fluidesMois > 0
                ? ['Charges locatives (élec/eau/internet/chauffage)', `− ${euros(fluidesMois)}`]
                : null,
              autresChargesMois > 0
                ? [`Autres charges${estim(project.autres_charges_estime)}`, `− ${euros(autresChargesMois)}`]
                : null,
              ['Mensualité crédit', `− ${euros(mensualite)}`],
      ].filter(Boolean) as [string, string][])

  return (
    <Page size="A4" style={s.page}>
      <View style={common.accentBar} />

      {/* Header */}
      <View style={common.header}>
        <Text style={common.headerLogo}>CAPSUL</Text>
        <View style={common.headerRight}>
          <Text style={common.eyebrow}>Scénario d'investissement</Text>
          <Text style={common.pageNum}>{pageNum(pageNumber)}</Text>
        </View>
      </View>

      {/* Hero */}
      <View style={s.hero}>
        <PdfBackground variant="bande" leger={data.allegee} />
        <Text style={s.heroOver}>{immeuble ? 'Exploitation retenue' : 'Scénario retenu'}</Text>
        <Text style={s.heroTitle}>{immeuble ? `Immeuble de ${nbLots} lots · ${titreExploitation(immeuble.saisie)}` : scenarioLabel}</Text>
        <View style={s.heroKpis}>
          <View style={s.heroKpi}>
            <Text style={s.heroKpiLabel}>Cash-flow mensuel</Text>
            <Text style={cashflow !== null && cashflow >= 0 ? s.heroKpiValueGold : s.heroKpiValue}>
              {cashflow !== null ? (cashflow >= 0 ? '+' : '') + euros(Math.round(cashflow), false) : '—'}
              <Text style={s.heroKpiUnit}> €/mois</Text>
            </Text>
          </View>
          <View style={s.heroKpi}>
            <Text style={s.heroKpiLabel}>Rentabilité brute</Text>
            <Text style={s.heroKpiValue}>{rentaBrute !== null ? pct(rentaBrute, 1) : '—'}</Text>
          </View>
          <View style={s.heroKpiLast}>
            <Text style={s.heroKpiLabel}>Rentabilité nette</Text>
            <Text style={s.heroKpiValue}>{rentaNette !== null ? pct(rentaNette, 1) : '—'}</Text>
          </View>
        </View>
        <Text style={s.heroNote}>{MENTION_AVANT_IMPOT_BANDEAU}</Text>
      </View>

      {/* Corps */}
      <View style={s.body}>

        {/* Flux mensuels */}
        <View style={s.col}>
          <Text style={[common.secLabel, s.secLabelSerre]}>Flux mensuels</Text>
          <View style={{ marginTop: 6 }}>
            {(lignesFlux).map(([k, v], i) => (
              <View key={i} style={s.tableRow}>
                <Text style={s.tableTd}>{k}</Text>
                <Text style={s.tableTdVal}>{v}</Text>
              </View>
            ))}
            <View style={s.tableRowTotal}>
              <Text style={s.tableTdTotalK}>Cash-flow mensuel</Text>
              <Text style={s.tableTdTotalV}>
                {cashflow !== null ? (cashflow >= 0 ? '+ ' : '− ') + euros(Math.abs(Math.round(cashflow))) : '—'}
              </Text>
            </View>
          </View>
          {immeuble ? (
            <Text style={[s.cashNote, { marginTop: 6 }]}>
              {immeuble.flux
                ? 'Détail des recettes lot par lot en page précédente.'
                : 'Certains lots restent à chiffrer dans le simulateur : les flux s\'afficheront ensuite.'}
            </Text>
          ) : scenarioType === 'courte_duree' && (
            <Text style={[s.cashNote, { marginTop: 6 }]}>
              Le prix par nuit correspond au tarif brut, hors commission ; celle-ci est bien déduite dans le calcul ci-dessus.
            </Text>
          )}

          <View style={s.financementGroup}>
          <Text style={[common.secLabel, s.secLabelSerre]}>Plan de financement</Text>
          <View style={{ marginTop: 6 }}>
            {[
              ['Apport personnel', euros(project.apport ?? 0)],
              ['Capital emprunté', euros(Math.round(data.capitalEmprunte))],
              // Taux et durée sur une ligne : place gagnée pour l'encart « À savoir »
              [`Taux d'intérêt sur ${dureeAnnees} ans${estim(project.taux_interet_estime)}`, taux(project.taux_interet_pct ?? 0)],
            ].map(([k, v], i) => (
              <View key={i} style={s.tableRow}>
                <Text style={s.tableTd}>{k}</Text>
                <Text style={s.tableTdVal}>{v}</Text>
              </View>
            ))}
            <View style={s.tableRowTotal}>
              <Text style={s.tableTdTotalK}>{avecAssurance ? 'Mensualité totale (assurance comprise)' : 'Mensualité totale'}</Text>
              <Text style={s.tableTdTotalV}>{euros(mensualite)}</Text>
            </View>
          </View>
          </View>
        </View>

        {/* Structure & bilan */}
        <View style={s.col}>
          <Text style={[common.secLabel, s.secLabelSerre]}>Structure du projet</Text>
          <View style={{ marginTop: 6 }}>
            {negociationEnvisagee && (
              <View style={s.tableRow}>
                <Text style={s.tableTd}>Prix affiché (FAI)</Text>
                <Text style={[s.tableTdVal, { color: colors.muted, textDecoration: 'line-through' }]}>
                  {euros(project.prix_affiche_origine)}
                </Text>
              </View>
            )}
            <View style={s.tableRow}>
              <Text style={s.tableTd}>
                {negociationEnvisagee ? 'Prix négocié envisagé' : "Prix d'achat FAI"}
              </Text>
              <Text style={s.tableTdVal}>{euros(project.prix_achat)}</Text>
            </View>
            {([
              [`Travaux de rénovation${estim(project.travaux_estime)}`, euros(travaux)],
              ['Ameublement & équipement', euros(mobilier)],
              [`Frais de notaire (${project.frais_notaire_pct} %${project.frais_notaire_estime ? ', estimation' : ''})`, euros(fraisNotaire)],
              honorairesOverride
                ? ['Honoraires Capsul', euros(Math.round(honoraires))]
                : [`Honoraires sur acquisition (${detailHonoraires.planchAchatActif ? 'min. 8 280 €' : '8,28 %'})`, euros(detailHonoraires.achat)],
              !honorairesOverride && travaux > 0
                ? ['Honoraires sur travaux (6 %)', euros(detailHonoraires.travaux)]
                : null,
              // Compté dans l'investissement total : la ligne doit apparaître pour que le tableau s'additionne
              autresFrais > 0 ? ['Autres frais', euros(autresFrais)] : null,
            ].filter(Boolean) as [string, string][]).map(([k, v], i) => (
              <View key={i} style={s.tableRow}>
                <Text style={s.tableTd}>{k}</Text>
                <Text style={s.tableTdVal}>{v}</Text>
              </View>
            ))}
            <View style={s.tableRowTotal}>
              <Text style={s.tableTdTotalK}>Investissement total</Text>
              <Text style={s.tableTdTotalV}>{euros(Math.round(budgetTotal))}</Text>
            </View>
          </View>

          <View style={s.cashBlock}>
            <Text style={s.cashLabel}>Bilan mensuel</Text>
            {cashflow !== null ? (
              <>
                <Text style={cashflow >= 0 ? s.cashValuePos : s.cashValueNeg}>
                  {cashflow >= 0 ? 'Autofinancé' : `Effort de ${euros(Math.abs(Math.round(cashflow)))}/mois`}
                </Text>
                <Text style={s.cashNote}>{cashflow >= 0 ? BILAN_EXCEDENT : BILAN_EFFORT}</Text>
                {immeuble && sc?.cashflowOptimiste !== undefined && (
                  <Text style={[s.cashNote, { marginTop: 4 }]}>
                    {`Courte durée, hypothèse optimiste : cash-flow de ${sc.cashflowOptimiste >= 0 ? '+' : '− '}${euros(Math.abs(Math.round(sc.cashflowOptimiste)))}/mois`}
                  </Text>
                )}
                {cashflowOptimiste !== null && (
                  <Text style={[s.cashNote, { marginTop: 4 }]}>
                    {`Scénario optimiste (${nuitsOptimiste} nuits/mois) : cash-flow de ${cashflowOptimiste >= 0 ? '+' : '− '}${euros(Math.abs(Math.round(cashflowOptimiste)))}/mois`}
                  </Text>
                )}
              </>
            ) : (
              <Text style={s.cashNote}>Renseignez un scénario pour calculer le cash-flow.</Text>
            )}
          </View>

          {/* Second scénario : encart dédié */}
          {data.comparaison && (
            <View style={s.compareBox}>
              <Text style={s.compareLabel}>Second scénario, à titre de comparaison</Text>
              <Text style={s.compareTitle}>
                {SCENARIO_LABELS[data.comparaison.type] ?? data.comparaison.type}
              </Text>
              <View style={s.compareRow}>
                <Text style={s.compareKey}>Cash-flow mensuel</Text>
                <Text style={s.compareVal}>
                  {(data.comparaison.cashflowMensuel >= 0 ? '+ ' : '− ') + euros(Math.abs(Math.round(data.comparaison.cashflowMensuel)))}
                </Text>
              </View>
              <View style={s.compareRow}>
                <Text style={s.compareKey}>Rentabilité brute</Text>
                <Text style={s.compareVal}>{pct(data.comparaison.rentabiliteBrutePct, 1)}</Text>
              </View>
            </View>
          )}
        </View>

      </View>

      {/* À savoir : mentions de protection, en bas de page (textes : common/mentions.ts) */}
      <View style={s.bande}>
        <Encart titre="À savoir sur ces chiffres">
          <View style={s.bandeColonnes}>
            <Text style={[encart.texte, s.bandeColonne]}>
              <Text style={encart.fort}>Loyers. </Text>
              {MENTION_LOYERS}
            </Text>
            {!comptant && (
              <Text style={[encart.texte, s.bandeColonne]}>
                <Text style={encart.fort}>Financement. </Text>
                {mentionFinancement(taux(project.taux_interet_pct ?? 0), dureeAnnees, !!project.taux_interet_estime)}
              </Text>
            )}
          </View>
          {courteDuree && (
            <Text style={[encart.texte, s.bandeSuite]}>
              <Text style={encart.fort}>{`${MENTION_COURTE_DUREE.tete} : `}</Text>
              {MENTION_COURTE_DUREE.texte}
            </Text>
          )}
          <View style={s.bandePied}>
            <Text style={encart.texte}>
              <Text style={encart.fort}>{MENTION_VERIFICATION_COMPROMIS}</Text>
              {` ${MENTION_IMPOT}`}
            </Text>
          </View>
        </Encart>
      </View>

      {/* Footer */}
      <View style={common.footer}>
        <Text style={common.footerL}>{footerLabel} · Préparé par {data.chargeNom}</Text>
        <Text style={common.footerR}>Capsul France</Text>
      </View>
    </Page>
  )
}