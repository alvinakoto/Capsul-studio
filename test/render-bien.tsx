/**
 * Page « Le bien » de la fiche : pires cas, avec de fausses photos (aucune base, aucun fichier).
 *
 *   npx tsx test/render-bien.tsx [dossier-de-sortie]
 *
 * Vérifie que chaque cas tient sur une seule page : react-pdf ajoute sans erreur une page blanche quand la
 * colonne droite (caractéristiques, surfaces en plus, carte de localisation) descend trop bas. Cas : description
 * de 400 caractères en 4 paragraphes, 6 photos, carte, adresse et ville longues, 0 à 5 surfaces en plus, nom
 * libre de 24 caractères, immeuble de 8 lots de 6 typologies. Les PDF sont écrits dans le dossier donné (par
 * défaut, aucun) pour les regarder.
 */
import { renderToBuffer, Document } from '@react-pdf/renderer'
import React from 'react'
import { deflateSync } from 'zlib'
import { mkdirSync, writeFileSync } from 'fs'
import path from 'path'
import { registerFonts } from '../lib/pdf/common/fonts'
import PageBien from '../lib/pdf/components/PageBien'
import type { FicheData } from '../lib/pdf/types'

// PNG uni, sans dépendance
function png(largeur: number, hauteur: number, [r, g, b]: [number, number, number]): string {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const o of buf) c = crcTable[(c ^ o) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const bloc = (type: string, data: Buffer) => {
    const t = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const longueur = Buffer.alloc(4); longueur.writeUInt32BE(data.length)
    const somme = Buffer.alloc(4); somme.writeUInt32BE(crc(t))
    return Buffer.concat([longueur, t, somme])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(largeur, 0); ihdr.writeUInt32BE(hauteur, 4); ihdr[8] = 8; ihdr[9] = 2
  const ligne = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: largeur }, () => [r, g, b]).flat())])
  const brut = Buffer.concat(Array.from({ length: hauteur }, () => ligne))
  const fichier = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc('IHDR', ihdr), bloc('IDAT', deflateSync(brut)), bloc('IEND', Buffer.alloc(0))])
  return 'data:image/png;base64,' + fichier.toString('base64')
}

const photo = png(400, 300, [150, 140, 120])
const carte = png(300, 300, [200, 210, 190])
const description = [
  'Appartement traversant au premier étage d’un immeuble bourgeois du secteur Barbâtre, très lumineux.',
  'Trois chambres après travaux, séjour ouvert sur cuisine équipée, salle d’eau refaite à neuf.',
  'À cinq minutes à pied du campus et des commerces, tramway en bas de la rue, gare à dix minutes.',
  'Cave privative et place de stationnement en sous-sol, copropriété bien tenue de douze lots.',
].join('\n\n').slice(0, 400)
const surfaces = [
  { type: 'au_sol', m2: 99999.9 }, { type: 'terrain', m2: 12500 }, { type: 'combles', m2: 2000.5 },
  { type: 'parking', m2: 1250.5 }, { type: 'autre', m2: 9999.5, libelle: 'Dépendance aménageable' },
]

const projet = {
  id: 'test', name: 'test', adresse: '128 boulevard du Général de Gaulle prolongé', ville: 'Châlons-en-Champagne',
  ville_infos: null, city: 'Châlons-en-Champagne', surface_m2: 9999.5, surface_type: 'habitable', surfaces: [],
  type_bien: 'T4', dpe_actuel: 'E', dpe_apres_travaux: 'C', description_bien: description,
  travaux: 135000, mobilier: 11000, charges_copro_annuelles: 1500, taxe_fonciere: 1804,
} as unknown as FicheData['project']
const base = {
  project: projet, chargeNom: 'Prénom NOM', mainPhotoUrl: photo, mainPhotoLegende: null, localisationPhotoUrl: carte,
  secondaryPhotos: Array.from({ length: 6 }, () => ({ url: photo })), immeuble: null,
} as unknown as FicheData
const avec = (champs: Record<string, unknown>, autres: Partial<FicheData> = {}) =>
  ({ ...base, ...autres, project: { ...projet, ...champs } }) as FicheData

const lots = ['studio', 'T1', 'T2', 'T3', 'T4', 'T5', 'studio', 'T2']
  .map((typeBien, i) => ({ id: String(i), libelle: '', typeBien, surfaceM2: 30, dpeActuel: null, dpeVise: null }))

const cas: Array<[string, FicheData]> = [
  ...[0, 1, 2, 3, 4, 5].map((n): [string, FicheData] => [`bien-${n}-surfaces`, avec({ surfaces: surfaces.slice(0, n) })]),
  ['adresse-3-lignes', avec({ adresse: '128 boulevard du Général de Gaulle prolongé, résidence Les Jardins', surfaces })],
  ['ville-30-caracteres', avec({ city: 'Saint-Germain-des-Fossés-Ouest', surfaces })],
  ['sans-type-ni-surface', avec({ surface_type: null })],
  ['immeuble-8-lots', avec({ type_bien: 'immeuble', surface_type: null, surfaces }, { immeuble: { saisie: { lots } } } as unknown as Partial<FicheData>)],
]

async function main() {
  registerFonts()
  const sortie = process.argv[2]
  if (sortie) mkdirSync(sortie, { recursive: true })
  let echecs = 0
  for (const [nom, data] of cas) {
    const pdf = await renderToBuffer(<Document><PageBien data={data} pageNumber={3} /></Document>)
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length
    if (sortie) writeFileSync(path.join(sortie, `${nom}.pdf`), pdf)
    if (pages === 1) console.log(`✓ ${nom} : 1 page`)
    else { console.error(`❌ ${nom} : ${pages} pages`); echecs++ }
  }
  if (echecs > 0) process.exit(1)
}
main()
