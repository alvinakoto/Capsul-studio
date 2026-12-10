import React from 'react'
import { Page, View, Text, Image, Link } from '@react-pdf/renderer'
import { DIAG_SOURCES_MARCHE } from '@/lib/pdf/common/mentions'
import { C, ML, MR, s } from '../styles'
import { Chrome, Phrase } from '../composants'
import { Comparaison } from '../graphiques'
import type { Rapport } from '../rapport'

// « La ville » : seulement pour une ville du catalogue avec textes de diagnostic.

export function PageMarche({ r, num }: { r: Rapport; num: number }) {
  const { p, market: m } = r
  const ville = m.villeNom ?? p.villeProjet
  const cartes = [
    { titre: 'Prix au m²', valeur: m.villePrixRange ?? '—', texte: 'Fourchette constatée sur les biens en bon état' },
    { titre: 'Demande locative', valeur: m.villeTension ?? '—', texte: m.villeTensionDesc ?? '' },
    { titre: 'Ce qui fonctionne', valeur: m.villeStrategie ?? '—', texte: m.villeStrategieDesc ?? '' },
  ]

  return (
    <Page size="A4" style={s.page}>
      <Chrome section="La ville" num={num} prenom={r.prenom} date={r.date} />
      <View style={{ position: 'relative', height: 250, backgroundColor: C.nuit }}>
        {m.villePhoto ? <Image src={m.villePhoto} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, objectFit: 'cover' }} /> : null}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.nuit, opacity: 0.6 }} />
        <View style={{ position: 'absolute', left: ML, right: MR, bottom: 26 }}>
          <View style={{ width: 24, height: 1.5, backgroundColor: C.gold, marginBottom: 12 }} />
          <Text style={{ fontSize: 7, fontWeight: 700, letterSpacing: 1.8, color: C.bleu, textTransform: 'uppercase', marginBottom: 6 }}>Investir à</Text>
          <Text style={{ fontSize: 32, fontWeight: 900, color: C.white, letterSpacing: -0.6, textTransform: 'uppercase' }}>{ville}</Text>
          {m.villeDesc ? <Text style={{ fontSize: 9.5, color: C.gold, marginTop: 4 }}>{m.villeDesc}</Text> : null}
        </View>
      </View>

      <View style={[s.body, { paddingTop: 24 }]}>
        <Text style={s.rubrique}>{`Votre projet face au marché de ${ville}`}</Text>
        <Comparaison titre="Rentabilité brute" vous={p.rentabiliteBrute} marche={m.marcheRdtBrut} ville={ville} />
        <Comparaison titre="Rentabilité nette" vous={p.rentabiliteNette} marche={m.marcheRdtNet} ville={ville} />

        <Text style={[s.rubrique, { marginTop: 24 }]}>{`Le marché de ${ville}`}</Text>
        <View style={{ flexDirection: 'row' }} wrap={false}>
          {cartes.map((c, i) => (
            <View
              key={c.titre}
              style={{ flex: 1, marginRight: i < cartes.length - 1 ? 14 : 0, backgroundColor: C.paper, borderRadius: 4, paddingTop: 14, paddingBottom: 14, paddingLeft: 12, paddingRight: 12 }}
            >
              <Text style={{ fontSize: 6.5, fontWeight: 700, letterSpacing: 1.3, color: C.muted, textTransform: 'uppercase', marginBottom: 6 }}>{c.titre}</Text>
              <Text style={{ fontSize: 11, fontWeight: 700, color: C.navy, lineHeight: 1.3, marginBottom: 6 }}>{c.valeur}</Text>
              <Phrase style={{ fontSize: 8.5, color: C.ink, lineHeight: 1.5 }} morceaux={[c.texte]} />
            </View>
          ))}
        </View>
        <Text style={[s.petit, { marginTop: 14 }]}>{DIAG_SOURCES_MARCHE}</Text>
        {m.villePhoto && m.villePhotoCredit ? (
          <Text style={[s.petit, { marginTop: 4 }]}>
            {`Photo : ${m.villePhotoCredit.auteur}, `}
            {m.villePhotoCredit.urlLicence ? (
              <Link src={m.villePhotoCredit.urlLicence} style={{ color: C.muted }}>{m.villePhotoCredit.licence}</Link>
            ) : (
              m.villePhotoCredit.licence
            )}
            {', via Wikimedia Commons, recadrée.'}
          </Text>
        ) : null}
      </View>
    </Page>
  )
}
