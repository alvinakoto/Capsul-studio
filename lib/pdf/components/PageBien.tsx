import React from 'react'
import { Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer'
import { colors, sizes, common, DPE_BG } from '../common/styles'
import { FicheData } from '../types'
import { compositionLots } from '@/lib/data/immeuble'
import { euros, m2, pageNum } from '../helpers'
import { libelleSurface, libelleSurfacePrincipale, lireSurfaces, lireTypeSurfacePrincipale } from '@/lib/data/surfaces'
import { LIBELLE_DPE_VISE } from '../common/mentions'

const s = StyleSheet.create({
  page: {
    ...common.page,
    paddingBottom: 32,
  },

  // ─── Photo principale ─────────────────────────────────────────────────────
  photo: {
    width: '100%',
    height: 240,
    objectFit: 'cover',
  },
  photoFallback: {
    width: '100%',
    height: 240,
    backgroundColor: '#c4c0b8',
  },
  photoCaption: {
    position: 'absolute',
    bottom: 12,
    left: sizes.marginAccent,
    fontSize: 6,
    fontWeight: 500,
    letterSpacing: 1,
    color: 'rgba(255,255,255,0.75)',
    textTransform: 'uppercase',
  },

  // ─── Corps ────────────────────────────────────────────────────────────────
  body: {
    paddingLeft: sizes.marginAccent,
    paddingRight: sizes.margin,
    paddingTop: 22,
    flex: 1,
    flexDirection: 'row',
    gap: 28,
  },
  colLeft: {
    flex: 1,
  },
  colRight: {
    width: 148,
  },

  // ─── Description ──────────────────────────────────────────────────────────
  descText: {
    fontSize: 9,
    fontWeight: 400,
    color: '#3f3d3a',
    lineHeight: 1.7,
    marginBottom: 18,
  },

  // ─── Grille photos ────────────────────────────────────────────────────────
  // 2 rangées de 3 (max 6 photos, imposé à l'upload). La localisation est
  // passée en colonne droite pour laisser à cette grille toute la largeur et
  // la hauteur de la colonne gauche (cf. incident débordement, sept. 2026 :
  // les deux rangées + la carte ne tenaient plus ensemble dans la colonne).
  thumbGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  thumb: {
    flexGrow: 0,
    flexShrink: 0,
    width: '31.5%',
    aspectRatio: 1.33,
    borderRadius: 3,
    backgroundColor: '#c4c0b8',
    objectFit: 'cover',
  },

  // ─── Localisation (colonne droite) ───────────────────────────────────────
  locaAdresse: {
    fontSize: 8,
    fontWeight: 700,
    color: colors.navy,
    marginTop: 2,
    marginBottom: 6,
    lineHeight: 1.3,
    // Au-delà, la colonne déborde sur une page blanche (6 fiches sur 48 avec une carte en décembre 2026
    // avaient une adresse sur 2 lignes) : la place de 2 lignes est comptée, jamais plus
    maxLines: 2,
    textOverflow: 'ellipsis',
  },
  locaPhoto: {
    width: '100%',
    height: 140,
    borderRadius: 4,
    objectFit: 'cover',
  },

  // ─── Specs ────────────────────────────────────────────────────────────────
  specItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    // Espacement vertical : densite(), selon le nombre de surfaces en plus
    borderBottomWidth: 0.5,
    borderBottomColor: colors.rule,
    borderBottomStyle: 'solid',
  },
  specKey: {
    flexShrink: 0,
    marginRight: 8,
    fontSize: 7,
    fontWeight: 400,
    color: colors.muted,
  },
  // Une valeur trop longue (composition d'un immeuble de 8 lots, nom de ville) passe à la ligne au lieu de
  // chevaucher son libellé et de sortir de la colonne
  specVal: {
    flex: 1,
    textAlign: 'right',
    fontSize: 7.5,
    fontWeight: 700,
    color: colors.navy,
  },
  // Surfaces en plus, sous la surface principale et avec elle jusqu'au filet
  specSous: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 8,
    paddingTop: 2,
    paddingBottom: 2,
  },
  specSousKey: {
    flex: 1,
    marginRight: 6,
    fontSize: 6.5,
    fontWeight: 400,
    color: colors.muted,
    // Nom libre de 24 caractères au plus (lib/data/surfaces.ts), qui tient sur une ligne : filet de sécurité
    maxLines: 1,
    textOverflow: 'ellipsis',
  },
  specSousVal: {
    flexShrink: 0,
    fontSize: 7,
    fontWeight: 700,
    color: colors.navy,
  },
  dpeBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 2,
    fontSize: 8,
    fontWeight: 900,
    color: colors.white,
  },
})

interface Props {
  data: FicheData
  pageNumber: number
}

/**
 * Espacement des caractéristiques et hauteur de la carte selon le nombre de surfaces en plus (décembre 2026).
 * La colonne droite est la plus chargée de la page : avec la carte et une adresse sur 2 lignes, sans surface en
 * plus, son bas est à 55 pt du texte du pied de page, et react-pdf ajoute une page blanche dès qu'il en reste
 * moins de 44 (mesuré). Chaque surface en plus prend 12,6 pt : l'espacement des lignes passe de 7 à 6 pt (1 ou
 * 2 surfaces) puis à 5 pt, et la carte rend le reste, pour que la colonne ne descende jamais plus bas que sans
 * surface en plus (carte de 111 pt avec 5 surfaces). Mesuré par rendu sur les pires cas : test/render-bien.tsx,
 * à relancer après toute modification de la page.
 */
function densite(nbSous: number, nbLignes: number): { pad: number; hCarte: number } {
  if (nbSous <= 0) return { pad: 7, hCarte: 140 }
  const pad = nbSous <= 2 ? 6 : 5
  const ajout = 2 + 12.6 * nbSous           // hauteur des surfaces en plus
  const gagne = 2 * nbLignes * (7 - pad)    // gagné sur l'espacement des lignes
  return { pad, hCarte: 140 - Math.max(0, Math.ceil(ajout - gagne)) }
}

export default function PageBien({ data, pageNumber }: Props) {
  const { project, mainPhotoUrl, mainPhotoLegende, localisationPhotoUrl, secondaryPhotos } = data

  // Immeuble détaillé : composition à la place du DPE, détaillé lot par lot page « Les lots »
  const lots = data.immeuble?.saisie.lots ?? []
  // Surface principale (type : habitable, Carrez, ou « Surface » sans précision ; jamais pour un immeuble
  // détaillé, dont la surface est celle des lots) et surfaces en plus, juste en dessous
  const typePrincipal = lots.length > 0 ? null : lireTypeSurfacePrincipale(project.surface_type)
  const sous = lireSurfaces(project.surfaces, typePrincipal).map((x) => ({ k: libelleSurface(x), v: m2(x.m2) }))
  const specs: { k: string; v: string | null; isDpe?: boolean; sous?: { k: string; v: string }[] }[] = [
    ...(lots.length > 0
      ? [
          { k: 'Type', v: 'Immeuble' },
          { k: 'Surface', v: [project.surface_m2 ? m2(project.surface_m2) : null, `${lots.length} lots`].filter(Boolean).join(' · '), sous },
          { k: 'Ville', v: project.city },
          { k: 'Composition', v: compositionLots(lots) },
        ]
      : [
          { k: 'Type', v: project.type_bien ?? '—' },
          { k: libelleSurfacePrincipale(typePrincipal), v: project.surface_m2 ? m2(project.surface_m2) : '—', sous },
          { k: 'Ville', v: project.city },
          { k: 'DPE actuel', v: project.dpe_actuel ?? null, isDpe: true },
          { k: LIBELLE_DPE_VISE, v: project.dpe_apres_travaux ?? null, isDpe: true },
        ]),
    { k: 'Travaux prévus', v: project.travaux ? euros(project.travaux) : '—' },
    { k: 'Ameublement', v: project.mobilier ? euros(project.mobilier) : '—' },
    { k: 'Charges copro', v: project.charges_copro_annuelles ? `${euros(project.charges_copro_annuelles)}/an` : '—' },
    { k: 'Taxe foncière', v: project.taxe_fonciere ? `${euros(project.taxe_fonciere)}/an` : '—' },
  ]

  const { pad, hCarte } = densite(sous.length, specs.length)

  const footerLabel = [project.adresse, project.city].filter(Boolean).join(' · ')
  const description = project.description_bien?.trim() || null
  const adresseComplete = [project.adresse, project.city].filter(Boolean).join(', ')

  return (
    <Page size="A4" style={s.page}>
      <View style={common.accentBar} />

      {/* Header */}
      <View style={common.header}>
        <Text style={common.headerLogo}>CAPSUL</Text>
        <View style={common.headerRight}>
          <Text style={common.eyebrow}>Le bien</Text>
          <Text style={common.pageNum}>{pageNum(pageNumber)}</Text>
        </View>
      </View>

      {/* Photo principale */}
      <View style={{ position: 'relative' }}>
        {mainPhotoUrl ? (
          <Image src={mainPhotoUrl} style={s.photo} />
        ) : (
          <View style={s.photoFallback} />
        )}
        {(mainPhotoLegende || mainPhotoUrl) && (
          <Text style={s.photoCaption}>
            {mainPhotoLegende || 'Vue intérieure'}
          </Text>
        )}
      </View>

      {/* Corps */}
      <View style={s.body}>

        {/* Colonne gauche */}
        <View style={s.colLeft}>
          {/* Description omise si le chargé ne l'a pas écrite : l'ancien texte par
              défaut affirmait des qualités non vérifiées (commodités, transports,
              investissement « rentable »), décembre 2026 */}
          {description && (
            <>
              <Text style={common.secLabel}>Description</Text>
              <Text style={s.descText}>{description}</Text>
            </>
          )}

          {secondaryPhotos.length > 0 && (
            <>
              <Text style={common.secLabel}>Photos supplémentaires</Text>
              <View style={s.thumbGrid}>
                {secondaryPhotos.slice(0, 6).map((p, i) => (
                  <Image key={i} src={p.url} style={s.thumb} />
                ))}
              </View>
            </>
          )}
        </View>

        {/* Colonne droite — specs + localisation */}
        <View style={s.colRight}>
          <Text style={common.secLabel}>Caractéristiques</Text>
          <View style={{ marginTop: 10 }}>
            {specs.map((spec, i) => (
              <View key={i} style={[s.specItem, { paddingTop: pad, paddingBottom: pad }]}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={s.specKey}>{spec.k}</Text>
                    {spec.isDpe && spec.v ? (
                      <Text style={[s.dpeBadge, { backgroundColor: DPE_BG[spec.v] ?? colors.muted }]}>
                        {spec.v}
                      </Text>
                    ) : (
                      <Text style={s.specVal}>{spec.v || '—'}</Text>
                    )}
                  </View>
                  {spec.sous && spec.sous.length > 0 && (
                    <View style={{ marginTop: 2 }}>
                      {spec.sous.map((x, j) => (
                        <View key={j} style={s.specSous}>
                          <Text style={s.specSousKey}>{x.k}</Text>
                          <Text style={s.specSousVal}>{x.v}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            ))}
          </View>

          {localisationPhotoUrl && (
            <View style={{ marginTop: 16 }}>
              <Text style={common.secLabel}>Localisation</Text>
              {adresseComplete ? <Text style={s.locaAdresse}>{adresseComplete}</Text> : null}
              <Image src={localisationPhotoUrl} style={[s.locaPhoto, { height: hCarte }]} />
            </View>
          )}
        </View>

      </View>

      {/* Footer */}
      <View style={common.footer}>
        <Text style={common.footerL}>{footerLabel} · Préparé par {data.chargeNom}</Text>
        <Text style={common.footerR}>Capsul France</Text>
      </View>
    </Page>
  )
}