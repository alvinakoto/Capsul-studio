import React from 'react'
import { Page, View, Text, Image } from '@react-pdf/renderer'
import { PdfBackground } from '@/lib/pdf/common/background'
import { DIAG_LEVIERS } from '@/lib/pdf/common/mentions'
import { C, ML, MR, s } from '../styles'
import { Bouton, Chrome, Coche, Mention } from '../composants'
import { CALENDLY_RAPPORT, CONSEILLER } from '../contact'
import type { Rapport } from '../rapport'

// « Trois pistes » : les leviers rédigés par le simulateur, puis le rendez-vous,
// au moment où le lecteur se demande comment les chiffrer sur son cas.

const PROMESSES = [
  'Nous vérifions vos hypothèses : prix, loyer, charges',
  'Nous chiffrons les pistes qui comptent pour vous',
  'Vous repartez avec une vision claire de votre projet',
]

export function PageLeviers({ r, num }: { r: Rapport; num: number }) {
  const effort = r.cashFlow < 0
  const plusieurs = r.pistes.length > 1

  return (
    <Page size="A4" style={s.page}>
      <Chrome section={r.comptePistes} num={num} prenom={r.prenom} date={r.date} />
      <View style={[s.body, { paddingTop: 26 }]}>
        <Text style={s.titrePage}>{`${r.comptePistes} ${effort ? 'pour améliorer votre projet' : 'pour aller plus loin'}`}</Text>
        <Text style={s.chapo}>
          {effort
            ? `Votre projet demande un effort mensuel. ${plusieurs ? 'Ces pistes peuvent' : 'Cette piste peut'} le réduire : à vérifier sur votre cas.`
            : `Votre projet tient déjà la route. ${plusieurs ? 'Ces pistes peuvent' : 'Cette piste peut'} encore l'améliorer : à vérifier sur votre cas.`}
        </Text>

        {r.pistes.map((piste, i) => (
          <View
            key={i}
            style={{ flexDirection: 'row', paddingTop: 16, paddingBottom: 16, borderTopWidth: 0.5, borderTopColor: C.rule, borderTopStyle: 'solid' }}
            wrap={false}
          >
            <View style={{ width: 78 }}>
              <View style={{ width: 18, height: 1.5, backgroundColor: C.orBarre, marginBottom: 7, marginTop: 5 }} />
              <Text style={{ fontSize: 7, fontWeight: 700, letterSpacing: 1.4, color: C.orEncre, textTransform: 'uppercase' }}>{`Piste ${i + 1}`}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12.5, fontWeight: 700, color: C.navy, marginBottom: 6 }}>{piste.titre}</Text>
              <Text style={s.texte}>{piste.texte}</Text>
            </View>
          </View>
        ))}
        <Mention style={{ marginTop: 6 }}>{DIAG_LEVIERS}</Mention>
      </View>

      <View style={{ marginTop: 30, marginLeft: ML, marginRight: MR, position: 'relative', borderRadius: 4, overflow: 'hidden' }} wrap={false}>
        <PdfBackground variant="bande" />
        <View style={{ paddingTop: 24, paddingBottom: 24, paddingLeft: 24, paddingRight: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Image src={CONSEILLER.portrait} style={{ width: 60, height: 60, borderRadius: 30, objectFit: 'cover', marginRight: 16 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: 900, color: C.white, marginBottom: 5 }}>
                {`${plusieurs ? 'Ces pistes se chiffrent' : 'Cette piste se chiffre'} en 15 minutes`}
              </Text>
              <Text style={{ fontSize: 9, color: C.bleu, lineHeight: 1.5 }}>{`Avec ${CONSEILLER.nom}, dirigeant de Capsul. Gratuit et sans engagement.`}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', marginTop: 18, marginBottom: 18 }}>
            {PROMESSES.map((t, i) => (
              <View key={t} style={{ flex: 1, flexDirection: 'row', paddingRight: i < PROMESSES.length - 1 ? 14 : 0 }}>
                <View style={{ marginTop: 1.5, marginRight: 6 }}>
                  <Coche />
                </View>
                <Text style={{ flex: 1, fontSize: 8.5, color: C.white, lineHeight: 1.45 }}>{t}</Text>
              </View>
            ))}
          </View>
          <View style={{ width: 230 }}>
            <Bouton href={CALENDLY_RAPPORT} texte="Réserver mon échange de 15 minutes" petit />
          </View>
        </View>
      </View>
    </Page>
  )
}
