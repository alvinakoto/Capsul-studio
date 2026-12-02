import React from 'react'
import { Page, View, Text, Image, Link } from '@react-pdf/renderer'
import { PdfBackground } from '@/lib/pdf/common/background'
import { MENTIONS_LEGALES_DIAGNOSTIC } from '@/lib/pdf/common/mentions'
import { C, ML, MR } from '../styles'
import { Bouton } from '../composants'
import { CALENDLY_RAPPORT, CONSEILLER, EMAIL_CONTACT, TELEPHONE } from '../contact'
import type { Rapport } from '../rapport'

// Dernière page : l'action. Fond navy plein comme la conclusion de la fiche,
// avec l'interlocuteur et les mentions d'identification de Capsul.

export function PageContact({ r }: { r: Rapport }) {
  return (
    <Page size="A4" style={{ fontFamily: 'Montserrat', backgroundColor: C.navy, flexDirection: 'column' }}>
      <PdfBackground variant="cover" />
      <View style={{ height: 3, backgroundColor: C.gold }} />
      <Text style={{ fontSize: 8, fontWeight: 700, letterSpacing: 3, color: C.gold, paddingLeft: ML, paddingTop: 34 }}>CAPSUL</Text>

      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: ML, paddingRight: MR }}>
        <View style={{ flex: 1, paddingRight: 30 }}>
          <View style={{ width: 32, height: 1.5, backgroundColor: C.gold, marginBottom: 20, opacity: 0.8 }} />
          <Text style={{ fontSize: 36, fontWeight: 900, letterSpacing: -1.1, lineHeight: 1.08, color: C.white, marginBottom: 18 }}>
            {'Parlons de\nvotre projet'}
          </Text>
          <Text style={{ fontSize: 10, fontWeight: 300, color: C.bleu, lineHeight: 1.75, marginBottom: 26 }}>
            {`${r.prenom}, en 15 minutes, ${CONSEILLER.prenom} relit cette simulation avec vous, répond à vos questions et vous donne son regard sur votre projet. C'est gratuit et sans engagement.`}
          </Text>
          <View style={{ width: 250 }}>
            <Bouton href={CALENDLY_RAPPORT} texte="Réserver mon échange de 15 minutes" />
          </View>
          <Text style={{ fontSize: 8.5, color: C.bleu, marginTop: 16, lineHeight: 1.7 }}>
            {'Ou appelez-nous au '}
            <Text style={{ fontWeight: 700, color: C.white }}>{TELEPHONE}</Text>
            {'\n'}
            <Link src={`mailto:${EMAIL_CONTACT}`} style={{ color: C.white, textDecoration: 'none', fontWeight: 700 }}>
              {EMAIL_CONTACT}
            </Link>
          </Text>
        </View>
        <View style={{ width: 200 }}>
          <Image src={CONSEILLER.portrait} style={{ width: 200, height: 270, objectFit: 'cover', borderRadius: 4 }} />
          <View style={{ borderLeftWidth: 2.5, borderLeftColor: C.gold, borderLeftStyle: 'solid', paddingLeft: 10, marginTop: 12 }}>
            <Text style={{ fontSize: 11, fontWeight: 700, color: C.white }}>{CONSEILLER.nom}</Text>
            <Text style={{ fontSize: 8, color: C.bleu, marginTop: 3 }}>{CONSEILLER.role}</Text>
          </View>
        </View>
      </View>

      <View style={{ paddingTop: 10, paddingBottom: 14, paddingLeft: ML, paddingRight: MR, borderTopWidth: 0.5, borderTopColor: C.trait, borderTopStyle: 'solid' }}>
        <Text style={{ fontSize: 5.5, fontWeight: 300, color: '#6d8aa8', marginBottom: 7 }}>{MENTIONS_LEGALES_DIAGNOSTIC}</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 6, fontWeight: 300, color: '#6d8aa8' }}>{`Rapport personnel et confidentiel · Capsul France ${new Date().getFullYear()}`}</Text>
          <Text style={{ fontSize: 6.5, fontWeight: 900, color: C.gold, letterSpacing: 2 }}>CAPSUL</Text>
        </View>
      </View>
    </Page>
  )
}
