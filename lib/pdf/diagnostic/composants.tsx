import React from 'react'
import { View, Text, Link, Svg, Polyline } from '@react-pdf/renderer'
import { Encart, encart } from '@/lib/pdf/common/Encart'
import { C, s } from './styles'

// Briques communes aux pages du rapport.

// Type de style react-pdf, tiré de View (celui de Text inclut aussi le texte SVG).
// `@react-pdf/renderer` n'exporte pas son type `Style`.
type StylePdf = Exclude<NonNullable<React.ComponentProps<typeof View>['style']>, readonly unknown[]>
type StyleTexte = StylePdf | StylePdf[] | undefined

function enListe(v: StyleTexte): StylePdf[] {
  if (v === undefined) return []
  return Array.isArray(v) ? v : [v]
}

// ─── Phrase insécable ─────────────────────────────────────────────────────────

export type Morceau = string | { t: string; style?: StyleTexte }

/** Retour à la ligne voulu dans une `Phrase`. */
export const RETOUR = '\n'

/** Morceau qui ne se coupe jamais (montant, « 15 minutes »…), en gras par défaut. */
export const bloc = (t: string, style?: StyleTexte): Morceau => ({ t, style })

/**
 * Phrase qui ne se coupe qu'entre deux mots. Montserrat n'a pas d'espace
 * insécable : chaque mot est un `<Text>` dans une ligne `flexWrap`, un `bloc()`
 * reste entier, et « : ; ! ? » restent collés au mot qui les précède.
 */
export function Phrase({ morceaux, style, gras, mt = 0, mb = 0 }: {
  morceaux: Morceau[]
  style: StyleTexte
  gras?: StyleTexte
  mt?: number
  mb?: number
}) {
  const tokens: { t: string; style?: StyleTexte }[] = []
  for (const m of morceaux) {
    if (m === RETOUR) {
      tokens.push({ t: RETOUR })
    } else if (typeof m === 'string') {
      for (const mot of m.split(/\s+/).filter(Boolean)) {
        const prev = tokens[tokens.length - 1]
        const collable = prev && prev.t !== RETOUR
        if (collable && (/^[:;!?»]+$/.test(mot) || prev.t === '«')) prev.t += ' ' + mot
        else if (collable && /^[),.…]/.test(mot)) prev.t += mot
        else tokens.push({ t: mot })
      }
    } else {
      tokens.push({ t: m.t, style: m.style ?? gras ?? s.fort })
    }
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: mt, marginBottom: mb }}>
      {tokens.map((tk, i) =>
        tk.t === RETOUR ? (
          <View key={i} style={{ width: '100%', height: 0 }} />
        ) : (
          <Text key={i} style={[...enListe(style), ...enListe(tk.style), { flexShrink: 0 }]}>
            {tk.t}
            {i < tokens.length - 1 && tokens[i + 1].t !== RETOUR ? ' ' : ''}
          </Text>
        ),
      )}
    </View>
  )
}

// ─── En-tête et pied de page ──────────────────────────────────────────────────

export function Chrome({ section, num, prenom, date }: { section: string; num: number; prenom: string; date: string }) {
  return (
    <>
      <View style={s.accentBar} fixed />
      <View style={s.header} fixed>
        <Text style={s.headerLogo}>CAPSUL</Text>
        <View style={s.headerRight}>
          <Text style={s.headerSection}>{section}</Text>
          <Text style={s.headerNum}>{String(num).padStart(2, '0')}</Text>
        </View>
      </View>
      <View style={s.footer} fixed>
        <Text style={s.footerL}>{`Rapport personnel · ${prenom} · ${date}`}</Text>
        <Text style={s.footerR}>CAPSUL FRANCE</Text>
      </View>
    </>
  )
}

// ─── Chiffres ─────────────────────────────────────────────────────────────────

/** Taille du chiffre selon sa longueur : un montant à 7 chiffres ne doit pas passer à la ligne. */
export function tailleChiffre(valeur: string, base = 26): { valeur: number; unite: number } {
  const n = valeur.length
  if (n >= 11) return { valeur: base - 8, unite: 10 }
  if (n >= 9) return { valeur: base - 5, unite: 11 }
  return { valeur: base, unite: 12 }
}

/** Chiffre de bandeau navy : libellé, valeur, unité plus légère, note. */
export function Kpi({ label, valeur, unite, note, or = false, base = 26 }: {
  label: string
  valeur: string
  unite?: string
  note?: string
  or?: boolean
  base?: number
}) {
  const t = tailleChiffre(valeur + (unite ?? ''), base)
  return (
    <View style={s.kpi}>
      <Text style={s.kpiLabel}>{label}</Text>
      <Text style={[s.kpiValue, { fontSize: t.valeur, color: or ? C.gold : C.white }]}>
        {valeur}
        {unite ? <Text style={[s.kpiUnit, { fontSize: t.unite }]}>{` ${unite}`}</Text> : null}
      </Text>
      {note ? <Text style={s.kpiNote}>{note}</Text> : null}
    </View>
  )
}

export function Ligne({ label, sous, valeur, couleur }: { label: string; sous?: string; valeur: string; couleur?: string }) {
  return (
    <View style={s.ligne} wrap={false}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={s.ligneLabel}>{label}</Text>
        {sous ? <Text style={s.ligneSous}>{sous}</Text> : null}
      </View>
      <Text style={[s.ligneValeur, couleur ? { color: couleur } : {}]}>{valeur}</Text>
    </View>
  )
}

export function Total({ label, valeur, couleur }: { label: string; valeur: string; couleur?: string }) {
  return (
    <View style={s.ligneTotal} wrap={false}>
      <Text style={s.totalLabel}>{label}</Text>
      <Text style={[s.totalValeur, couleur ? { color: couleur } : {}]}>{valeur}</Text>
    </View>
  )
}

/** Encart « À savoir » de la fiche, texte des mentions de protection. */
export function Mention({ titre = 'À savoir', children, style }: {
  titre?: string
  children: React.ReactNode
  style?: React.ComponentProps<typeof View>['style']
}) {
  return (
    <Encart titre={titre} style={style}>
      <Text style={[encart.texte, { fontSize: 7.5 }]}>{children}</Text>
    </Encart>
  )
}

/** Pastille de légende. */
export function Carre({ couleur }: { couleur: string }) {
  return <View style={{ width: 7, height: 7, borderRadius: 1.5, backgroundColor: couleur, marginRight: 5 }} />
}

/** Barres horizontales comparées, valeur au bout de chaque barre. */
export function BarresHorizontales({ lignes, largeurLabel = 142, largeurMax = 150 }: {
  lignes: { label: string; valeur: number; couleur: string; texte: string }[]
  largeurLabel?: number
  largeurMax?: number
}) {
  const max = Math.max(...lignes.map((l) => l.valeur)) || 1
  return (
    <View style={{ marginTop: 4, marginBottom: 14 }} wrap={false}>
      {lignes.map((l, i) => (
        <View key={l.label} style={{ flexDirection: 'row', alignItems: 'center', marginTop: i ? 7 : 0 }}>
          <Text style={{ width: largeurLabel, fontSize: 8, color: C.muted }}>{l.label}</Text>
          <View style={{ width: Math.max(2, (l.valeur / max) * largeurMax), height: 9, backgroundColor: l.couleur, borderRadius: 1.5 }} />
          <Text style={{ fontSize: 8.5, fontWeight: 700, color: l.couleur, marginLeft: 6 }}>{l.texte}</Text>
        </View>
      ))}
    </View>
  )
}

// ─── Action ───────────────────────────────────────────────────────────────────

/** Bouton or sur fond navy, lien cliquable dans le PDF. */
export function Bouton({ href, texte, petit = false }: { href: string; texte: string; petit?: boolean }) {
  return (
    <Link src={href} style={{ textDecoration: 'none' }}>
      <View style={{ backgroundColor: C.gold, borderRadius: 3, paddingTop: petit ? 8 : 11, paddingBottom: petit ? 8 : 11, paddingLeft: 16, paddingRight: 16 }}>
        <Text style={{ fontSize: petit ? 8.5 : 10, fontWeight: 700, color: C.navy, textAlign: 'center' }}>{texte}</Text>
      </View>
    </Link>
  )
}

/** Coche au trait, même épaisseur que les icônes lucide. */
export function Coche({ couleur = C.gold }: { couleur?: string }) {
  return (
    <Svg width={10} height={10} viewBox="0 0 24 24">
      <Polyline points="20 6 9 17 4 12" stroke={couleur} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  )
}
