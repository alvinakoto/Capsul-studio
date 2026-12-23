'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import { Skeleton } from '@/components/ui/skeleton'
import ProjectCard from '@/components/projects/ProjectCard'
import { STATUS_ORDER, statusConfig } from '@/components/projects/status'
import { getProjects } from '@/lib/supabase/projects'
import { ChampRecherche, EnteteListe, Filtre, PuceListe, Resultats, Segments } from '@/components/ui/filtres'
import { BasculeVue, Tableau, useEcranLarge, type Colonne } from '@/components/ui/tableau'
import { nombrePositif, parmi, texte, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'
import { syntheseProjet } from '@/lib/calculs/depuisProjet'
import { libelleTypeProjet } from '@/lib/data/immeuble'
import { libelleTypeBien } from '@/lib/data/typesBien'
import { euros } from '@/lib/utils/format'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { useMots } from '@/components/layout/mots'
import { useSuiviActif } from '@/components/layout/suivi'

const PAGE_SIZE = 6

// Filtres gardés sur l'appareil ; recherche et « Afficher plus » gardés pour l'onglet (lib/hooks/etatGarde.ts)
const validerVue = parmi(['cartes', 'tableau'] as const)
const validerStatut = parmi<string>(STATUS_ORDER)

export default function ProjetsPage() {
  const mots = useMots()
  const suivi = useSuiviActif()
  useTitrePage(mots.liste)
  const [projects, setProjects]     = useState<any[]>([])
  const [loading, setLoading]       = useState(true)
  const [search, setSearch]         = useEtatGarde('capsul.fiches.recherche', '', { portee: 'onglet', valider: texte })
  const [filterStatus, setFilterStatus] = useEtatGarde<string | null>('capsul.filtre.fiches.statut', null, { valider: validerStatut })
  const [typeGarde, setFilterType]  = useEtatGarde<string | null>('capsul.filtre.fiches.type', null, { valider: texte })
  const [showCount, setShowCount]   = useEtatGarde('capsul.fiches.nombre', PAGE_SIZE, { portee: 'onglet', valider: nombrePositif })
  const router = useRouter()
  // Cartes ou tableau (≥ 1 024 px)
  const [vue, setVue] = useEtatGarde('capsul.vue-fiches', 'cartes', { valider: validerVue })
  const ecranLarge = useEcranLarge()
  const tableau = vue === 'tableau' && ecranLarge

  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const supabase = createBrowserClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
        )
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { router.push('/login'); return }
        const data = await getProjects(user.id)
        setProjects(data)
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    fetchProjects()
  }, [])

  // Types bien présents dans les données
  const typeOptions = useMemo(() => {
    const set = new Set<string>()
    projects.forEach(p => { if (p.type_bien) set.add(p.type_bien) })
    return Array.from(set).sort()
  }, [projects])

  // Type gardé qui ne correspond plus à aucune fiche : ignoré
  const filterType = typeGarde && typeOptions.includes(typeGarde) ? typeGarde : null
  // Retour depuis une fiche, rechargement : même position dans la liste
  useDefilementGarde('fiches', !loading)

  // Filtrage client-side
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim()
    return projects.filter(p => {
      const matchSearch = !q ||
        p.name?.toLowerCase().includes(q) ||
        p.city?.toLowerCase().includes(q) ||
        (p.adresse || '').toLowerCase().includes(q)
      const matchStatus = !filterStatus || p.status === filterStatus
      const matchType   = !filterType   || p.type_bien === filterType
      return matchSearch && matchStatus && matchType
    })
  }, [projects, search, filterStatus, filterType])

  const visible   = filtered.slice(0, showCount)
  const remaining = filtered.length - showCount
  const hasFilters = search || filterStatus || filterType

  const clearFilters = () => {
    setSearch('')
    setFilterStatus(null)
    setFilterType(null)
    setShowCount(PAGE_SIZE)
  }

  // Reset pagination quand les filtres changent
  const handleSearch = (v: string) => { setSearch(v); setShowCount(PAGE_SIZE) }
  const handleStatus = (v: string) => { setFilterStatus(prev => prev === v ? null : v); setShowCount(PAGE_SIZE) }
  const handleType   = (v: string) => { setFilterType(prev => prev === v ? null : v); setShowCount(PAGE_SIZE) }

  // Nombre de projets par statut (affiché dans les filtres)
  const countByStatus = useMemo(() => {
    const m: Record<string, number> = {}
    projects.forEach(p => { m[p.status] = (m[p.status] ?? 0) + 1 })
    return m
  }, [projects])

  // Suivi allumé : en-tête et filtres des autres listes (components/ui/filtres.tsx)
  const statuts = [
    { valeur: '', libelle: 'Toutes', nombre: projects.length },
    ...STATUS_ORDER.filter((s) => countByStatus[s] || filterStatus === s).map((s) => ({ valeur: s as string, libelle: statusConfig(s).label, nombre: countByStatus[s] ?? 0 })),
  ]
  const choisirStatut = (v: string) => { setFilterStatus(v || null); setShowCount(PAGE_SIZE) }

  const colonnes = useMemo(() => colonnesFiches(mots.un), [mots.un])

  const NouveauProjet = (
    <Link href="/projets/nouveau" className="cs-btn cs-btn-primary h-10 px-4">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      {mots.nouveau}
    </Link>
  )

  return (
    <div className={`max-w-[1180px] mx-auto px-4 md:px-10 ${suivi ? 'pb-8 pt-5 lg:pt-7' : 'py-8'}`}>
      {suivi ? (
        <>
          <EnteteListe
            titre={mots.mesListe}
            onglets={projects.length > 0 && (
              <div className="lg:hidden">
                <PuceListe id="fiches-statut" nom="Statut des fiches affichées" valeur={filterStatus ?? ''} onChange={choisirStatut} options={statuts} />
              </div>
            )}
            recherche={projects.length > 0 && (
              <ChampRecherche valeur={search} onChange={handleSearch} placeholder="Nom, ville, adresse…" libelle={mots.rechercher} />
            )}
            vue={<BasculeVue valeur={vue} options={[['cartes', 'Cartes'], ['tableau', 'Tableau']]} onChange={setVue} />}
            action={NouveauProjet}
          />
          {projects.length > 0 && (
            <div className="mt-3 space-y-2 lg:mt-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Segments libelle="Filtrer par statut">
                  {statuts.map((s) => (
                    <Filtre key={s.valeur} actif={(filterStatus ?? '') === s.valeur} onClick={() => choisirStatut(s.valeur)} libelle={s.libelle} nombre={s.nombre} />
                  ))}
                </Segments>
                {typeOptions.length > 1 && (
                  <PuceListe
                    id="fiches-type" nom="Type de bien" toutes="Tous les types" valeur={filterType ?? ''}
                    onChange={(v) => { setFilterType(v || null); setShowCount(PAGE_SIZE) }}
                    options={typeOptions.map((t) => ({ valeur: t, libelle: libelleTypeBien(t) ?? t }))}
                  />
                )}
              </div>
              {hasFilters && <Resultats n={filtered.length} onEffacer={clearFilters} />}
            </div>
          )}
        </>
      ) : (
        <>
        {/* En-tête */}
        <div className="flex items-end justify-between gap-5 flex-wrap">
          <div>
            <p className="cs-eyebrow">Capsul Studio</p>
            <h1 className="cs-h1 mt-1.5">{mots.mesListe}</h1>
            {!loading && (
              <p className="text-[13.5px] mt-1" style={{ color: 'var(--cs-mist)' }}>
                {projects.length === 0
                  ? `${mots.aucun} pour le moment`
                  : mots.compte(projects.length)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <BasculeVue valeur={vue} options={[['cartes', 'Cartes'], ['tableau', 'Tableau']]} onChange={setVue} />
            {NouveauProjet}
          </div>
        </div>

        {/* Recherche + filtres */}
        {!loading && projects.length > 0 && (
          <div className="mt-7 space-y-3">
            <div className="flex gap-3 flex-wrap items-center">
              <div className="relative flex-[1_1_280px]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--cs-mist)' }} aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder="Rechercher par nom, ville, adresse…"
                  aria-label={mots.rechercher}
                  className="cs-input pl-10 pr-10 font-medium text-[13.5px]"
                  style={{ color: 'var(--cs-ink)', borderRadius: 11 }}
                />
                {search && (
                  <button
                    onClick={() => handleSearch('')}
                    aria-label="Effacer la recherche"
                    className="cs-cible absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--cs-ivory)]"
                    style={{ color: 'var(--cs-mist)' }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-0.5 p-1 rounded-[11px] bg-white" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Filtrer par statut">
                <FilterButton active={!filterStatus} onClick={() => { setFilterStatus(null); setShowCount(PAGE_SIZE) }} label="Tous" count={projects.length} />
                {STATUS_ORDER.filter(s => countByStatus[s] || filterStatus === s).map(s => (
                  <FilterButton key={s} active={filterStatus === s} onClick={() => handleStatus(s)} label={statusConfig(s).label} count={countByStatus[s] ?? 0} />
                ))}
              </div>
            </div>

            {(typeOptions.length > 1 || hasFilters) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {typeOptions.length > 1 && (
                  <>
                    <span className="cs-label mr-1">Type</span>
                    {typeOptions.map(type => {
                      const active = filterType === type
                      return (
                        <button
                          key={type}
                          onClick={() => handleType(type)}
                          aria-pressed={active}
                          className="cs-cible rounded-full px-3 py-[5px] text-[12px] font-semibold transition-colors"
                          style={{
                            border: `1px solid ${active ? 'var(--cs-navy)' : 'var(--cs-line)'}`,
                            backgroundColor: active ? '#EEF1F5' : '#fff',
                            color: active ? 'var(--cs-navy)' : 'var(--cs-mist)',
                          }}
                        >
                          {type}
                        </button>
                      )
                    })}
                  </>
                )}
                {hasFilters && (
                  <span className="ml-auto flex items-center gap-3 text-[12px]" style={{ color: 'var(--cs-mist)' }}>
                    {filtered.length === 0 ? 'Aucun résultat' : `${filtered.length} résultat${filtered.length > 1 ? 's' : ''}`}
                    <button onClick={clearFilters} className="cs-link cs-cible text-[12px]">Effacer les filtres</button>
                  </span>
                )}
              </div>
            )}
          </div>
        )}
        </>
      )}

      {/* Squelettes */}
      {loading && (
        <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-[300px] rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }} />
          ))}
        </div>
      )}

      {/* Aucun projet */}
      {!loading && projects.length === 0 && (
        <div className="mt-8 rounded-[14px] border-2 border-dashed py-20 px-6 text-center" style={{ borderColor: 'var(--cs-line)' }}>
          <div className="w-12 h-12 rounded-xl mx-auto mb-4 flex items-center justify-center" style={{ backgroundColor: 'var(--cs-stone)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--cs-navy)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z"/></svg>
          </div>
          <p className="cs-h3">{mots.aucun} pour l’instant</p>
          <p className="cs-sub mt-1 mb-6">Créez votre première analyse pour commencer.</p>
          {NouveauProjet}
        </div>
      )}

      {/* Aucun résultat de filtre */}
      {!loading && projects.length > 0 && filtered.length === 0 && (
        <div className="py-16 text-center">
          <p className="cs-h3">{mots.aucun} ne correspond</p>
          <p className="cs-sub mt-1 mb-4">Essayez d’autres termes ou effacez les filtres.</p>
          <button onClick={clearFilters} className="cs-btn">Effacer les filtres</button>
        </div>
      )}

      {/* Tableau : tous les projets filtrés, sans pagination */}
      {!loading && filtered.length > 0 && tableau && (
        <div className="mt-5">
          <Tableau libelle={mots.liste} memoire="fiches" lignes={filtered} cle={(p) => p.id} lien={(p) => `/projets/${p.id}`} triInitial={{ cle: 'cree', sens: 'desc' }} colonnes={colonnes} />
        </div>
      )}

      {/* Grille */}
      {!loading && visible.length > 0 && !tableau && (
        <>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visible.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>

          {remaining > 0 && (
            <div className="mt-8 flex items-center gap-4">
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--cs-line)' }} />
              <button onClick={() => setShowCount(c => c + PAGE_SIZE)} className="cs-btn">
                Afficher {Math.min(remaining, PAGE_SIZE)} de plus
              </button>
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--cs-line)' }} />
            </div>
          )}

          {remaining <= 0 && filtered.length > PAGE_SIZE && (
            <p className="mt-6 text-center text-[12px]" style={{ color: 'var(--cs-mist)' }}>
              {mots.affiches(filtered.length)}
            </p>
          )}
        </>
      )}
    </div>
  )
}

function FilterButton({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`cs-cible inline-flex items-center gap-1.5 rounded-lg px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors ${active ? '' : 'hover:text-[var(--cs-navy)]'}`}
      style={{ backgroundColor: active ? 'var(--cs-navy)' : 'transparent', color: active ? '#fff' : 'var(--cs-mist)' }}
    >
      {label}
      <span className="cs-compte">{count}</span>
    </button>
  )
}

/** Mensualité comme sur la carte : moteur (prix projet total − apport), ou ce qui manque pour la calculer. */
function mensualite(p: any): { texte: string; valeur: number | null } {
  if (p.apport === null || p.apport === undefined) return { texte: 'Apport à saisir', valeur: null }
  const { mensualiteTotale, isComptant } = syntheseProjet(p)
  if (isComptant) return { texte: 'Comptant', valeur: 0 }
  if (!p.taux_interet_pct) return { texte: 'Taux à saisir', valeur: null }
  return { texte: euros(mensualiteTotale), valeur: mensualiteTotale }
}

/** Colonnes du tableau, « Projet » ou « Fiche » en première (useMots). */
const colonnesFiches = (un: string): Colonne<any>[] => [
  {
    cle: 'nom', libelle: un, tri: (p) => p.name ?? '',
    rendu: (p) => (
      <span>
        {p.name}
        {p.adresse && p.adresse !== p.name && <span className="block text-[12px] font-normal" style={{ color: 'var(--cs-mist)' }}>{p.adresse}</span>}
      </span>
    ),
  },
  { cle: 'ville', libelle: 'Ville', tri: (p) => p.city ?? null, rendu: (p) => p.city ?? '—' },
  { cle: 'type', libelle: 'Type', tri: (p) => libelleTypeProjet(p), rendu: (p) => [libelleTypeProjet(p), p.surface_m2 ? `${p.surface_m2}\u00a0m²` : null].filter(Boolean).join(' · ') || '—' },
  { cle: 'prix', libelle: 'Prix d’achat', tri: (p) => Number(p.prix_achat) || null, rendu: (p) => euros(p.prix_achat), droite: true },
  { cle: 'total', libelle: 'Projet total', tri: (p) => syntheseProjet(p).prixProjetTotal, rendu: (p) => euros(syntheseProjet(p).prixProjetTotal), droite: true },
  {
    cle: 'mensualite', libelle: 'Mensualité', tri: (p) => mensualite(p).valeur,
    rendu: (p) => { const m = mensualite(p); return <span style={{ color: m.valeur === null ? '#A9A49A' : 'var(--cs-gold-ink)', fontWeight: m.valeur === null ? 500 : 700 }}>{m.texte}</span> },
    droite: true,
  },
  {
    cle: 'statut', libelle: 'Statut', tri: (p) => statusConfig(p.status).label,
    rendu: (p) => { const st = statusConfig(p.status); return <span className="cs-pill" style={{ backgroundColor: st.bg, color: st.color }}><i style={{ backgroundColor: st.dot }} />{st.label}</span> },
  },
  { cle: 'cree', libelle: 'Créé le', tri: (p) => p.created_at, rendu: (p) => new Date(p.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }), droite: true },
]
