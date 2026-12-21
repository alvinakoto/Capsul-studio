'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { SearchIcon, XIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Alerte, Puce } from '@/components/clients/champs'
import { AjoutPartenaire } from '@/components/partenaires/AjoutPartenaire'
import { Filtre, Nombre } from '@/components/ui/filtres'
import { BasculeVue, Tableau, useEcranLarge, type Colonne } from '@/components/ui/tableau'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import {
  apporteursDesClients, listerLiens, listerPartenaires, operationsPourRecap, type Partenaire,
} from '@/lib/supabase/partenaires'
import { recapitulatif, type Recapitulatif } from '@/lib/data/partenaires'
import { CATEGORIES_PARTENAIRE, LIBELLES_CATEGORIE_PARTENAIRE, type CategoriePartenaire } from '@/lib/data/suivi'
import { cleRecherche } from '@/components/clients/recherche'
import { euros } from '@/lib/utils/format'
import { booleen, parmi, texte, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'

// Écran Partenaires (décembre 2026, demande d'Alvin, docs/v2/partenaires/README.md), derrière le drapeau
// SUIVI_ACTIF : la liste des partenaires avec, pour chacun, ses opérations et les clients qu'il a apportés.
// Un partenaire s'ouvre sur sa page : infos, récapitulatif, association en lot.

interface Ligne {
  partenaire: Partenaire
  recap: Recapitulatif
}

const validerVue = parmi(['cartes', 'tableau'] as const)
const validerCategorie = parmi([...CATEGORIES_PARTENAIRE])

const libellesCategories = (p: Partenaire) => p.categories.map((c) => LIBELLES_CATEGORIE_PARTENAIRE[c]).join(' · ')

export default function PartenairesPage() {
  const router = useRouter()
  const [lignes, setLignes] = useState<Ligne[] | null>(null)
  const [moi, setMoi] = useState<Compte | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [recherche, setRecherche] = useEtatGarde('capsul.partenaires.recherche', '', { portee: 'onglet', valider: texte })
  const [categorie, setCategorie] = useEtatGarde<CategoriePartenaire | null>('capsul.filtre.partenaires.categorie', null, { valider: validerCategorie })
  const [desactives, setDesactives] = useEtatGarde('capsul.filtre.partenaires.desactives', false, { valider: booleen })
  const [vue, setVue] = useEtatGarde('capsul.vue-partenaires', 'cartes', { valider: validerVue })
  const ecranLarge = useEcranLarge()
  const tableau = vue === 'tableau' && ecranLarge

  useEffect(() => {
    Promise.all([chargerEquipe(createClient()), listerPartenaires(), listerLiens(), operationsPourRecap(), apporteursDesClients()])
      .then(([equipe, partenaires, liens, operations, apporteurs]) => {
        const parId = new Map(operations.map((o) => [o.id, o]))
        setMoi(equipe.moi)
        setLignes(partenaires.map((p) => ({ partenaire: p, recap: recapitulatif(p.id, liens, parId, apporteurs) })))
      })
      .catch((err) => {
        console.error('Chargement des partenaires échoué :', err)
        setErreur('Impossible de charger les partenaires. Vérifiez la connexion, puis rechargez la page.')
      })
  }, [])

  useDefilementGarde('partenaires', !!lignes)

  const toutes = useMemo(() => lignes ?? [], [lignes])
  const actives = toutes.filter((l) => l.partenaire.actif)
  const nbDesactives = toutes.length - actives.length
  const visibles = desactives ? toutes : actives
  const cle = cleRecherche(recherche)
  const filtres = visibles.filter((l) =>
    (!categorie || l.partenaire.categories.includes(categorie))
    && (!cle || cleRecherche(l.partenaire.nom).includes(cle)))
  const parCategorie = CATEGORIES_PARTENAIRE
    .map((c) => ({ c, n: visibles.filter((l) => l.partenaire.categories.includes(c)).length }))
    .filter(({ c, n }) => n > 0 || categorie === c)
  const filtresActifs = !!recherche.trim() || !!categorie

  const ajout = (
    <AjoutPartenaire principal libelle="Nouveau partenaire" onCree={(p) => router.push(`/partenaires/${p.id}`)} />
  )

  return (
    <div className="max-w-[1180px] mx-auto px-4 md:px-10 py-8">
      <div className="flex items-end justify-between gap-5 flex-wrap">
        <div>
          <p className="cs-eyebrow">Capsul Studio</p>
          <h1 className="cs-h1 mt-1.5">Partenaires</h1>
          {lignes && (
            <p className="text-[13.5px] mt-1" style={{ color: 'var(--cs-mist)' }}>
              {actives.length === 0
                ? 'Aucun partenaire actif pour l’instant'
                : `${actives.length} partenaire${actives.length > 1 ? 's' : ''} actif${actives.length > 1 ? 's' : ''}`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <BasculeVue valeur={vue} options={[['cartes', 'Cartes'], ['tableau', 'Tableau']]} onChange={setVue} />
          {moi?.actif !== false && ajout}
        </div>
      </div>

      {erreur && <Alerte ton="erreur" className="mt-7">{erreur}</Alerte>}

      {!lignes && !erreur && (
        <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-[150px] rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }} />
          ))}
        </div>
      )}

      {lignes && moi && !moi.actif && (
        <div className="mt-8 rounded-[14px] border-2 border-dashed py-16 px-6 text-center" style={{ borderColor: 'var(--cs-line)' }}>
          <p className="cs-h3">Votre compte attend son activation</p>
          <p className="cs-sub mt-1">Alvin ou Lucas doivent l’activer avant que vous voyiez les partenaires.</p>
        </div>
      )}

      {lignes && moi?.actif !== false && toutes.length === 0 && (
        <div className="mt-8 rounded-[14px] border-2 border-dashed py-20 px-6 text-center" style={{ borderColor: 'var(--cs-line)' }}>
          <p className="cs-h3">Aucun partenaire pour l’instant</p>
          <p className="cs-sub mt-1 mb-6 mx-auto max-w-[56ch]">
            Courtier, CGP, entreprise de travaux, assurance, expert-comptable, gestion locative : un nom suffit, le reste se complète sur sa page.
          </p>
          {ajout}
        </div>
      )}

      {lignes && toutes.length > 0 && (
        <div className="mt-7 space-y-3">
          <div className="relative max-w-[520px]">
            <SearchIcon size={16} strokeWidth={2} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--cs-mist)' }} aria-hidden="true" />
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Nom du partenaire…"
              aria-label="Rechercher un partenaire par son nom"
              className="cs-input pl-10 pr-10 text-[13.5px] font-medium [&::-webkit-search-cancel-button]:hidden"
              style={{ color: 'var(--cs-ink)', borderRadius: 11 }}
            />
            {recherche && (
              <button
                type="button"
                onClick={() => setRecherche('')}
                aria-label="Effacer la recherche"
                className="cs-cible absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--cs-ivory)]"
                style={{ color: 'var(--cs-mist)' }}
              >
                <XIcon size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-0.5 p-1 rounded-[11px] bg-white w-fit max-w-full" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Filtrer par catégorie">
            <Filtre actif={!categorie} onClick={() => setCategorie(null)} libelle="Toutes" nombre={visibles.length} />
            {parCategorie.map(({ c, n }) => (
              <Filtre key={c} actif={categorie === c} onClick={() => setCategorie(categorie === c ? null : c)} libelle={LIBELLES_CATEGORIE_PARTENAIRE[c]} nombre={n} />
            ))}
          </div>

          {nbDesactives > 0 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Affiner la liste">
              <Puce actif={desactives} onClick={() => setDesactives(!desactives)}>
                Désactivés compris <Nombre n={nbDesactives} />
              </Puce>
            </div>
          )}

          {filtresActifs && (
            <p className="flex flex-wrap items-center gap-3 text-[12px]" style={{ color: 'var(--cs-mist)' }} aria-live="polite">
              {filtres.length === 0 ? 'Aucun résultat' : `${filtres.length} résultat${filtres.length > 1 ? 's' : ''}`}
              <button type="button" onClick={() => { setRecherche(''); setCategorie(null) }} className="cs-link cs-cible text-[12px]">Effacer les filtres</button>
            </p>
          )}
        </div>
      )}

      {lignes && filtres.length > 0 && tableau && (
        <div className="mt-5">
          <Tableau
            libelle="Partenaires"
            memoire="partenaires"
            lignes={filtres}
            cle={(l) => l.partenaire.id}
            lien={(l) => `/partenaires/${l.partenaire.id}`}
            triInitial={{ cle: 'nom', sens: 'asc' }}
            colonnes={COLONNES}
          />
        </div>
      )}

      {lignes && filtres.length > 0 && !tableau && (
        <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtres.map((l) => (
            <li key={l.partenaire.id}><CartePartenaire ligne={l} /></li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Desactive() {
  return (
    <span className="cs-pill shrink-0" style={{ backgroundColor: 'var(--cs-stone)', color: 'var(--cs-mist)' }}>Désactivé</span>
  )
}

/** « 3 opérations · 1 en cours », ou rien. */
function texteOperations(r: Recapitulatif): string | null {
  if (r.operations === 0) return null
  return [`${r.operations} opération${r.operations > 1 ? 's' : ''}`, r.enCours ? `${r.enCours} en cours` : null].filter(Boolean).join(' · ')
}

function CartePartenaire({ ligne: { partenaire: p, recap: r } }: { ligne: Ligne }) {
  const operations = texteOperations(r)
  return (
    <Link
      href={`/partenaires/${p.id}`}
      className="cs-card flex h-full flex-col gap-2 p-[18px] transition-colors hover:border-[var(--cs-mist)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="cs-h3 min-w-0 [overflow-wrap:anywhere]">{p.nom}</p>
        {!p.actif && <Desactive />}
      </div>
      <p className="text-[12.5px] font-medium" style={{ color: 'var(--cs-mist)' }}>
        {p.categories.length ? libellesCategories(p) : 'Sans catégorie'}
      </p>
      <div className="mt-auto space-y-0.5 pt-2 text-[13px]" style={{ color: 'var(--cs-ink)' }}>
        <p>{operations ?? <span style={{ color: 'var(--cs-mist)' }}>Aucune opération</span>}</p>
        {r.clientsApportes > 0 && <p>{`${r.clientsApportes} client${r.clientsApportes > 1 ? 's' : ''} apporté${r.clientsApportes > 1 ? 's' : ''}`}</p>}
        {r.commissionCourtier && r.commissionCourtier.renseignes > 0 && (
          <p>Commissions : <b className="font-semibold">{euros(r.commissionCourtier.total)}</b></p>
        )}
      </div>
    </Link>
  )
}

const nombreOuVide = (n: number) => (n > 0 ? n : null)

const COLONNES: Colonne<Ligne>[] = [
  {
    cle: 'nom', libelle: 'Partenaire', tri: (l) => l.partenaire.nom,
    rendu: (l) => (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Link href={`/partenaires/${l.partenaire.id}`} className="font-semibold hover:underline" style={{ color: 'var(--cs-navy)' }}>{l.partenaire.nom}</Link>
        {!l.partenaire.actif && <Desactive />}
      </span>
    ),
  },
  { cle: 'categories', libelle: 'Catégories', tri: (l) => libellesCategories(l.partenaire) || null, rendu: (l) => libellesCategories(l.partenaire) || '—', largeur: 'w-[220px]' },
  { cle: 'operations', libelle: 'Opérations', tri: (l) => nombreOuVide(l.recap.operations), rendu: (l) => l.recap.operations || '—', droite: true, largeur: 'w-[110px]' },
  { cle: 'en_cours', libelle: 'En cours', tri: (l) => nombreOuVide(l.recap.enCours), rendu: (l) => l.recap.enCours || '—', droite: true, largeur: 'w-[90px]' },
  { cle: 'terminees', libelle: 'Terminées', tri: (l) => nombreOuVide(l.recap.terminees), rendu: (l) => l.recap.terminees || '—', droite: true, largeur: 'w-[100px]' },
  { cle: 'clients', libelle: 'Clients apportés', tri: (l) => nombreOuVide(l.recap.clientsApportes), rendu: (l) => l.recap.clientsApportes || '—', droite: true, largeur: 'w-[140px]' },
  {
    cle: 'commissions', libelle: 'Commissions', droite: true, largeur: 'w-[130px]',
    tri: (l) => (l.recap.commissionCourtier?.renseignes ? l.recap.commissionCourtier.total : null),
    rendu: (l) => (l.recap.commissionCourtier?.renseignes ? euros(l.recap.commissionCourtier.total) : '—'),
  },
]
