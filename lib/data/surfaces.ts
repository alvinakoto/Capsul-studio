/**
 * Surfaces d'un bien (décembre 2026, demande d'Alvin : « pour les combles, avoir du Carrez »).
 *
 * - Surface principale : `projects.surface_m2`, celle des cartes, de l'en-tête, de la couverture et des
 *   suggestions de scénario. Son type est dans `projects.surface_type` : habitable (par défaut pour une nouvelle
 *   fiche) ou Carrez ; vide = « Surface » sans précision (fiches d'avant, ou type inconnu du chargé).
 * - Surfaces en plus : `projects.surfaces` (JSONB, `SurfaceSup[]`), jusqu'à 5, détaillées sur la page « Le bien »
 *   de la fiche, sous la surface principale. Un immeuble détaillé lot par lot garde la surface de ses lots comme
 *   surface principale (sans type) et peut avoir des surfaces en plus (terrain, caves…).
 *
 * Carrez (vente d'un lot de copropriété) et habitable (bail, loi Boutin) ne comptent que les parties d'au moins
 * 1,80 m de haut ; la surface au sol compte tout, combles compris.
 *
 * La base refuse ce que cette lecture écarte (contraintes `projects_surface_type_check` et
 * `projects_surfaces_check`) : liste, types, nombre et longueurs vont ensemble. Importer, ne jamais recopier.
 */

export const TYPES_SURFACE_PRINCIPALE = ['habitable', 'carrez'] as const
export type TypeSurfacePrincipale = (typeof TYPES_SURFACE_PRINCIPALE)[number]

/** Ordre d'affichage sur la fiche : surfaces du logement, extérieurs, annexes, puis les autres. */
export const TYPES_SURFACE = [
  'habitable', 'carrez', 'au_sol',
  'balcon', 'loggia', 'terrasse', 'jardin', 'terrain',
  'cave', 'parking', 'combles',
  'autre',
] as const
export type TypeSurface = (typeof TYPES_SURFACE)[number]

const LIBELLES: Record<TypeSurface, string> = {
  habitable: 'Surface habitable',
  carrez: 'Surface Carrez',
  au_sol: 'Surface au sol',
  balcon: 'Balcon',
  loggia: 'Loggia',
  terrasse: 'Terrasse',
  jardin: 'Jardin',
  terrain: 'Terrain',
  cave: 'Cave',
  parking: 'Garage ou parking',
  combles: 'Combles non aménagés',
  autre: 'Autre surface',
}

/** Surface en plus, telle qu'enregistrée. `libelle` : nom saisi pour le type « autre » seulement. */
export interface SurfaceSup {
  type: TypeSurface
  m2: number
  libelle?: string
}

/** Ligne de saisie du wizard : m² vide pendant la frappe ; `cle` sert à l'affichage, jamais enregistrée. */
export interface SurfaceSaisie {
  cle: string
  type: TypeSurface
  m2: number | ''
  libelle: string
}

export const MAX_SURFACES_SUP = 5
export const LIBELLE_SURFACE_MAX = 24
/** Comme `surface_m2` (numeric(6,1)). */
export const M2_MAX = 99_999.9

export function estTypeSurface(v: unknown): v is TypeSurface {
  return typeof v === 'string' && (TYPES_SURFACE as readonly string[]).includes(v)
}

export function estTypeSurfacePrincipale(v: unknown): v is TypeSurfacePrincipale {
  return typeof v === 'string' && (TYPES_SURFACE_PRINCIPALE as readonly string[]).includes(v)
}

/** Type de la surface principale lu en base ; null = non précisé. */
export function lireTypeSurfacePrincipale(brut: unknown): TypeSurfacePrincipale | null {
  return estTypeSurfacePrincipale(brut) ? brut : null
}

export function libelleTypeSurface(type: TypeSurface): string {
  return LIBELLES[type]
}

/** « Surface » sans type : fiches d'avant décembre 2026, ou type inconnu du chargé. */
export function libelleSurfacePrincipale(type: TypeSurfacePrincipale | null | undefined): string {
  return type ? LIBELLES[type] : 'Surface'
}

/** Libellé d'une surface en plus : le nom saisi pour « autre », sinon celui du type. */
export function libelleSurface(s: Pick<SurfaceSup, 'type' | 'libelle'>): string {
  const nom = s.type === 'autre' ? s.libelle?.trim() : ''
  return nom || LIBELLES[s.type]
}

function m2Valide(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= M2_MAX
}

const arrondi = (v: number) => Math.round(v * 10) / 10

/** Ordre du catalogue ; les « autre » gardent leur ordre de saisie (tri stable). */
function trier<T extends { type: TypeSurface }>(liste: T[]): T[] {
  return [...liste].sort((a, b) => TYPES_SURFACE.indexOf(a.type) - TYPES_SURFACE.indexOf(b.type))
}

/**
 * Lecture tolérante de `projects.surfaces` : entrées valides seulement, un exemplaire par type (sauf « autre »),
 * jamais le type de la surface principale, au plus 5, dans l'ordre du catalogue.
 */
export function lireSurfaces(brut: unknown, typePrincipal?: TypeSurfacePrincipale | null): SurfaceSup[] {
  if (!Array.isArray(brut)) return []
  const vus = new Set<TypeSurface>()
  const res: SurfaceSup[] = []
  for (const e of brut) {
    if (!e || typeof e !== 'object') continue
    const { type, m2, libelle } = e as Record<string, unknown>
    if (!estTypeSurface(type) || !m2Valide(m2) || type === typePrincipal) continue
    if (type !== 'autre') {
      if (vus.has(type)) continue
      vus.add(type)
    }
    const nom = type === 'autre' && typeof libelle === 'string' ? libelle.trim().slice(0, LIBELLE_SURFACE_MAX) : ''
    res.push(nom ? { type, m2: arrondi(m2), libelle: nom } : { type, m2: arrondi(m2) })
  }
  return trier(res).slice(0, MAX_SURFACES_SUP)
}

/** Saisie → colonne : lignes sans surface retirées, au dixième, libellé gardé pour « autre » seulement. */
export function surfacesPourEnregistrement(saisie: SurfaceSaisie[], typePrincipal: TypeSurfacePrincipale | null): SurfaceSup[] {
  return lireSurfaces(
    saisie.map((s) => ({ type: s.type, m2: s.m2 === '' ? null : s.m2, libelle: s.libelle })),
    typePrincipal,
  )
}

let compteur = 0
/** Clé d'affichage d'une ligne de saisie (stable tant que la ligne existe). */
export function cleSurface(): string {
  compteur += 1
  return `surface-${Date.now().toString(36)}-${compteur}`
}

/** Colonne → saisie (modification d'une fiche). */
export function surfacesVersSaisie(surfaces: SurfaceSup[]): SurfaceSaisie[] {
  return surfaces.map((s) => ({ cle: cleSurface(), type: s.type, m2: s.m2, libelle: s.libelle ?? '' }))
}

/**
 * Types proposés pour la ligne `index` : ni le type de la surface principale, ni un type déjà pris par une autre
 * ligne (« autre » toujours proposé), dans l'ordre du catalogue.
 */
export function typesDisponibles(
  saisie: Pick<SurfaceSaisie, 'type'>[],
  index: number | null,
  typePrincipal: TypeSurfacePrincipale | null,
): TypeSurface[] {
  const pris = new Set(saisie.filter((_, i) => i !== index).map((s) => s.type))
  return TYPES_SURFACE.filter((t) => t === 'autre' || (t !== typePrincipal && !pris.has(t)))
}

/** Nouvelle ligne : le premier type encore libre, dans l'ordre du catalogue. */
export function nouvelleSurface(saisie: Pick<SurfaceSaisie, 'type'>[], typePrincipal: TypeSurfacePrincipale | null): SurfaceSaisie {
  const type = typesDisponibles(saisie, null, typePrincipal)[0] ?? 'autre'
  return { cle: cleSurface(), type, m2: '', libelle: '' }
}

/**
 * Changement du type de la surface principale vers un type déjà pris par une surface en plus : les deux
 * s'échangent (la surface Carrez devient la principale, l'ancienne principale prend sa place dans la liste,
 * avec son type, ou en « Autre surface » si elle n'en avait pas). Rien ne se perd. Sans surface de ce type dans
 * la liste, seule la principale change de type.
 */
export function changerTypePrincipal(
  principal: { type: TypeSurfacePrincipale | null; m2: number | '' },
  saisie: SurfaceSaisie[],
  nouveau: TypeSurfacePrincipale | null,
): { type: TypeSurfacePrincipale | null; m2: number | ''; saisie: SurfaceSaisie[] } {
  const i = nouveau ? saisie.findIndex((s) => s.type === nouveau) : -1
  if (i < 0) return { type: nouveau, m2: principal.m2, saisie }
  const echangee = saisie[i]
  const typeAncienne: TypeSurface = principal.type ?? 'autre'
  const suite = saisie.map((s, j) => (j === i ? { ...s, type: typeAncienne, m2: principal.m2, libelle: '' } : s))
  return { type: nouveau, m2: echangee.m2, saisie: suite }
}
