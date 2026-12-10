import React from 'react'
import { Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer'
import { PdfBackground } from '@/lib/pdf/common/background'
import { NOTE_ESTIMATION } from '@/lib/pdf/common/mentions'
import { C, H, s } from '../styles'
import { tailleChiffre } from '../composants'
import { eur, fmtInt, fmtPct } from '../format'
import type { Rapport } from '../rapport'

// Même composition que la couverture de la fiche commerciale : colonne navy à
// gauche, photo de la ville à droite, bandeau de trois chiffres sur un quart de page.

const LARGEUR_TITRE = 180 // colonne gauche (40 % de l'A4) moins ses marges
const CHASSE = 0.64       // chasse moyenne de Montserrat Black, en em
const TAILLE_MAX = 28     // au-delà, « Votre projet » ne tient plus sur une ligne (vérifié au rendu)

const cv = StyleSheet.create({
  page: { fontFamily: 'Montserrat', backgroundColor: C.navy, flexDirection: 'column' },
  corps: { flex: 1, flexDirection: 'row' },
  gauche: { width: '40%', paddingLeft: 36, paddingRight: 22, paddingTop: 44, paddingBottom: 40, flexDirection: 'column' },
  wordmark: { fontSize: 8, fontWeight: 700, letterSpacing: 3, color: C.gold, marginBottom: 'auto' },
  overline: { width: 24, height: 1.5, backgroundColor: C.gold, marginBottom: 14, opacity: 0.8 },
  eyebrow: { fontSize: 6.5, fontWeight: 700, letterSpacing: 1.8, color: C.bleu, marginBottom: 10, textTransform: 'uppercase' },
  titre: { fontWeight: 900, lineHeight: 1.02, letterSpacing: -0.6, color: C.white },
  sous: { fontSize: 10, fontWeight: 500, color: C.bleuClair, lineHeight: 1.55 },
  separateur: { width: '100%', height: 0.5, backgroundColor: C.trait, marginTop: 26, marginBottom: 14 },
  pour: { fontSize: 7.5, fontWeight: 300, color: C.bleuSombre, lineHeight: 1.75 },
  pourFort: { fontSize: 7.5, fontWeight: 500, color: C.bleuClair },
  droite: { position: 'relative', flex: 1 },
  photo: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, objectFit: 'cover' },
  // Sans photo, même filet vertical que la fiche entre les deux colonnes
  sep: { position: 'absolute', left: 0, top: '10%', bottom: '10%', width: 0.5, backgroundColor: C.trait },
  bande: {
    height: H / 4, flexDirection: 'row', alignItems: 'center', backgroundColor: C.nuit,
    borderTopWidth: 0.5, borderTopColor: C.trait, borderTopStyle: 'solid',
  },
  metrique: {
    flex: 1, height: '100%', paddingLeft: 26, paddingRight: 12, justifyContent: 'center',
    borderRightWidth: 0.5, borderRightColor: C.trait, borderRightStyle: 'solid',
  },
  metriqueLabel: { fontSize: 8, fontWeight: 700, letterSpacing: 1.1, color: C.bleu, textTransform: 'uppercase', marginBottom: 12 },
  metriqueNote: { fontSize: 8.5, fontWeight: 500, color: C.bleu, marginTop: 7 },
})

/**
 * Titre « Votre projet à … » : taille calée sur la longueur du lieu pour qu'il
 * tienne sur une ligne ; un nom trop long (Châlons-en-Champagne) passe sur deux
 * lignes, coupé seulement après un trait d'union.
 */
function titre(lieu: string): { mots: string[]; taille: number } {
  const taille = Math.max(22, Math.min(TAILLE_MAX, Math.floor(LARGEUR_TITRE / (lieu.length * CHASSE))))
  const mots = lieu.split(' ').flatMap((mot) => mot.split(/(?<=-)/))
  return { mots, taille }
}

export function PageCouverture({ r }: { r: Rapport }) {
  const { p, market } = r
  // Ville hors catalogue : ni photo (une photo de réalisation passerait pour le bien
  // du prospect) ni ville saisie dans le titre (saisie libre : « Studio », « 75010 »…).
  const ville = market.villeConnue && market.villeNom ? market.villeNom : null
  const { mots, taille } = titre(ville ? `à ${ville}` : 'locatif')
  const photo = ville ? market.villePhotoCouverture ?? market.villePhoto ?? null : null

  const metriques = [
    { label: 'Rentabilité brute', valeur: fmtPct(p.rentabiliteBrute), unite: '%', note: NOTE_ESTIMATION, or: false },
    {
      label: 'Cash-flow mensuel',
      valeur: r.cashFlow < 0 ? `−${fmtInt(-r.cashFlow)}` : `+${fmtInt(r.cashFlow)}`,
      unite: '€',
      note: r.cashFlow < 0 ? "Effort d'épargne" : 'Excédent',
      or: true,
    },
    r.avecCredit
      ? { label: 'Mensualité', valeur: fmtInt(p.mensualiteTotale), unite: '€', note: 'Assurance comprise', or: false }
      : { label: 'Rentabilité nette', valeur: fmtPct(p.rentabiliteNette), unite: '%', note: 'Achat comptant', or: false },
  ]

  return (
    <Page size="A4" style={cv.page}>
      <PdfBackground variant="cover" />
      <View style={cv.corps}>
        <View style={cv.gauche}>
          <Text style={cv.wordmark}>CAPSUL</Text>
          <View>
            <View style={cv.overline} />
            <Text style={cv.eyebrow}>Rapport de rentabilité</Text>
            <Text style={[cv.titre, { fontSize: taille }]}>Votre projet</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
              {mots.map((mot, i) => (
                <Text key={i} style={[cv.titre, { fontSize: taille }]}>
                  {mot}
                  {i < mots.length - 1 && !mot.endsWith('-') ? ' ' : ''}
                </Text>
              ))}
            </View>
            <Text style={cv.sous}>{`Bien de ${eur(p.prixBien)}`}</Text>
            <Text style={cv.sous}>{p.loyerMensuel > 0 ? `Loyer de ${eur(p.loyerMensuel)} par mois` : 'Loyer non renseigné'}</Text>
            <View style={cv.separateur} />
            <Text style={cv.pour}>
              {'Préparé pour '}
              <Text style={cv.pourFort}>{r.prenom}</Text>
              {`\nSimulation du ${r.date}\nCapsul France`}
            </Text>
          </View>
        </View>
        <View style={cv.droite}>
          {photo ? <Image src={photo} style={cv.photo} /> : <View style={cv.sep} />}
        </View>
      </View>

      <View style={cv.bande}>
        {metriques.map((m, i) => {
          const t = tailleChiffre(m.valeur + m.unite, 32)
          return (
            <View
              key={m.label}
              style={[cv.metrique, i === 0 ? { paddingLeft: 36 } : {}, i === metriques.length - 1 ? { borderRightWidth: 0 } : {}]}
            >
              <Text style={cv.metriqueLabel}>{m.label}</Text>
              <Text style={[s.kpiValue, { fontSize: t.valeur, color: m.or ? C.gold : C.white }]}>
                {m.valeur}
                <Text style={[s.kpiUnit, { fontSize: t.unite + 1 }]}>{` ${m.unite}`}</Text>
              </Text>
              <Text style={cv.metriqueNote}>{m.note}</Text>
            </View>
          )
        })}
      </View>
    </Page>
  )
}
