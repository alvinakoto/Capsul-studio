import React from 'react'
import { View, Text, StyleSheet } from '@react-pdf/renderer'
import { colors } from './styles'
import { LucideIcon } from './LucideIcon'

// Encart « À savoir » des mentions de protection (fiche, rapport, diagnostic),
// textes dans mentions.ts. Visible sans alourdir : posé près des chiffres qu'il
// qualifie, fond papier et filet navy (le doré reste réservé au cash-flow),
// texte encre de 7 pt, jamais en gris clair ni en italique. Contraste encre sur
// papier ≈ 16:1, au-delà des 4,5:1 demandés par le WCAG (critère 1.4.3).
// wrap={false} : un encart qui ne tient pas passe entier sur une page
// suivante, ce qui se voit au comptage des pages (jamais coupé en deux).

export const encart = StyleSheet.create({
  box: {
    backgroundColor: colors.paper,
    borderLeftWidth: 2.5,
    borderLeftColor: colors.navy,
    borderLeftStyle: 'solid',
    paddingTop: 7,
    paddingBottom: 7,
    paddingLeft: 10,
    paddingRight: 10,
  },
  titreLigne: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  titre: {
    fontSize: 6,
    fontWeight: 700,
    letterSpacing: 1.3,
    color: colors.navy,
    textTransform: 'uppercase',
    marginLeft: 4,
  },
  // Sous-titre d'une colonne d'encart (« Loyers », « Financement »)
  rubrique: {
    fontSize: 5.5,
    fontWeight: 700,
    letterSpacing: 1.1,
    color: colors.navy,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  texte: {
    fontSize: 7,
    fontWeight: 400,
    color: colors.ink,
    lineHeight: 1.4,
  },
  fort: {
    fontWeight: 700,
    color: colors.navy,
  },
  // Variante sur fond navy (couverture du diagnostic) : voile blanc, filet doré
  boxSombre: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderLeftColor: colors.gold,
  },
  titreSombre: {
    color: colors.gold,
  },
})

type StyleVue = React.ComponentProps<typeof View>['style']

export function Encart({ titre, sombre = false, style, children }: {
  titre?: string
  sombre?: boolean      // sur fond navy : le texte passé en enfant fixe sa propre couleur
  style?: StyleVue
  children: React.ReactNode
}) {
  const extra = style ? (Array.isArray(style) ? style : [style]) : []
  return (
    <View style={[encart.box, ...(sombre ? [encart.boxSombre] : []), ...extra]} wrap={false}>
      {titre && (
        <View style={encart.titreLigne}>
          <LucideIcon name="info" size={7.5} color={sombre ? colors.gold : colors.navy} strokeWidth={2.4} />
          <Text style={[encart.titre, ...(sombre ? [encart.titreSombre] : [])]}>{titre}</Text>
        </View>
      )}
      {children}
    </View>
  )
}
