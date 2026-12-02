import React from 'react'
import { Page, View, Text, Image } from '@react-pdf/renderer'
import { PdfBackground } from '@/lib/pdf/common/background'
import { C, CW, ML, MR, s } from '../styles'
import { Chrome } from '../composants'
import { PREUVES } from '../contact'
import { eur, pct } from '../format'
import type { RealisationRapport } from '../calculations'
import type { Rapport } from '../rapport'

// « Capsul » : des projets livrés (au budget le plus proche de celui du prospect),
// la méthode, les chiffres de preuve. Les preuves que la fiche donne par ses photos.

const ETAPES: [string, string][] = [
  ['Un premier échange', '15 minutes, gratuites, pour comprendre votre projet et votre budget.'],
  ['La recherche du bien', 'Nous trouvons et analysons les biens qui correspondent à vos critères.'],
  ['Financement et travaux', 'Nous préparons le dossier de financement et assurons le suivi du chantier.'],
  ['La mise en location', 'Ameublement, annonce, choix du locataire : le bien est prêt à louer.'],
]

/** Mosaïque façon page « Le bien » de la fiche : une grande photo, deux petites, légendes sur bandeau navy. */
function Mosaique({ items }: { items: RealisationRapport[] }) {
  const HM = 350
  const gap = 10
  const largeurGrande = items.length >= 3 ? 262 : items.length === 2 ? (CW - gap) / 2 : CW
  const largeurPetite = CW - largeurGrande - gap
  const hauteurPetite = (HM - gap) / 2

  const tuile = (x: RealisationRapport, place: { left: number; top: number; width: number; height: number }, grande: boolean) => (
    <View key={x.slug} style={[{ position: 'absolute', borderRadius: 4, overflow: 'hidden' }, place]}>
      <Image src={x.photo} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, objectFit: 'cover' }} />
      <View
        style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(14,35,56,0.88)',
          paddingTop: grande ? 12 : 8, paddingBottom: grande ? 12 : 8, paddingLeft: 12, paddingRight: 12,
        }}
      >
        <Text style={{ fontSize: grande ? 11.5 : 9.5, fontWeight: 700, color: C.white }}>{`${x.client} · ${x.ville}`}</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 }}>
          <Text style={{ fontSize: 7.5, color: C.bleu }}>{x.typologie}</Text>
          <Text style={{ fontSize: 7.5, fontWeight: 700, color: C.gold }}>{`${eur(x.budgetTotal)} · ${pct(x.rentabiliteBrutePct)} brut`}</Text>
        </View>
      </View>
    </View>
  )

  const [a, b, c] = items
  return (
    <View style={{ position: 'relative', height: HM }} wrap={false}>
      {a ? tuile(a, { left: 0, top: 0, width: largeurGrande, height: HM }, true) : null}
      {b && c ? tuile(b, { left: largeurGrande + gap, top: 0, width: largeurPetite, height: hauteurPetite }, false) : null}
      {b && c ? tuile(c, { left: largeurGrande + gap, top: hauteurPetite + gap, width: largeurPetite, height: hauteurPetite }, false) : null}
      {b && !c ? tuile(b, { left: largeurGrande + gap, top: 0, width: largeurPetite, height: HM }, true) : null}
    </View>
  )
}

export function PageApropos({ r, num }: { r: Rapport; num: number }) {
  const avecPhotos = r.realisations.length > 0
  return (
    <Page size="A4" style={s.page}>
      <Chrome section="Capsul" num={num} prenom={r.prenom} date={r.date} />
      <View style={[s.body, { paddingTop: 26 }]}>
        <Text style={s.titrePage}>{avecPhotos ? 'Des projets comme le vôtre, livrés par Capsul' : 'Capsul, concrètement'}</Text>
        {avecPhotos ? (
          <>
            <Text style={s.chapo}>{`${r.realisations.length > 1 ? 'Des projets réalisés' : 'Un projet réalisé'} pour nos clients, avec les chiffres de leur fiche.`}</Text>
            <Mosaique items={r.realisations} />
          </>
        ) : null}

        <Text style={[s.rubrique, { marginTop: avecPhotos ? 30 : 10 }]}>Comment nous travaillons</Text>
        <View style={{ flexDirection: 'row', marginTop: 4 }} wrap={false}>
          {ETAPES.map(([titre, texte], i) => (
            <View key={titre} style={{ flex: 1, paddingRight: i < ETAPES.length - 1 ? 14 : 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 9 }}>
                <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 8, fontWeight: 700, color: C.gold }}>{String(i + 1)}</Text>
                </View>
                {i < ETAPES.length - 1 ? <View style={{ flex: 1, height: 0.75, backgroundColor: C.pierre, marginLeft: 6 }} /> : null}
              </View>
              <Text style={{ fontSize: 9.5, fontWeight: 700, color: C.navy, marginBottom: 4 }}>{titre}</Text>
              <Text style={{ fontSize: 8, color: C.ink, lineHeight: 1.5 }}>{texte}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={{ marginTop: 'auto', marginBottom: 18, marginLeft: ML, marginRight: MR, position: 'relative', borderRadius: 4, overflow: 'hidden' }} wrap={false}>
        <PdfBackground variant="bande" />
        <View style={{ flexDirection: 'row', paddingTop: 22, paddingBottom: 22, paddingLeft: 22, paddingRight: 22 }}>
          {PREUVES.map(([valeur, libelle], i) => (
            <View key={libelle} style={{ flex: 1, paddingLeft: i ? 18 : 0, borderLeftWidth: i ? 0.5 : 0, borderLeftColor: C.trait, borderLeftStyle: 'solid' }}>
              <Text style={{ fontSize: 24, fontWeight: 900, color: C.gold, letterSpacing: -0.5 }}>{valeur}</Text>
              <Text style={{ fontSize: 8.5, color: C.bleu, marginTop: 4 }}>{libelle}</Text>
            </View>
          ))}
        </View>
      </View>
    </Page>
  )
}
