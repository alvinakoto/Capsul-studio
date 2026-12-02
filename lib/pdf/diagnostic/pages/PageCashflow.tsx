import React from 'react'
import { Page, View, Text } from '@react-pdf/renderer'
import { DIAG_IMPOT } from '@/lib/pdf/common/mentions'
import { C, s } from '../styles'
import { Chrome, Ligne, Mention, Phrase, Total, bloc } from '../composants'
import { Cascade } from '../graphiques'
import { eur, eurSigne } from '../format'
import type { Rapport } from '../rapport'

// « Chaque mois » : du loyer au cash-flow, puis le loyer d'équilibre comme repère.

export function PageCashflow({ r, num }: { r: Rapport; num: number }) {
  const { p } = r
  const cf = r.cashFlow
  const marge = p.loyerMensuel - r.loyerEquilibre

  return (
    <Page size="A4" style={s.page}>
      <Chrome section="Chaque mois" num={num} prenom={r.prenom} date={r.date} />
      <View style={[s.body, { paddingTop: 26 }]}>
        <Text style={s.titrePage}>Où va votre loyer, chaque mois</Text>
        <Text style={s.chapo}>Du loyer encaissé au cash-flow : chaque ligne de votre simulation, ramenée au mois.</Text>
        <Cascade marches={r.cascade} />

        <View style={{ marginTop: 26 }}>
          <Text style={s.rubrique}>Le détail</Text>
          {r.cascade
            .filter((m) => m.type !== 'resultat')
            .map((m) => (
              <Ligne
                key={m.libelle}
                label={m.type === 'depart' ? 'Loyer mensuel' : m.libelle}
                sous={m.detail}
                valeur={m.type === 'depart' ? eur(m.montant) : eurSigne(m.montant)}
              />
            ))}
          <Total label="Cash-flow mensuel" valeur={eurSigne(cf)} couleur={cf < 0 ? C.negRed : C.navy} />
          <Phrase style={[s.petit, { fontSize: 8.5 }]} morceaux={['Soit', bloc(eurSigne(Math.round(p.cashFlowAnnuel)), { fontWeight: 700, color: C.ink }), 'sur un an.']} />
        </View>

        <View style={[s.encadre, { alignItems: 'center', marginTop: 24 }]} wrap={false}>
          <View style={[s.encadreGauche, { width: 150 }]}>
            <Text style={s.etiquette}>{"Loyer d'équilibre"}</Text>
            <Text style={[s.encadreChiffre, { fontSize: 22 }]}>{eur(r.loyerEquilibre)}</Text>
          </View>
          <View style={{ flex: 1, paddingLeft: 18 }}>
            {cf < 0 ? (
              <Phrase
                style={[s.texte, { fontSize: 9 }]}
                morceaux={[
                  "C'est le loyer à partir duquel votre projet s'autofinance, avec les mêmes charges et le même crédit :",
                  'soit', bloc(eur(r.loyerEquilibre - p.loyerMensuel)), 'de plus que le loyer de votre simulation.',
                ]}
              />
            ) : marge > 0 ? (
              <Phrase
                style={[s.texte, { fontSize: 9 }]}
                morceaux={[
                  'Votre loyer peut descendre jusqu’à ce niveau avant que le projet ne vous coûte chaque mois : une marge de',
                  bloc(eur(marge)), 'par mois.',
                ]}
              />
            ) : (
              <Text style={[s.texte, { fontSize: 9 }]}>
                Votre loyer couvre tout juste vos dépenses : la moindre baisse ferait passer le cash-flow en négatif.
              </Text>
            )}
          </View>
        </View>
      </View>

      <View style={s.bas}>
        <Mention>{DIAG_IMPOT}</Mention>
      </View>
    </Page>
  )
}
