import React from 'react'
import { Page, View, Text } from '@react-pdf/renderer'
import { PdfBackground } from '@/lib/pdf/common/background'
import { DIAG_AUTOMATIQUE, DIAG_VERDICT } from '@/lib/pdf/common/mentions'
import { classifyEcart } from '../marketData'
import { C, s } from '../styles'
import { BarresHorizontales, Chrome, Ligne, Mention, Phrase, bloc, type Morceau } from '../composants'
import { eur, fmtInt, fmtPct, pct } from '../format'
import type { EntreeSommaire, Rapport } from '../rapport'

// « L'essentiel » : le verdict en une phrase, ce qu'il veut dire, les hypothèses
// saisies et le sommaire. Tout le rapport tient sur cette page.

export function PageSynthese({ r, num, sommaire }: { r: Rapport; num: number; sommaire: EntreeSommaire[] }) {
  const { p, market } = r
  const cf = r.cashFlow

  // Ce que cela veut dire (montants de la cascade : ils s'additionnent au cash-flow)
  let explication: Morceau[]
  if (p.loyerMensuel <= 0) {
    explication = [
      "Aucun loyer n'a été indiqué dans le simulateur : les charges et la mensualité,",
      bloc(`${eur(-cf)},`),
      'reposent entièrement sur votre épargne. Refaites la simulation avec le loyer visé pour obtenir des chiffres parlants.',
    ]
  } else {
    const sorties: Morceau[] = r.avecCredit
      ? ['la mensualité de crédit,', bloc(`${eur(r.mensualiteAffichee)},`), 'et les charges,', bloc(`${eur(r.chargesAffichees)}.`)]
      : ['les charges,', bloc(`${eur(r.chargesAffichees)}.`)]
    explication = cf < 0
      ? ['Chaque mois, le loyer net de vacance,', bloc(`${eur(r.loyerNet)},`), 'ne couvre pas', ...sorties, 'Il manque', bloc(eur(-cf)), 'à apporter de votre poche.']
      : ['Chaque mois, le loyer net de vacance,', bloc(`${eur(r.loyerNet)},`), 'couvre', ...sorties, 'Il vous reste', bloc(eur(cf)), 'par mois.']
  }

  const capital = r.avecCredit && p.capitalMois > 0
  const barres = [
    cf < 0
      ? { label: 'Votre effort mensuel', valeur: -cf, couleur: C.negRed, texte: eur(-cf) }
      : { label: 'Votre excédent mensuel', valeur: cf, couleur: C.posGreen, texte: eur(cf) },
    ...(capital ? [{ label: 'Capital remboursé (1er mois)', valeur: p.capitalMois, couleur: C.navy, texte: eur(p.capitalMois) }] : []),
  ]

  const ecart = classifyEcart(p.rentabiliteBrute, market.marcheRdtBrut).classe
  const position = ecart === 'superieur' ? 'au-dessus de' : ecart === 'inferieur' ? 'en dessous de' : 'dans'
  const reference = market.villeConnue && market.villeNom ? `la moyenne observée à ${market.villeNom},` : 'la moyenne nationale,'

  const hypotheses: [string, string][] = [
    ['Prix du bien', eur(p.prixBien)],
    ...(r.travaux > 0 ? ([['Travaux', eur(r.travaux)]] as [string, string][]) : []),
    ['Apport personnel', eur(p.apport)],
    ['Loyer mensuel', p.loyerMensuel > 0 ? eur(p.loyerMensuel) : 'Non renseigné'],
    ['Crédit', r.avecCredit ? `${fmtInt(p.dureeAnnees)} ans à ${fmtPct(p.tauxInteret)} %` : 'Achat comptant'],
    ['Taxe foncière', `${eur(p.taxeFonciere)} par an`],
    ['Charges de copropriété', `${eur(p.chargesCoproMensuelles)} par mois`],
  ]

  return (
    <Page size="A4" style={s.page}>
      <Chrome section="L'essentiel" num={num} prenom={r.prenom} date={r.date} />

      <View style={s.band}>
        <PdfBackground variant="bande" />
        <Text style={s.bandEyebrow}>{"Ce qu'il faut retenir"}</Text>
        <Phrase
          morceaux={[...r.verdict.debut, bloc(r.verdict.chiffre, { color: C.gold }), r.verdict.fin]}
          style={{ fontSize: 22, fontWeight: 900, color: C.white, letterSpacing: -0.4, lineHeight: 1.2 }}
          mb={10}
        />
        <Text style={{ fontSize: 7.5, color: C.bleu, lineHeight: 1.45, maxWidth: 420 }}>{DIAG_VERDICT}</Text>
      </View>

      <View style={[s.body, { flexDirection: 'row', paddingTop: 24 }]}>
        <View style={{ width: 290, marginRight: 28 }}>
          <Text style={s.rubrique}>Ce que cela veut dire</Text>
          <Phrase style={s.texte} morceaux={explication} mb={10} />
          <BarresHorizontales lignes={barres} />
          {capital ? (
            <Phrase
              style={s.texte}
              mb={10}
              morceaux={
                cf < 0
                  ? ["Cet effort n'est pas perdu : dès le premier mois, votre mensualité rembourse", bloc(eur(p.capitalMois)), 'de capital. Chaque mois, la part du bien qui vous appartient augmente.']
                  : ['En plus, votre mensualité rembourse', bloc(eur(p.capitalMois)), 'de capital dès le premier mois : la part du bien qui vous appartient augmente chaque mois.']
              }
            />
          ) : null}
          <Phrase
            style={s.texte}
            morceaux={['Avec', bloc(pct(p.rentabiliteBrute)), 'de rentabilité brute, votre projet se situe', position, reference, bloc(`${pct(market.marcheRdtBrut)}.`)]}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.rubrique}>Vos hypothèses</Text>
          {hypotheses.map(([label, valeur]) => (
            <Ligne key={label} label={label} valeur={valeur} />
          ))}
          <Text style={[s.petit, { marginTop: 8 }]}>
            {`Saisies sur notre simulateur le ${r.date}. Frais de notaire estimés à ${eur(p.fraisNotaire)}.`}
          </Text>
        </View>
      </View>

      <View style={[s.body, { paddingTop: 30 }]} wrap={false}>
        <Text style={s.rubrique}>Dans ce rapport</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {sommaire.map((e) => (
            <View key={e.num} style={{ width: '50%', flexDirection: 'row', paddingTop: 9, paddingBottom: 9, paddingRight: 16 }}>
              <View style={{ width: 32 }}>
                <View style={{ width: 14, height: 1.5, backgroundColor: C.orBarre, marginBottom: 4, marginTop: 2 }} />
                <Text style={{ fontSize: 11, fontWeight: 900, color: C.navy }}>{String(e.num).padStart(2, '0')}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 10, fontWeight: 700, color: C.navy, marginTop: 4 }}>{e.titre}</Text>
                <Text style={{ fontSize: 8, color: C.muted, marginTop: 2, lineHeight: 1.4 }}>{e.desc}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={s.bas}>
        <Mention>{DIAG_AUTOMATIQUE}</Mention>
      </View>
    </Page>
  )
}
