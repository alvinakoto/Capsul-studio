import { StyleSheet } from '@react-pdf/renderer'
import { colors, sizes } from '@/lib/pdf/common/styles'

// ─── Palette du rapport ───────────────────────────────────────────────────────
// Celle de la fiche commerciale (common/styles), plus les teintes propres au rapport.
// Contraste : l'or clair (`gold`) ne s'écrit que sur fond navy. Sur fond clair,
// `orBarre` pour les barres et filets (3:1 sur blanc) et `orEncre` pour le texte
// (5:1 sur blanc, 4,6:1 sur papier). Le cash-flow est le seul chiffre en or, comme
// dans la fiche ; le rouge ne marque qu'un montant négatif, jamais un aplat.
export const C = {
  ...colors,
  nuit: '#0e2338',      // bandeau de chiffres de la couverture (= fiche)
  orBarre: '#b8892a',
  orEncre: '#8a6a1f',
  taupe: '#948a78',     // barres secondaires (3,4:1 sur blanc)
  pierre: '#d3cbbd',    // filets décoratifs
  bleu: '#b6cbe0',      // texte secondaire sur navy (= fiche)
  bleuClair: '#cddcea',
  bleuSombre: '#7a9abd',
  trait: '#2a4a6a',     // filets sur navy (= fiche)
}

// ─── Mesures (points) ─────────────────────────────────────────────────────────
export const W = sizes.pageW
export const H = sizes.pageH
export const ML = 42          // marge gauche : barre or + 40
export const MR = 40
export const CW = W - ML - MR // largeur utile : 513

export const s = StyleSheet.create({
  page: {
    fontFamily: 'Montserrat',
    fontSize: 9.5,
    color: C.ink,
    backgroundColor: C.white,
    paddingTop: 38,
    paddingBottom: 34,
  },
  accentBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: C.gold },
  header: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 38, paddingLeft: ML, paddingRight: MR,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: 0.5, borderBottomColor: C.rule, borderBottomStyle: 'solid',
  },
  headerLogo: { fontSize: 7, fontWeight: 700, letterSpacing: 2.2, color: C.navy },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  headerSection: { fontSize: 6.5, fontWeight: 500, letterSpacing: 1.5, color: C.muted, textTransform: 'uppercase', marginRight: 12 },
  headerNum: { fontSize: 6.5, fontWeight: 700, color: C.navy, letterSpacing: 0.8 },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0, height: 30, paddingLeft: ML, paddingRight: MR,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderTopWidth: 0.5, borderTopColor: C.rule, borderTopStyle: 'solid',
  },
  footerL: { fontSize: 6.5, fontWeight: 400, color: C.muted },
  footerR: { fontSize: 6.5, fontWeight: 700, color: C.navy, letterSpacing: 1.5 },

  body: { paddingLeft: ML, paddingRight: MR },
  bas: { paddingLeft: ML, paddingRight: MR, marginTop: 'auto', paddingBottom: 16 },
  rubrique: {
    fontSize: 7, fontWeight: 700, letterSpacing: 1.5, color: C.navy, textTransform: 'uppercase',
    paddingBottom: 6, borderBottomWidth: 1.2, borderBottomColor: C.navy, borderBottomStyle: 'solid', marginBottom: 10,
  },
  titrePage: { fontSize: 21, fontWeight: 900, color: C.navy, letterSpacing: -0.4, lineHeight: 1.15, marginBottom: 6 },
  chapo: { fontSize: 9.5, color: C.muted, lineHeight: 1.5, marginBottom: 18 },
  texte: { fontSize: 9.5, color: C.ink, lineHeight: 1.55 },
  fort: { fontWeight: 700, color: C.navy },
  petit: { fontSize: 7.5, color: C.muted, lineHeight: 1.45 },
  etiquette: { fontSize: 7, fontWeight: 700, letterSpacing: 1.3, color: C.muted, textTransform: 'uppercase', marginBottom: 6 },

  // Bandeau navy texturé (hero de page)
  band: { position: 'relative', paddingTop: 24, paddingBottom: 24, paddingLeft: ML, paddingRight: MR },
  bandEyebrow: { fontSize: 7, fontWeight: 700, letterSpacing: 1.6, color: C.bleu, textTransform: 'uppercase', marginBottom: 8 },
  bandTitre: { fontSize: 15, fontWeight: 700, letterSpacing: 0.6, color: C.white, textTransform: 'uppercase', marginBottom: 18 },
  kpiRow: { flexDirection: 'row' },
  kpi: { flex: 1, paddingRight: 12 },
  kpiLabel: { fontSize: 7, fontWeight: 700, letterSpacing: 1.3, color: C.bleu, textTransform: 'uppercase', marginBottom: 8 },
  kpiValue: { fontWeight: 900, color: C.white, letterSpacing: -0.8, lineHeight: 1.05 },
  kpiUnit: { fontWeight: 400, color: C.bleu },
  kpiNote: { fontSize: 7.5, color: C.bleu, marginTop: 5 },

  // Lignes de tableau (comme les flux de la fiche)
  ligne: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: 6.5, paddingBottom: 6.5, borderBottomWidth: 0.5, borderBottomColor: C.rule, borderBottomStyle: 'solid',
  },
  ligneTotal: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: 8, paddingBottom: 4, borderTopWidth: 1.2, borderTopColor: C.navy, borderTopStyle: 'solid',
  },
  ligneLabel: { fontSize: 9, color: C.ink },
  ligneSous: { fontSize: 7, color: C.muted, marginTop: 1 },
  ligneValeur: { fontSize: 9, fontWeight: 700, color: C.navy },
  totalLabel: { fontSize: 10.5, fontWeight: 700, color: C.navy },
  totalValeur: { fontSize: 11, fontWeight: 900, color: C.navy },

  // Tableaux à colonnes (échéancier, projection)
  thRow: { flexDirection: 'row', paddingBottom: 5, borderBottomWidth: 0.5, borderBottomColor: C.rule, borderBottomStyle: 'solid' },
  th: { fontSize: 7, fontWeight: 700, letterSpacing: 0.8, color: C.muted, textTransform: 'uppercase' },
  tdRow: { flexDirection: 'row', paddingTop: 5, paddingBottom: 5, borderBottomWidth: 0.5, borderBottomColor: C.rule, borderBottomStyle: 'solid' },
  td: { fontSize: 8.5, color: C.ink },
  tdFort: { fontSize: 8.5, fontWeight: 700, color: C.navy },

  // Encadré papier à deux volets (loyer d'équilibre, bilan de fin de crédit)
  encadre: { flexDirection: 'row', backgroundColor: C.paper, paddingTop: 16, paddingBottom: 16, paddingLeft: 20, paddingRight: 20 },
  encadreGauche: { paddingRight: 16, borderRightWidth: 0.5, borderRightColor: C.pierre, borderRightStyle: 'solid' },
  encadreChiffre: { fontWeight: 900, color: C.navy, letterSpacing: -0.6 },
})
