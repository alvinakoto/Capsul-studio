import React from 'react'
import { Page, View, Text } from '@react-pdf/renderer'
import { PdfBackground } from '@/lib/pdf/common/background'
import { mentionFinancementDiagnostic } from '@/lib/pdf/common/mentions'
import { C, s } from '../styles'
import { Carre, Chrome, Kpi, Ligne, Mention, Phrase, Total, bloc } from '../composants'
import { eur, fmtInt, fmtPct } from '../format'
import type { Rapport } from '../rapport'

// « Votre financement » : coût du projet et financement qui s'équilibrent (les
// frais de notaire, que le simulateur ne finance pas, apparaissent des deux côtés),
// composition de la mensualité, cinq premières années de l'échéancier.

export function PageFinancement({ r, num }: { r: Rapport; num: number }) {
  const { p } = r
  const parts = [
    { label: 'Capital remboursé', v: p.capitalMois, c: C.navy },
    { label: 'Intérêts', v: p.interetsMois, c: C.orBarre },
    { label: 'Assurance emprunteur', v: p.assuranceMensuelle, c: C.taupe },
  ]
  const totalParts = parts.reduce((a, b) => a + b.v, 0) || 1
  const pctInterets = Math.round((p.interetsMois * 100) / totalParts)

  return (
    <Page size="A4" style={s.page}>
      <Chrome section="Votre financement" num={num} prenom={r.prenom} date={r.date} />

      <View style={s.band}>
        <PdfBackground variant="bande" />
        {r.avecCredit ? (
          <>
            <Text style={s.bandEyebrow}>{`Crédit sur ${fmtInt(p.dureeAnnees)} ans à ${fmtPct(p.tauxInteret)} %`}</Text>
            <Text style={s.bandTitre}>Votre financement</Text>
            <View style={s.kpiRow}>
              <Kpi label="Mensualité" valeur={fmtInt(p.mensualiteTotale)} unite="€" note="Assurance comprise" or />
              <Kpi label="Capital emprunté" valeur={fmtInt(p.capitalEmprunte)} unite="€" />
              <Kpi label="Coût total du crédit" valeur={fmtInt(p.coutTotalCredit)} unite="€" note={`Intérêts et assurance, sur ${fmtInt(p.dureeAnnees)} ans`} />
            </View>
          </>
        ) : (
          <>
            <Text style={s.bandEyebrow}>Sans crédit</Text>
            <Text style={s.bandTitre}>Achat comptant</Text>
            <View style={s.kpiRow}>
              <Kpi label="Coût total" valeur={fmtInt(r.coutTotal)} unite="€" or />
              <Kpi label="Prix du bien" valeur={fmtInt(p.prixBien)} unite="€" />
              <Kpi label="Frais de notaire" valeur={fmtInt(p.fraisNotaire)} unite="€" note="Estimation" />
            </View>
          </>
        )}
      </View>

      <View style={[s.body, { flexDirection: 'row', paddingTop: 24 }]}>
        <View style={{ flex: 1, marginRight: r.avecCredit ? 28 : 0 }}>
          <Text style={s.rubrique}>Le coût de votre projet</Text>
          <Ligne label="Prix du bien" valeur={eur(p.prixBien)} />
          {r.travaux > 0 ? <Ligne label="Travaux" valeur={eur(r.travaux)} /> : null}
          <Ligne label="Frais de notaire" sous="Estimation" valeur={eur(p.fraisNotaire)} />
          <Total label="Coût total" valeur={eur(r.coutTotal)} />
          <View style={{ height: 18 }} />
          <Text style={s.rubrique}>Son financement</Text>
          {r.avecCredit ? (
            <Ligne label="Crédit immobilier" sous={`${Math.round((p.capitalEmprunte * 100) / (r.coutTotal || 1))} % du coût total`} valeur={eur(p.capitalEmprunte)} />
          ) : null}
          <Ligne label="Apport personnel" valeur={eur(p.apport)} />
          <Ligne label="Frais de notaire" sous="À prévoir en plus de votre apport" valeur={eur(p.fraisNotaire)} />
          <Total label="Total" valeur={eur(r.avecCredit ? p.capitalEmprunte + p.apport + p.fraisNotaire : p.apport + p.fraisNotaire)} />
        </View>

        {r.avecCredit ? (
          <View style={{ width: 210 }}>
            <Text style={s.rubrique}>Votre mensualité, le premier mois</Text>
            <View style={{ flexDirection: 'row', height: 14, borderRadius: 2, overflow: 'hidden', marginTop: 4, marginBottom: 12 }}>
              {parts.map((x) => (
                <View key={x.label} style={{ width: `${(x.v / totalParts) * 100}%`, backgroundColor: x.c }} />
              ))}
            </View>
            {parts.map((x) => (
              <View
                key={x.label}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 5, paddingBottom: 5, borderBottomWidth: 0.5, borderBottomColor: C.rule, borderBottomStyle: 'solid' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Carre couleur={x.c} />
                  <Text style={{ fontSize: 8.5 }}>{x.label}</Text>
                </View>
                <Text style={{ fontSize: 8.5, fontWeight: 700, color: C.navy }}>{eur(x.v)}</Text>
              </View>
            ))}
            <Phrase
              style={[s.texte, { fontSize: 8.5 }]}
              mt={10}
              morceaux={['Le premier mois,', bloc(`${pctInterets} %`), 'de votre mensualité paie les intérêts. Cette part baisse ensuite chaque mois, au profit du capital.']}
            />
          </View>
        ) : null}
      </View>

      {r.avecCredit ? (
        <View style={[s.body, { paddingTop: 22 }]} wrap={false}>
          <Text style={s.rubrique}>Les cinq premières années</Text>
          <View style={s.thRow}>
            {['Année', 'Capital remboursé', 'Intérêts payés', 'Reste à rembourser'].map((t, i) => (
              <Text key={t} style={[s.th, { flex: i === 0 ? 0.6 : 1, textAlign: i === 0 ? 'left' : 'right' }]}>{t}</Text>
            ))}
          </View>
          {r.credit.slice(0, 5).map((a) => (
            <View key={a.annee} style={s.tdRow}>
              <Text style={[s.tdFort, { flex: 0.6 }]}>{String(a.annee)}</Text>
              <Text style={[s.td, { flex: 1, textAlign: 'right' }]}>{eur(a.capital)}</Text>
              <Text style={[s.td, { flex: 1, textAlign: 'right' }]}>{eur(a.interets)}</Text>
              <Text style={[s.tdFort, { flex: 1, textAlign: 'right' }]}>{eur(a.restantDu)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {r.avecCredit ? (
        <View style={s.bas}>
          <Mention titre="Financement">{mentionFinancementDiagnostic(`${fmtPct(p.tauxInteret)} %`, Math.round(p.dureeAnnees))}</Mention>
        </View>
      ) : null}
    </Page>
  )
}
