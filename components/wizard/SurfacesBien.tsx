'use client'

/**
 * Surfaces d'une fiche (étape 1, carte « Caractéristiques ») : la surface principale avec son type, puis les
 * surfaces en plus (Carrez, au sol, balcon, cave, terrain…). Règles et libellés : lib/data/surfaces.ts.
 */
import { PlusIcon, XIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  LIBELLE_SURFACE_MAX,
  MAX_SURFACES_SUP,
  libelleSurface,
  libelleTypeSurface,
  nouvelleSurface,
  typesDisponibles,
  type SurfaceSaisie,
  type TypeSurface,
  type TypeSurfacePrincipale,
} from '@/lib/data/surfaces'

const nombreSaisi = (v: string): number | '' => (v === '' ? '' : Number(v))

/** Surface principale : celle des cartes, de la couverture et des suggestions de scénario. */
export function ChampSurfacePrincipale({ m2, type, onM2, onType }: {
  m2: number | ''
  /** '' = non précisé (fiches d'avant) */
  type: TypeSurfacePrincipale | ''
  onM2: (v: number | '') => void
  onType: (v: TypeSurfacePrincipale) => void
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="surface">Surface (m²)</Label>
      <div className="flex gap-2">
        <Input
          id="surface"
          type="number"
          min={0}
          placeholder="45"
          className="min-w-0 flex-1"
          value={m2}
          onChange={(e) => onM2(nombreSaisi(e.target.value))}
        />
        <Select value={type} onValueChange={(v) => onType(v as TypeSurfacePrincipale)}>
          <SelectTrigger aria-label="Type de la surface" className="w-[128px] shrink-0">
            <SelectValue placeholder="Non précisée" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="habitable">Habitable</SelectItem>
            <SelectItem value="carrez">Carrez</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

/** Surfaces en plus, détaillées sur la page « Le bien » de la fiche (5 au plus). */
export function SurfacesEnPlus({ surfaces, typePrincipal, onChange }: {
  surfaces: SurfaceSaisie[]
  /** Type de la surface principale, jamais proposé dans la liste ; null pour un immeuble détaillé lot par lot. */
  typePrincipal: TypeSurfacePrincipale | null
  onChange: (next: SurfaceSaisie[]) => void
}) {
  const modifier = (cle: string, champs: Partial<SurfaceSaisie>) =>
    onChange(surfaces.map((s) => (s.cle === cle ? { ...s, ...champs } : s)))
  const retirer = (cle: string) => onChange(surfaces.filter((s) => s.cle !== cle))
  const ajouter = () => onChange([...surfaces, nouvelleSurface(surfaces, typePrincipal)])

  return (
    <div className="space-y-2.5 sm:col-span-2">
      <p id="surfaces-sup-titre" className="text-[12px] font-semibold leading-none text-[var(--cs-ink)]">Autres surfaces</p>

      {surfaces.length > 0 && (
        <ul aria-labelledby="surfaces-sup-titre" className="space-y-2">
          {surfaces.map((s, i) => {
            const nom = libelleSurface(s)
            return (
              <li key={s.cle} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <Select
                  value={s.type}
                  onValueChange={(v) => modifier(s.cle, { type: v as TypeSurface, ...(v === 'autre' ? {} : { libelle: '' }) })}
                >
                  <SelectTrigger aria-label={`Type de la surface ${i + 1}`} className="w-full shrink-0 sm:w-[210px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {typesDisponibles(surfaces, i, typePrincipal).map((t) => (
                      <SelectItem key={t} value={t}>{libelleTypeSurface(t)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {s.type === 'autre' && (
                  <Input
                    aria-label={`Nom de la surface ${i + 1}`}
                    placeholder="Nom, ex. Cour"
                    maxLength={LIBELLE_SURFACE_MAX}
                    className="min-w-0 flex-1"
                    value={s.libelle}
                    onChange={(e) => modifier(s.cle, { libelle: e.target.value })}
                  />
                )}
                <Input
                  type="number"
                  min={0}
                  aria-label={`${nom} (m²)`}
                  placeholder="m²"
                  className={s.type === 'autre' ? 'w-[104px] shrink-0' : 'min-w-0 flex-1 sm:max-w-[140px]'}
                  value={s.m2}
                  onChange={(e) => modifier(s.cle, { m2: nombreSaisi(e.target.value) })}
                />
                <button
                  type="button"
                  onClick={() => retirer(s.cle)}
                  aria-label={`Retirer ${nom}`}
                  className="cs-cible flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-neg-wash)] hover:text-[var(--cs-neg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]"
                >
                  <XIcon size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {surfaces.length < MAX_SURFACES_SUP ? (
        <button
          type="button"
          onClick={ajouter}
          className="cs-cible inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--cs-navy)] transition-colors hover:text-[var(--cs-gold-ink)]"
        >
          <PlusIcon size={13} strokeWidth={2.4} aria-hidden="true" />
          {surfaces.length === 0 ? 'Ajouter une surface : Carrez, au sol, balcon, cave, terrain…' : 'Ajouter une surface'}
        </button>
      ) : (
        <p className="text-[11px] text-muted-foreground">{`${MAX_SURFACES_SUP} surfaces en plus au maximum.`}</p>
      )}

      {surfaces.length > 0 && (
        <p className="text-[11px] text-muted-foreground max-w-[70ch]">
          Carrez et habitable ne comptent que les parties d’au moins 1,80 m de haut ; la surface au sol compte tout,
          combles compris. Une ligne sans surface n’est pas enregistrée.
        </p>
      )}
    </div>
  )
}
