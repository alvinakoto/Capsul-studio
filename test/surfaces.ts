// Surfaces multiples d'une fiche (lib/data/surfaces.ts). Lancer avec : npx tsx test/surfaces.ts
//   1. Les règles suivent les contraintes de la migration surfaces_multiples (types, nombre, nom, surface).
//   2. Lecture tolérante de la colonne, préparation de l'enregistrement.
//   3. Types proposés, nouvelle ligne, échange avec la surface principale.
//   4. Libellés et formats (écran et PDF).
// Lit la migration par son nom : aucun accès à la base.

import { existsSync, readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import {
  LIBELLE_SURFACE_MAX, M2_MAX, MAX_SURFACES_SUP, TYPES_SURFACE, TYPES_SURFACE_PRINCIPALE,
  changerTypePrincipal, libelleSurface, libelleSurfacePrincipale, lireSurfaces, lireTypeSurfacePrincipale,
  nouvelleSurface, surfacesPourEnregistrement, surfacesVersSaisie, typesDisponibles, type SurfaceSaisie,
} from '../lib/data/surfaces'
import { m2 as m2Pdf } from '../lib/pdf/helpers'
import { m2 as m2Ecran } from '../lib/utils/format'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}

// ─── 1. Règles de la migration ────────────────────────────────────────────────

// Sur main, les migrations ne sont pas dans le dépôt (elles vivent sur la branche de la v2) : partie sautée
const DOSSIER = join(__dirname, '..', 'supabase', 'migrations')
const fichiers = existsSync(DOSSIER) ? readdirSync(DOSSIER).filter((f) => f.endsWith('_surfaces_multiples.sql')) : []
if (existsSync(DOSSIER)) verifier('Une seule migration surfaces_multiples', fichiers.length, 1)
else console.log('(migrations absentes du dépôt : règles de la base non comparées)')
const sql = fichiers.length ? readFileSync(join(DOSSIER, fichiers[0]), 'utf8') : ''
if (sql) {

const typesSql = sql.match(/like_regex "\^\(([a-z_|]+)\)\$"/)?.[1].split('|') ?? []
verifier('Types de la contrainte = TYPES_SURFACE, dans le même ordre', typesSql, [...TYPES_SURFACE])
const principauxSql = [...(sql.match(/surface_type in \(([^)]*)\)/)?.[1].matchAll(/'([a-z_]+)'/g) ?? [])].map((m) => m[1])
verifier('Types de la surface principale = TYPES_SURFACE_PRINCIPALE', principauxSql, [...TYPES_SURFACE_PRINCIPALE])
verifier('Nombre de surfaces = MAX_SURFACES_SUP', Number(sql.match(/jsonb_array_length\(surfaces\) <= (\d+)/)?.[1]), MAX_SURFACES_SUP)
verifier('Longueur du nom = LIBELLE_SURFACE_MAX', Number(sql.match(/@\.libelle like_regex "\^\.\{1,(\d+)\}\$"/)?.[1]), LIBELLE_SURFACE_MAX)
verifier('Surface maximale = M2_MAX', Number(sql.match(/@\.m2 > ([\d.]+)/)?.[1]), M2_MAX)
verifier('Bornes de verrouillage en tête',
  sql.split('\n').filter((l) => l.trim() && !l.startsWith('--')).slice(0, 2),
  ["set local lock_timeout = '5s';", "set local transaction_timeout = '6s';"])
}

// ─── 2. Lecture et enregistrement ─────────────────────────────────────────────

verifier('Colonne absente : aucune surface', lireSurfaces(undefined), [])
verifier('Objet au lieu d’une liste : aucune surface', lireSurfaces({ type: 'cave', m2: 8 }), [])
verifier('Entrées invalides écartées', lireSurfaces([
  null, 12, 'cave', { type: 'piscine', m2: 30 }, { type: 'cave' }, { type: 'cave', m2: '8' }, { type: 'cave', m2: 0 },
  { type: 'cave', m2: -3 }, { type: 'terrain', m2: 100_000 }, { type: 'balcon', m2: Number.NaN }, { type: 'loggia', m2: 4 },
]), [{ type: 'loggia', m2: 4 }])
verifier('Un exemplaire par type, le premier', lireSurfaces([{ type: 'cave', m2: 8 }, { type: 'cave', m2: 12 }]), [{ type: 'cave', m2: 8 }])
verifier('« Autre » plusieurs fois', lireSurfaces([{ type: 'autre', m2: 8, libelle: 'Cour' }, { type: 'autre', m2: 3, libelle: 'Puits' }]),
  [{ type: 'autre', m2: 8, libelle: 'Cour' }, { type: 'autre', m2: 3, libelle: 'Puits' }])
verifier('Jamais le type de la surface principale', lireSurfaces([{ type: 'carrez', m2: 45 }, { type: 'au_sol', m2: 60 }], 'carrez'),
  [{ type: 'au_sol', m2: 60 }])
verifier('Ordre du catalogue, « autre » à la fin dans l’ordre de saisie', lireSurfaces([
  { type: 'autre', m2: 1, libelle: 'B' }, { type: 'cave', m2: 8 }, { type: 'autre', m2: 2, libelle: 'A' }, { type: 'carrez', m2: 45 }, { type: 'balcon', m2: 4 },
]).map((s) => s.libelle ?? s.type), ['carrez', 'balcon', 'cave', 'B', 'A'])
verifier('5 au plus', lireSurfaces(TYPES_SURFACE.map((type) => ({ type, m2: 10 }))).length, MAX_SURFACES_SUP)
verifier('Arrondi au dixième', lireSurfaces([{ type: 'terrain', m2: 1250.46 }]), [{ type: 'terrain', m2: 1250.5 }])
verifier('Nom gardé pour « autre » seulement, nettoyé et borné', lireSurfaces([
  { type: 'cave', m2: 8, libelle: 'Ignoré' }, { type: 'autre', m2: 5, libelle: '  ' + 'x'.repeat(40) + '  ' },
]), [{ type: 'cave', m2: 8 }, { type: 'autre', m2: 5, libelle: 'x'.repeat(LIBELLE_SURFACE_MAX) }])
verifier('« Autre » sans nom : pas de clé libelle', lireSurfaces([{ type: 'autre', m2: 5, libelle: '   ' }]), [{ type: 'autre', m2: 5 }])

const saisie: SurfaceSaisie[] = [
  { cle: 'a', type: 'balcon', m2: 6, libelle: 'ignoré' },
  { cle: 'b', type: 'cave', m2: '', libelle: '' },
  { cle: 'c', type: 'autre', m2: 12, libelle: ' Cour ' },
  { cle: 'd', type: 'carrez', m2: 44.95, libelle: '' },
]
verifier('Enregistrement : lignes vides retirées, ordre du catalogue, au dixième', surfacesPourEnregistrement(saisie, 'habitable'),
  [{ type: 'carrez', m2: 45 }, { type: 'balcon', m2: 6 }, { type: 'autre', m2: 12, libelle: 'Cour' }])
verifier('Relecture pour la saisie : mêmes valeurs, nom vide hors « autre »',
  surfacesVersSaisie(lireSurfaces([{ type: 'balcon', m2: 6 }, { type: 'autre', m2: 12, libelle: 'Cour' }])).map(({ type, m2, libelle }) => ({ type, m2, libelle })),
  [{ type: 'balcon', m2: 6, libelle: '' }, { type: 'autre', m2: 12, libelle: 'Cour' }])
verifier('Clés de saisie distinctes', new Set(surfacesVersSaisie([{ type: 'cave', m2: 1 }, { type: 'parking', m2: 2 }]).map((s) => s.cle)).size, 2)
verifier('Type principal lu : codes connus seulement', [lireTypeSurfacePrincipale('carrez'), lireTypeSurfacePrincipale('au_sol'), lireTypeSurfacePrincipale(null)],
  ['carrez', null, null])

// ─── 3. Types proposés, nouvelle ligne, échange ───────────────────────────────

verifier('Types proposés : ni la principale ni un type pris, « autre » toujours',
  typesDisponibles([{ type: 'carrez' }, { type: 'autre' }], null, 'habitable'),
  ['au_sol', 'balcon', 'loggia', 'terrasse', 'jardin', 'terrain', 'cave', 'parking', 'combles', 'autre'])
verifier('Types proposés à une ligne : le sien compris',
  typesDisponibles([{ type: 'carrez' }, { type: 'balcon' }], 0, 'habitable').slice(0, 2), ['carrez', 'au_sol'])
verifier('Immeuble (sans type principal) : habitable proposé', typesDisponibles([], null, null)[0], 'habitable')
verifier('Nouvelle ligne : premier type libre', nouvelleSurface([{ type: 'carrez' }], 'habitable').type, 'au_sol')
verifier('Nouvelle ligne : vide', (({ m2, libelle }) => ({ m2, libelle }))(nouvelleSurface([], 'habitable')), { m2: '', libelle: '' })

const liste = (): SurfaceSaisie[] => [{ cle: 'x', type: 'carrez', m2: 68, libelle: '' }, { cle: 'y', type: 'balcon', m2: 6, libelle: '' }]
verifier('Principale passée en Carrez : échange avec la surface Carrez',
  changerTypePrincipal({ type: 'habitable', m2: 72 }, liste(), 'carrez'),
  { type: 'carrez', m2: 68, saisie: [{ cle: 'x', type: 'habitable', m2: 72, libelle: '' }, { cle: 'y', type: 'balcon', m2: 6, libelle: '' }] })
verifier('Principale sans type passée en Carrez : l’ancienne devient « Autre surface »',
  changerTypePrincipal({ type: null, m2: 72 }, liste(), 'carrez').saisie[0], { cle: 'x', type: 'autre', m2: 72, libelle: '' })
verifier('Sans surface de ce type : seule la principale change',
  changerTypePrincipal({ type: 'carrez', m2: 72 }, liste().slice(1), 'habitable'),
  { type: 'habitable', m2: 72, saisie: [{ cle: 'y', type: 'balcon', m2: 6, libelle: '' }] })

// ─── 4. Libellés et formats ───────────────────────────────────────────────────

verifier('Principale sans type : « Surface »', libelleSurfacePrincipale(null), 'Surface')
verifier('Principale Carrez', libelleSurfacePrincipale('carrez'), 'Surface Carrez')
verifier('Libellé d’un type', libelleSurface({ type: 'parking' }), 'Garage ou parking')
verifier('Libellé d’une autre surface nommée', libelleSurface({ type: 'autre', libelle: 'Cour' }), 'Cour')
verifier('Libellé d’une autre surface sans nom', libelleSurface({ type: 'autre' }), 'Autre surface')
verifier('PDF : surfaces au format français, sans espace insécable', [m2Pdf(72), m2Pdf(72.5), m2Pdf(1200), m2Pdf(null)],
  ['72 m²', '72,5 m²', '1 200 m²', '—'])
verifier('Écran : unité accrochée par une espace insécable', m2Ecran(1200.5), '1 200,5 m²')

if (echecs > 0) {
  console.error(`\n${echecs} échec(s) sur ${verifications} vérifications.`)
  process.exit(1)
}
console.log(`✓ Surfaces : ${verifications} vérifications.`)
