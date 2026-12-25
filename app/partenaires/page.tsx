'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Skeleton } from '@/components/ui/skeleton'
import { Alerte, Puce } from '@/components/clients/champs'
import { AjoutPartenaire } from '@/components/partenaires/AjoutPartenaire'
import { ChampRecherche, EnteteListe, Filtre, Nombre, PuceListe, RangeeFiltres, Resultats, Segments } from '@/components/ui/filtres'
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
import { useTitrePage } from '@/lib/hooks/titrePage'
import { Nom } from '@/components/ui/nom'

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
  useTitrePage('Partenaires')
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
  const desactivesCompris = (
    <Puce actif={desactives} onClick={() => setDesactives(!desactives)}>
      Désactivés compris <Nombre n={nbDesactives} />
    </Puce>
  )

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-8 pt-5 md:px-10 lg:pt-7">
      <EnteteListe
        titre="Partenaires"
        recherche={lignes && toutes.length > 0 && (
          <ChampRecherche
            valeur={recherche} onChange={setRecherche} placeholder="Nom du partenaire…" libelle="Rechercher un partenaire par son nom"
          />
        )}
        vue={<BasculeVue valeur={vue} options={[['cartes', 'Cartes'], ['tableau', 'Tableau']]} onChange={setVue} />}
        action={moi?.actif !== false && ajout}
        actionMobile={moi?.actif !== false && ajout}
      />

      {erreur && <Alerte ton="erreur" className="mt-6">{erreur}</Alerte>}

      {!lignes && !erreur && (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
        <div className="mt-3 space-y-2 lg:mt-4 lg:space-y-3">
          <Segments libelle="Filtrer par catégorie">
            <Filtre actif={!categorie} onClick={() => setCategorie(null)} libelle="Toutes" nombre={visibles.length} />
            {parCategorie.map(({ c, n }) => (
              <Filtre key={c} actif={categorie === c} onClick={() => setCategorie(categorie === c ? null : c)} libelle={LIBELLES_CATEGORIE_PARTENAIRE[c]} nombre={n} />
            ))}
          </Segments>
          <div className="lg:hidden">
            <RangeeFiltres libelle="Affiner la liste">
              <PuceListe
                id="partenaires-categorie" nom="Catégorie" toutes={`Toutes les catégories (${visibles.length})`} valeur={categorie ?? ''}
                onChange={(v) => setCategorie(validerCategorie(v) ?? null)}
                options={parCategorie.map(({ c, n }) => ({ valeur: c, libelle: LIBELLES_CATEGORIE_PARTENAIRE[c], nombre: n }))}
              />
              {nbDesactives > 0 && desactivesCompris}
            </RangeeFiltres>
          </div>
          {nbDesactives > 0 && <div className="hidden lg:block">{desactivesCompris}</div>}

          {filtresActifs && <Resultats n={filtres.length} onEffacer={() => { setRecherche(''); setCategorie(null) }} />}
        </div>
      )}

      {lignes && filtres.length > 0 && tableau && (
        <div className="mt-4">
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
        <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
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
    <span className="cs-pill shrink-0" style={{ backgroundColor: 'var(--cs-stone)', color: 'var(--cs-ink)' }}>Désactivé</span>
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
      className="cs-card flex h-full flex-col gap-1.5 p-4 transition-colors hover:border-[var(--cs-mist)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="cs-h3 min-w-0 [overflow-wrap:anywhere]"><Nom>{p.nom}</Nom></h2>
        {!p.actif && <Desactive />}
      </div>
      <p className="text-[13px] font-medium" style={{ color: 'var(--cs-mist)' }}>
        {p.categories.length ? libellesCategories(p) : 'Sans catégorie'}
      </p>
      <div className="mt-auto space-y-0.5 pt-1 text-[13px]" style={{ color: 'var(--cs-ink)' }}>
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
