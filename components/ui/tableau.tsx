'use client'

import { useSyncExternalStore, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from 'lucide-react'
import { useEtatGarde, type Valider } from '@/lib/hooks/etatGarde'

// Vue tableau des listes (Clients, Opérations, Fiches ; décembre 2026, demande d'Alvin). Ordinateur seulement
// (règle téléphone : jamais de tableau qui défile à l'horizontale) : les pages ne le proposent qu'à partir de
// 1 024 px. Tri par un clic sur un en-tête (aria-sort) ; un clic sur une ligne ouvre l'élément, et la première
// cellule porte un vrai lien pour le clavier et le clic du milieu. Avec la modification rapide (Clients,
// Opérations), la ligne n'ouvre plus rien : ses cellules se modifient sur place.

export interface Colonne<T> {
  cle: string
  libelle: string
  /** Valeur de tri ; sans elle, la colonne ne se trie pas. null passe toujours en dernier. */
  tri?: (l: T) => string | number | null
  rendu: (l: T) => ReactNode
  droite?: boolean
  /** Largeur Tailwind (« w-[180px] ») ; la première colonne prend le reste. */
  largeur?: string
}

type Tri = { cle: string; sens: 'asc' | 'desc' }
const validerTri: Valider<Tri> = (v) => {
  const t = v as Partial<Tri> | null
  return t && typeof t.cle === 'string' && (t.sens === 'asc' || t.sens === 'desc') ? { cle: t.cle, sens: t.sens } : undefined
}

export function Tableau<T>({ lignes, colonnes, cle, lien, libelle, triInitial, memoire, ouvrirAuClic = true }: {
  lignes: T[]
  colonnes: Colonne<T>[]
  cle: (l: T) => string
  lien: (l: T) => string
  /** Faux (modification rapide, components/suivi/edition.tsx) : un clic sur la ligne n'ouvre rien, les
   * cellules se modifient sur place et la première colonne porte elle-même son lien. */
  ouvrirAuClic?: boolean
  /** Nom du tableau, lu par les lecteurs d'écran. */
  libelle: string
  triInitial?: Tri
  /** Clé du tri gardé dans le navigateur : il survit aux filtres (qui retirent puis remontent le tableau),
   * au rechargement et au retour sur la page. */
  memoire: string
}) {
  const router = useRouter()
  const [garde, setTri] = useEtatGarde<Tri | null>(`capsul.tri.${memoire}`, null, { valider: validerTri })
  // Tri gardé seulement s'il désigne encore une colonne triable de ce tableau
  const tri = (garde && colonnes.some((c) => c.cle === garde.cle && c.tri) ? garde : null) ?? triInitial ?? null
  const colonneTri = colonnes.find((c) => c.cle === tri?.cle && c.tri)
  const triees = colonneTri && tri
    ? [...lignes].sort((a, b) => {
        const x = colonneTri.tri!(a), y = colonneTri.tri!(b)
        if (x === y) return 0
        if (x === null) return 1
        if (y === null) return -1
        const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr', { sensitivity: 'base', numeric: true })
        return tri.sens === 'asc' ? r : -r
      })
    : lignes

  return (
    <div className="cs-card overflow-x-auto">
      <table className="w-full border-collapse text-[13px]" aria-label={libelle}>
        <thead>
          <tr className="border-b" style={{ borderColor: 'var(--cs-line)' }}>
            {colonnes.map((c) => {
              const actif = tri?.cle === c.cle
              return (
                <th
                  key={c.cle}
                  scope="col"
                  aria-sort={actif ? (tri!.sens === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={`px-3.5 py-2.5 font-semibold whitespace-nowrap ${c.droite ? 'text-right' : 'text-left'} ${c.largeur ?? ''}`}
                >
                  {c.tri ? (
                    <button
                      type="button"
                      onClick={() => setTri(actif ? { cle: c.cle, sens: tri!.sens === 'asc' ? 'desc' : 'asc' } : { cle: c.cle, sens: 'asc' })}
                      className={`cs-label inline-flex items-center gap-1 hover:text-[var(--cs-navy)] ${actif ? '!text-[var(--cs-navy)]' : ''}`}
                    >
                      {c.libelle}
                      {actif
                        ? tri!.sens === 'asc' ? <ArrowUpIcon size={12} aria-hidden="true" /> : <ArrowDownIcon size={12} aria-hidden="true" />
                        : <ChevronsUpDownIcon size={12} aria-hidden="true" className="opacity-40" />}
                    </button>
                  ) : <span className="cs-label">{c.libelle}</span>}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {triees.map((l) => (
            <tr
              key={cle(l)}
              onClick={ouvrirAuClic ? (e) => { if (!(e.target as Element).closest('a, button')) router.push(lien(l)) } : undefined}
              className={`border-b last:border-b-0 transition-colors hover:bg-[#FAF9F6] ${ouvrirAuClic ? 'cursor-pointer' : ''}`}
              style={{ borderColor: 'var(--cs-line-soft)' }}
            >
              {colonnes.map((c, i) => (
                <td key={c.cle} className={`px-3.5 py-2.5 align-middle ${c.droite ? 'text-right tabular-nums whitespace-nowrap' : ''}`}>
                  {i === 0 && ouvrirAuClic ? <Link href={lien(l)} className="font-bold hover:underline" style={{ color: 'var(--cs-navy)' }}>{c.rendu(l)}</Link> : c.rendu(l)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const ECRAN_LARGE = '(min-width: 64rem)'
/** Écran d'au moins 1 024 px : seul cas où le tableau (et le Gantt) est proposé, et monté. */
export function useEcranLarge(): boolean {
  return useEcran(ECRAN_LARGE)
}

/** Vrai quand la requête média répond (faux au rendu serveur). */
export function useEcran(requete: string): boolean {
  return useSyncExternalStore(
    (rappel) => {
      const m = window.matchMedia(requete)
      m.addEventListener('change', rappel)
      return () => m.removeEventListener('change', rappel)
    },
    () => window.matchMedia(requete).matches,
    () => false,
  )
}

/** Bascule de vue (« Cartes | Tableau »), au style des onglets des listes. */
export function BasculeVue<V extends string>({ valeur, options, onChange }: { valeur: V; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <div className="hidden lg:flex gap-0.5 p-1 rounded-[11px] bg-white w-fit" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Vue">
      {options.map(([v, l]) => {
        const actif = v === valeur
        return (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            aria-pressed={actif}
            className={`cs-cible rounded-lg px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors ${actif ? '' : 'hover:text-[var(--cs-navy)]'}`}
            style={{ backgroundColor: actif ? 'var(--cs-navy)' : 'transparent', color: actif ? '#fff' : 'var(--cs-mist)' }}
          >
            {l}
          </button>
        )
      })}
    </div>
  )
}
