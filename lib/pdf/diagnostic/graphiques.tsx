import React from 'react'
import { View, Text } from '@react-pdf/renderer'
import { C, CW } from './styles'
import { classifyEcart } from './marketData'
import { eur, eurCourt, eurSigne, pct } from './format'
import type { Jalon, MarcheCascade } from './types'

// Graphiques du rapport, en Views positionnées (plus fiables que le SVG de
// react-pdf pour du texte et des rectangles). Chaque barre porte sa valeur :
// la couleur n'est jamais la seule information.

// ─── Cascade du mois ──────────────────────────────────────────────────────────

export function Cascade({ marches }: { marches: MarcheCascade[] }) {
  const HP = 176   // hauteur de tracé
  const haut = 18  // place pour les étiquettes du haut
  const bas = 18   // place pour l'étiquette d'un résultat négatif
  const nb = marches.length
  const colW = CW / nb
  const barW = Math.min(44, colW * 0.56)

  // Chaque retrait part du niveau atteint par la marche précédente
  const segments: { de: number; a: number }[] = []
  let cumul = 0
  for (const m of marches) {
    if (m.type === 'retrait') {
      segments.push({ de: cumul, a: cumul + m.montant })
      cumul += m.montant
    } else {
      segments.push({ de: 0, a: m.montant })
      if (m.type === 'depart') cumul = m.montant
    }
  }
  const valeurs = segments.flatMap((g) => [g.de, g.a])
  const max = Math.max(0, ...valeurs)
  const min = Math.min(0, ...valeurs)
  const plage = max - min || 1
  const y = (v: number) => haut + ((max - v) / plage) * HP

  return (
    <View wrap={false}>
      <View style={{ position: 'relative', height: haut + HP + bas }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: y(0), height: 0.75, backgroundColor: C.muted }} />
        {segments.map((g, i) => {
          const m = marches[i]
          const sommet = y(Math.max(g.de, g.a))
          const h = Math.max(1.5, Math.abs(y(g.de) - y(g.a)))
          const x = i * colW + (colW - barW) / 2
          const resultat = m.type === 'resultat'
          const couleur = m.type === 'retrait' ? C.taupe : m.montant >= 0 ? C.navy : C.negRed
          const dessous = resultat && m.montant < 0
          const libelle = m.type === 'depart' ? eur(m.montant) : resultat ? eurSigne(m.montant) : eurSigne(m.montant).replace('+', '')
          return (
            <React.Fragment key={m.libelle}>
              <View style={{ position: 'absolute', left: x, top: sommet, width: barW, height: h, backgroundColor: couleur, borderRadius: 1.5 }} />
              {i < nb - 1 && !resultat ? (
                <View style={{ position: 'absolute', left: x + barW, top: y(g.a), width: colW - barW, height: 0.5, backgroundColor: C.muted, opacity: 0.6 }} />
              ) : null}
              <Text
                style={{
                  position: 'absolute', left: i * colW, width: colW, textAlign: 'center',
                  top: dessous ? sommet + h + 4 : sommet - 13,
                  fontSize: resultat ? 9 : 7.5, fontWeight: 700,
                  color: resultat ? (m.montant >= 0 ? C.navy : C.negRed) : m.type === 'depart' ? C.navy : C.muted,
                }}
              >
                {libelle}
              </Text>
            </React.Fragment>
          )
        })}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 2 }}>
        {marches.map((m) => (
          <Text
            key={m.libelle}
            style={{
              width: colW, paddingLeft: 3, paddingRight: 3, textAlign: 'center', fontSize: 7, lineHeight: 1.3,
              color: m.type === 'resultat' ? C.navy : C.muted, fontWeight: m.type === 'resultat' ? 700 : 400,
            }}
          >
            {m.libelle}
          </Text>
        ))}
      </View>
    </View>
  )
}

// ─── Projection : part du bien possédée et total versé ───────────────────────

export function BarresProjection({ jalons }: { jalons: Jalon[] }) {
  const HP = 150
  const haut = 16
  const max = Math.max(...jalons.flatMap((j) => [j.possede, j.verse])) * 1.08 || 1
  const nb = jalons.length
  const groupeW = CW / nb
  const barW = Math.min(30, groupeW * 0.26)
  const ecart = 5
  const hauteur = (v: number) => (Math.max(0, v) / max) * HP

  return (
    <View wrap={false}>
      <View style={{ position: 'relative', height: haut + HP }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: haut + HP, height: 0.75, backgroundColor: C.muted }} />
        {jalons.map((j, i) => {
          const x0 = i * groupeW + (groupeW - (barW * 2 + ecart)) / 2
          return [
            { v: j.possede, fond: C.navy, texte: C.navy },
            { v: j.verse, fond: C.orBarre, texte: C.orEncre },
          ].map((b, k) => {
            const h = hauteur(b.v)
            const x = x0 + k * (barW + ecart)
            return (
              <React.Fragment key={`${j.annee}-${k}`}>
                <View style={{ position: 'absolute', left: x, top: haut + HP - h, width: barW, height: Math.max(1, h), backgroundColor: b.fond, borderTopLeftRadius: 1.5, borderTopRightRadius: 1.5 }} />
                <Text style={{ position: 'absolute', left: x - 14, width: barW + 28, textAlign: 'center', top: haut + HP - h - 11, fontSize: 7, fontWeight: 700, color: b.texte }}>
                  {eurCourt(b.v)}
                </Text>
              </React.Fragment>
            )
          })
        })}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 5 }}>
        {jalons.map((j) => (
          <View key={j.annee} style={{ width: groupeW, alignItems: 'center' }}>
            <Text style={{ fontSize: 8, fontWeight: 700, color: C.navy }}>{`${j.annee} ans`}</Text>
            <Text style={{ fontSize: 7, color: C.muted, marginTop: 1 }}>{String(j.calendrier)}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

// ─── Comparaison avec le marché de la ville ───────────────────────────────────

export function Comparaison({ titre, vous, marche, ville }: { titre: string; vous: number; marche: number; ville: string }) {
  const max = Math.max(vous, marche) * 1.15 || 1
  const largeur = 300
  return (
    <View style={{ paddingTop: 13, paddingBottom: 15, borderBottomWidth: 0.5, borderBottomColor: C.rule, borderBottomStyle: 'solid' }} wrap={false}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 9 }}>
        <Text style={{ fontSize: 11, fontWeight: 700, color: C.navy }}>{titre}</Text>
        <Text style={{ fontSize: 7.5, fontWeight: 700, color: C.navy, backgroundColor: C.paper, paddingTop: 3, paddingBottom: 3, paddingLeft: 7, paddingRight: 7, borderRadius: 2 }}>
          {classifyEcart(vous, marche).label}
        </Text>
      </View>
      {[
        { l: 'Votre projet', v: vous, c: C.navy },
        { l: `Moyenne à ${ville}`, v: marche, c: C.taupe },
      ].map((b) => (
        <View key={b.l} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 5 }}>
          <Text style={{ width: 126, fontSize: 8.5, color: C.muted }}>{b.l}</Text>
          <View style={{ width: Math.max(2, (b.v / max) * largeur), height: 11, backgroundColor: b.c, borderRadius: 1.5 }} />
          <Text style={{ fontSize: 9, fontWeight: 700, color: C.navy, marginLeft: 6 }}>{pct(b.v)}</Text>
        </View>
      ))}
    </View>
  )
}
