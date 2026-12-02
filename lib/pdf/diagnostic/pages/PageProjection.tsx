import React from 'react'
import { Page, View, Text } from '@react-pdf/renderer'
import { DIAG_EVOLUTIONS_PASSEES, DIAG_PROJECTION } from '@/lib/pdf/common/mentions'
import { C, s } from '../styles'
import { Carre, Chrome, Mention } from '../composants'
import { BarresProjection } from '../graphiques'
import { eur, fmtInt } from '../format'
import type { Rapport } from '../rapport'

// « Dans le temps » : ce que le projet construit jusqu'à la fin du crédit. Pas de
// revalorisation du bien (prudent) : la valeur retenue est le coût d'achat.

export function PageProjection({ r, num }: { r: Rapport; num: number }) {
  const { p } = r
  if (!r.projection) return null
  const { jalons, fin } = r.projection
  const positif = p.cashFlowMensuel >= 0
  const colonnes = ['Échéance', 'Part du bien à vous', 'Reste à rembourser', positif ? 'Excédents cumulés' : 'Versé de votre poche']

  return (
    <Page size="A4" style={s.page}>
      <Chrome section="Dans le temps" num={num} prenom={r.prenom} date={r.date} />
      <View style={[s.body, { paddingTop: 26 }]}>
        <Text style={s.titrePage}>{`En ${r.anneeFin}, votre crédit est remboursé`}</Text>
        <Text style={s.chapo}>Projection sur toute la durée du crédit, à partir des chiffres de votre simulation.</Text>

        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 18 }}>
            <Carre couleur={C.navy} />
            <Text style={{ fontSize: 8 }}>Part du bien qui vous appartient</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Carre couleur={C.orBarre} />
            <Text style={{ fontSize: 8 }}>Total versé de votre poche</Text>
          </View>
        </View>
        <BarresProjection jalons={jalons} />

        <View style={[s.encadre, { marginTop: 24, paddingTop: 18, paddingBottom: 18 }]} wrap={false}>
          <View style={[s.encadreGauche, { flex: 1 }]}>
            <Text style={s.etiquette}>{`En ${r.anneeFin}, vous possédez`}</Text>
            <Text style={[s.encadreChiffre, { fontSize: 24 }]}>{eur(fin.possede)}</Text>
            <Text style={[s.petit, { marginTop: 4 }]}>
              {r.travaux > 0
                ? "Un bien entièrement remboursé, estimé à son prix d'achat, travaux compris"
                : "Un bien entièrement remboursé, estimé à son prix d'achat"}
            </Text>
          </View>
          <View style={{ flex: 1, paddingLeft: 18 }}>
            <Text style={s.etiquette}>{positif ? 'Excédents cumulés' : 'Versé de votre poche'}</Text>
            <Text style={[s.encadreChiffre, { fontSize: 24, color: positif ? C.posGreen : C.orEncre }]}>
              {positif ? `+${fmtInt(fin.excedent)} €` : eur(fin.verse)}
            </Text>
            <Text style={[s.petit, { marginTop: 4 }]}>
              {positif
                ? `En plus de votre apport et des frais de notaire (${eur(p.apport + p.fraisNotaire)})`
                : 'Apport, frais de notaire et effort mensuel'}
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 22 }} wrap={false}>
          <Text style={s.rubrique}>Étape par étape</Text>
          <View style={s.thRow}>
            {colonnes.map((t, i) => (
              <Text key={t} style={[s.th, { flex: i === 0 ? 0.8 : 1, textAlign: i === 0 ? 'left' : 'right' }]}>{t}</Text>
            ))}
          </View>
          {jalons.map((j) => (
            <View key={j.annee} style={s.tdRow}>
              <Text style={[s.tdFort, { flex: 0.8 }]}>{`${j.annee} ans · ${j.calendrier}`}</Text>
              <Text style={[s.tdFort, { flex: 1, textAlign: 'right' }]}>{eur(j.possede)}</Text>
              <Text style={[s.td, { flex: 1, textAlign: 'right' }]}>{eur(j.restantDu)}</Text>
              <Text style={[s.td, { flex: 1, textAlign: 'right' }]}>{positif ? `+${fmtInt(j.excedent)} €` : eur(j.verse)}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={s.bas}>
        <Mention>{`${DIAG_PROJECTION} ${DIAG_EVOLUTIONS_PASSEES}`}</Mention>
      </View>
    </Page>
  )
}
