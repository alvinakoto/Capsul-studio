'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDownIcon, PlusIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import PastilleStatut from '@/components/clients/PastilleStatut'
import { Alerte, GroupePuces, Puce, SaisieMontant, Selecteur } from '@/components/clients/champs'
import {
  CRITERES_RECHERCHE_VIDES, PREFIXE_HORS_CATALOGUE, cleRecherche, correspondCriteres, correspondRecherche,
  nombreCriteres, type CriteresRecherche,
} from '@/components/clients/recherche'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { listerClients, nomPersonne, sansChargeActif, statutsAffiches, type Client } from '@/lib/supabase/clients'
import { listerVilles } from '@/lib/supabase/villes'
import {
  EXPLOITATIONS_RECHERCHEES, LIBELLES_EXPLOITATION, LIBELLES_STATUT_CLIENT, type StatutClient, type StatutClientDeduit,
} from '@/lib/data/suivi'
import type { Ville } from '@/lib/data/villes'
import { euros } from '@/lib/utils/format'
import { afficherTelephone } from '@/lib/utils/telephone'
import { dateLongue } from '@/lib/utils/dates'
import { BasculeVue, Tableau, useEcranLarge, type Colonne } from '@/components/ui/tableau'
import { booleen, parmi, texte, useEtatGarde, type Valider } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'

// Écran Clients (spécification v2, section 9, écran 4), derrière le drapeau
// SUIVI_ACTIF : recherche tolérante, statuts, « Mes clients », « Sans chargé »,
// « À compléter », et critères pour répondre à « j'ai un bien à Troyes à
// 140 000 €, qui cherche ? ».

type Portefeuille = 'tous' | 'miens' | 'sans_charge'

// Filtres gardés sur l'appareil, recherche tapée gardée pour l'onglet (lib/hooks/etatGarde.ts)
const validerVue = parmi(['cartes', 'tableau'] as const)
const validerStatut = parmi(Object.keys(LIBELLES_STATUT_CLIENT) as (StatutClient | StatutClientDeduit)[])
const validerPortefeuille = parmi<Portefeuille>(['tous', 'miens', 'sans_charge'])
const validerCriteres: Valider<CriteresRecherche> = (v) => {
  const c = v as Partial<CriteresRecherche> | null
  if (!c || typeof c !== 'object') return undefined
  return {
    ville: typeof c.ville === 'string' ? c.ville : '',
    budgetMin: typeof c.budgetMin === 'number' && Number.isFinite(c.budgetMin) && c.budgetMin >= 0 ? c.budgetMin : '',
    exploitation: (EXPLOITATIONS_RECHERCHEES as readonly string[]).includes(c.exploitation as string) ? c.exploitation! : '',
  }
}

interface Donnees {
  clients: Client[]
  villes: Ville[]
  comptes: Compte[]
  moi: Compte | null
  /** Statut affiché de chaque client (vue clients_liste). */
  statuts: Map<string, string>
}

export default function ClientsPage() {
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [recherche, setRecherche] = useEtatGarde('capsul.clients.recherche', '', { portee: 'onglet', valider: texte })
  const [statut, setStatut] = useEtatGarde<StatutClient | StatutClientDeduit | null>('capsul.filtre.clients.statut', null, { valider: validerStatut })
  const [portefeuille, setPortefeuille] = useEtatGarde<Portefeuille>('capsul.filtre.clients.portefeuille', 'tous', { valider: validerPortefeuille })
  const [aCompleter, setACompleter] = useEtatGarde('capsul.filtre.clients.a-completer', false, { valider: booleen })
  const [criteresGardes, setCriteres] = useEtatGarde('capsul.filtre.clients.criteres', CRITERES_RECHERCHE_VIDES, { valider: validerCriteres })
  const [criteresOuverts, setCriteresOuverts] = useEtatGarde('capsul.pref.clients-criteres-ouverts', false, { valider: booleen })
  // Cartes ou tableau (≥ 1 024 px)
  const [vue, setVue] = useEtatGarde('capsul.vue-clients', 'cartes', { valider: validerVue })
  const ecranLarge = useEcranLarge()
  const tableau = vue === 'tableau' && ecranLarge

  useEffect(() => {
    Promise.all([chargerEquipe(createClient()), listerClients(), listerVilles(), statutsAffiches()])
      .then(([equipe, clients, villes, statuts]) => setDonnees({ clients, villes, statuts, ...equipe }))
      .catch((err) => {
        console.error('Chargement des clients échoué :', err)
        setErreur('Impossible de charger les clients. Vérifiez la connexion, puis rechargez la page.')
      })
  }, [])

  const clients = useMemo(() => donnees?.clients ?? [], [donnees])
  const comptes = useMemo(() => donnees?.comptes ?? [], [donnees])
  const villes = useMemo(() => donnees?.villes ?? [], [donnees])
  const moi = donnees?.moi ?? null
  const statutDe = (c: Client) => donnees?.statuts.get(c.id) ?? c.statut

  // Villes hors catalogue citées par les clients, proposées dans le critère de ville
  const horsCatalogue = useMemo(() => {
    const parCle = new Map<string, string>()
    const catalogue = new Set(villes.map((v) => cleRecherche(v.nom)))
    clients.forEach((c) => c.villesHorsCatalogue.forEach((v) => {
      const cle = cleRecherche(v)
      if (!catalogue.has(cle) && !parCle.has(cle)) parCle.set(cle, v)
    }))
    return [...parCle.values()].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
  }, [clients, villes])

  // Ville d'un critère gardé qui n'existe plus (ville supprimée, client hors catalogue retiré) : ignorée
  const villeCritereConnue = !criteresGardes.ville
    || villes.some((v) => v.id === criteresGardes.ville)
    || (criteresGardes.ville.startsWith(PREFIXE_HORS_CATALOGUE) && horsCatalogue.includes(criteresGardes.ville.slice(PREFIXE_HORS_CATALOGUE.length)))
  const criteres = villeCritereConnue ? criteresGardes : { ...criteresGardes, ville: '' }
  // Retour depuis une fiche, rechargement : même position dans la liste
  useDefilementGarde('clients', !!donnees)

  const estMien = (c: Client) => !!moi && c.chargeId === moi.id
  const estSansCharge = (c: Client) => sansChargeActif(c.chargeId, comptes)

  const filtres = clients.filter((c) =>
    correspondRecherche(c, recherche)
    && (!statut || statutDe(c) === statut)
    && (portefeuille !== 'miens' || estMien(c))
    && (portefeuille !== 'sans_charge' || estSansCharge(c))
    && (!aCompleter || c.aCompleter)
    && correspondCriteres(c, criteres, villes))

  // Les 7 statuts de Notion : Sous offre, Sous projet et Standby se déduisent des opérations (vue clients_liste)
  const parStatut = (Object.keys(LIBELLES_STATUT_CLIENT) as (StatutClient | StatutClientDeduit)[])
    .map((s) => ({ s, n: clients.filter((c) => statutDe(c) === s).length }))
  const nbMiens = clients.filter(estMien).length
  const nbSansCharge = clients.filter(estSansCharge).length
  const nbACompleter = clients.filter((c) => c.aCompleter).length
  const nbCriteres = nombreCriteres(criteres)
  const filtresActifs = !!recherche.trim() || !!statut || portefeuille !== 'tous' || aCompleter || nbCriteres > 0

  const effacerFiltres = () => {
    setRecherche('')
    setStatut(null)
    setPortefeuille('tous')
    setACompleter(false)
    setCriteres(CRITERES_RECHERCHE_VIDES)
  }

  const nouveauClient = (
    <Link href="/clients/nouveau" className="cs-btn cs-btn-primary h-10 px-4">
      <PlusIcon size={15} strokeWidth={2.4} aria-hidden="true" />
      Nouveau client
    </Link>
  )

  return (
    <div className="max-w-[1180px] mx-auto px-4 md:px-10 py-8">
      <div className="flex items-end justify-between gap-5 flex-wrap">
        <div>
          <p className="cs-eyebrow">Capsul Studio</p>
          <h1 className="cs-h1 mt-1.5">Clients</h1>
          {donnees && (
            <p className="text-[13.5px] mt-1" style={{ color: 'var(--cs-mist)' }}>
              {clients.length === 0
                ? 'Aucun client pour l’instant'
                : `${clients.length} client${clients.length > 1 ? 's' : ''} suivi${clients.length > 1 ? 's' : ''} par l’équipe`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <BasculeVue valeur={vue} options={[['cartes', 'Cartes'], ['tableau', 'Tableau']]} onChange={setVue} />
          {nouveauClient}
        </div>
      </div>

      {erreur && <Alerte ton="erreur" className="mt-7">{erreur}</Alerte>}

      {!donnees && !erreur && (
        <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-[168px] rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }} />
          ))}
        </div>
      )}

      {/* Compte inactif : la base ne lui montre aucun client */}
      {donnees && moi && !moi.actif && (
        <div className="mt-8 rounded-[14px] border-2 border-dashed py-16 px-6 text-center" style={{ borderColor: 'var(--cs-line)' }}>
          <p className="cs-h3">Votre compte attend son activation</p>
          <p className="cs-sub mt-1">Alvin ou Lucas doivent l’activer avant que vous voyiez les clients.</p>
        </div>
      )}

      {donnees && moi?.actif !== false && clients.length === 0 && (
        <div className="mt-8 rounded-[14px] border-2 border-dashed py-20 px-6 text-center" style={{ borderColor: 'var(--cs-line)' }}>
          <div className="w-12 h-12 rounded-xl mx-auto mb-4 flex items-center justify-center" style={{ backgroundColor: 'var(--cs-stone)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--cs-navy)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          </div>
          <p className="cs-h3">Aucun client pour l’instant</p>
          <p className="cs-sub mt-1 mb-6 mx-auto max-w-[52ch]">
            Un client se crée le jour où il signe son contrat d’accompagnement : un nom, une personne, la date et l’origine suffisent.
          </p>
          {nouveauClient}
        </div>
      )}

      {donnees && clients.length > 0 && (
        <div className="mt-7 space-y-3">
          {/* Recherche */}
          <div className="relative max-w-[520px]">
            <SearchIcon size={16} strokeWidth={2} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--cs-mist)' }} aria-hidden="true" />
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Nom, mail ou téléphone…"
              aria-label="Rechercher un client par nom, mail ou téléphone"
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

          {/* Statuts */}
          <div className="flex flex-wrap gap-0.5 p-1 rounded-[11px] bg-white w-fit max-w-full" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Filtrer par statut">
            <Filtre actif={!statut} onClick={() => setStatut(null)} libelle="Tous" nombre={clients.length} />
            {parStatut.filter(({ s, n }) => n > 0 || statut === s).map(({ s, n }) => (
              <Filtre key={s} actif={statut === s} onClick={() => setStatut(statut === s ? null : s)} libelle={LIBELLES_STATUT_CLIENT[s]} nombre={n} />
            ))}
          </div>

          {/* Portefeuille, à compléter, critères */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Affiner la liste">
            <Puce actif={portefeuille === 'miens'} onClick={() => setPortefeuille(portefeuille === 'miens' ? 'tous' : 'miens')}>
              Mes clients <Nombre n={nbMiens} />
            </Puce>
            <Puce actif={portefeuille === 'sans_charge'} onClick={() => setPortefeuille(portefeuille === 'sans_charge' ? 'tous' : 'sans_charge')}>
              Sans chargé <Nombre n={nbSansCharge} />
            </Puce>
            <Puce actif={aCompleter} onClick={() => setACompleter(!aCompleter)}>
              À compléter <Nombre n={nbACompleter} />
            </Puce>
            <button
              type="button"
              onClick={() => setCriteresOuverts(!criteresOuverts)}
              aria-expanded={criteresOuverts}
              aria-controls="clients-criteres"
              className="cs-btn rounded-full px-3.5"
            >
              <SlidersHorizontalIcon size={15} strokeWidth={2} aria-hidden="true" />
              Critères{nbCriteres > 0 ? ` (${nbCriteres})` : ''}
              <ChevronDownIcon size={15} strokeWidth={2} aria-hidden="true" className={`transition-transform ${criteresOuverts ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {criteresOuverts && (
            <div id="clients-criteres" className="cs-card p-[18px]">
              <p className="cs-hint mb-4">Qui cherche ce bien ? Les clients « peu importe la ville » sont inclus ; ceux qui n’ont pas renseigné un critère, non.</p>
              <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
                <div className="grid gap-1.5 content-start">
                  <label htmlFor="critere-ville" className="cs-field-label">Ville</label>
                  <Selecteur id="critere-ville" valeur={criteres.ville} onChange={(ville) => setCriteres({ ...criteres, ville })}>
                    <option value="">Toutes les villes</option>
                    {villes.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
                    {horsCatalogue.length > 0 && (
                      <optgroup label="Hors catalogue">
                        {horsCatalogue.map((v) => <option key={v} value={PREFIXE_HORS_CATALOGUE + v}>{v}</option>)}
                      </optgroup>
                    )}
                  </Selecteur>
                </div>
                <div className="grid gap-1.5 content-start">
                  <label htmlFor="critere-budget" className="cs-field-label">Budget d’au moins</label>
                  <SaisieMontant
                    id="critere-budget" valeur={criteres.budgetMin} placeholder="140 000"
                    onChange={(budgetMin) => setCriteres({ ...criteres, budgetMin })}
                  />
                </div>
                <GroupePuces id="critere-exploitation" legende="Exploitation">
                  {EXPLOITATIONS_RECHERCHEES.map((e) => (
                    <Puce key={e} actif={criteres.exploitation === e} onClick={() => setCriteres({ ...criteres, exploitation: criteres.exploitation === e ? '' : e })}>
                      {LIBELLES_EXPLOITATION[e]}
                    </Puce>
                  ))}
                </GroupePuces>
              </div>
              {nbCriteres > 0 && (
                <button type="button" onClick={() => setCriteres(CRITERES_RECHERCHE_VIDES)} className="cs-link cs-cible mt-4 text-[12px]">
                  Effacer les critères
                </button>
              )}
            </div>
          )}

          {filtresActifs && (
            <p className="flex flex-wrap items-center gap-3 text-[12px]" style={{ color: 'var(--cs-mist)' }} aria-live="polite">
              {filtres.length === 0 ? 'Aucun résultat' : `${filtres.length} résultat${filtres.length > 1 ? 's' : ''}`}
              <button type="button" onClick={effacerFiltres} className="cs-link cs-cible text-[12px]">Effacer les filtres</button>
            </p>
          )}
        </div>
      )}

      {donnees && clients.length > 0 && filtres.length === 0 && (
        <div className="py-16 text-center">
          <p className="cs-h3">Aucun client ne correspond</p>
          <p className="cs-sub mt-1 mb-4 mx-auto max-w-[56ch]">
            {nbCriteres > 0
              ? 'Personne ne cherche avec ces critères. Élargissez le budget ou la ville, ou effacez les filtres.'
              : portefeuille === 'miens' && !recherche.trim()
                ? 'Aucun client ne vous est attribué pour l’instant.'
                : 'Essayez un autre nom, un mail ou quelques chiffres du téléphone, ou effacez les filtres.'}
          </p>
          <button type="button" onClick={effacerFiltres} className="cs-btn">Effacer les filtres</button>
        </div>
      )}

      {donnees && filtres.length > 0 && tableau && (
        <div className="mt-5">
          <Tableau
            libelle="Clients"
            memoire="clients"
            lignes={filtres}
            cle={(c) => c.id}
            lien={(c) => `/clients/${c.id}`}
            triInitial={{ cle: 'nom', sens: 'asc' }}
            colonnes={colonnesClients(statutDe, comptes, villes, moi?.id ?? null)}
          />
        </div>
      )}

      {donnees && filtres.length > 0 && !tableau && (
        <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtres.map((c) => (
            <li key={c.id}>
              <CarteClient client={c} statut={statutDe(c)} comptes={comptes} villes={villes} moiId={moi?.id ?? null} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Nombre({ n }: { n: number }) {
  return <span className="text-[11px] font-bold tabular-nums opacity-70">{n}</span>
}

function Filtre({ actif, onClick, libelle, nombre }: { actif: boolean; onClick: () => void; libelle: string; nombre: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={`cs-cible inline-flex items-center gap-1.5 rounded-lg px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors ${actif ? '' : 'hover:text-[var(--cs-navy)]'}`}
      style={{ backgroundColor: actif ? 'var(--cs-navy)' : 'transparent', color: actif ? '#fff' : 'var(--cs-mist)' }}
    >
      {libelle}
      <span className="text-[11px] font-bold opacity-60 tabular-nums">{nombre}</span>
    </button>
  )
}

function CarteClient({ client, statut, comptes, villes, moiId }: { client: Client; statut: string; comptes: Compte[]; villes: Ville[]; moiId: string | null }) {
  const principale = client.personnes[0]
  const autres = client.personnes.length - 1
  const charge = comptes.find((c) => c.id === client.chargeId)
  const sansCharge = sansChargeActif(client.chargeId, comptes)
  const nomsVilles = [
    ...villes.filter((v) => client.villeIds.includes(v.id)).map((v) => v.nom),
    ...client.villesHorsCatalogue,
  ]
  const criteres = [
    client.budget !== null ? euros(client.budget) : null,
    client.exploitations.length ? client.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') : null,
    client.villeIndifferente ? ['Ville : peu importe', ...nomsVilles].join(', ') : nomsVilles.length ? nomsVilles.join(', ') : null,
  ].filter(Boolean)

  return (
    <Link
      href={`/clients/${client.id}`}
      className="cs-card flex h-full flex-col gap-2.5 p-[18px] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-[#C8C1B3] hover:shadow-[0_2px_4px_rgba(14,34,64,.05),0_14px_32px_-16px_rgba(14,34,64,.28)]"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="cs-h3 min-w-0 [overflow-wrap:anywhere]">{client.nom}</h2>
        <PastilleStatut statut={statut} />
      </div>

      {principale ? (
        <p className="text-[13px] leading-snug" style={{ color: 'var(--cs-ink)' }}>
          {nomPersonne(principale) || 'Personne sans nom'}
          {principale.telephone && <span className="tabular-nums" style={{ color: 'var(--cs-mist)' }}> · {afficherTelephone(principale.telephone)}</span>}
          {autres > 0 && <span style={{ color: 'var(--cs-mist)' }}> · +{autres} personne{autres > 1 ? 's' : ''}</span>}
        </p>
      ) : (
        <p className="cs-hint">Aucune personne enregistrée</p>
      )}

      <p className="text-[12.5px]" style={{ color: 'var(--cs-mist)' }}>
        {sansCharge ? (
          <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>
            Sans chargé{charge ? ` (${charge.nom}, compte inactif)` : ''}
          </span>
        ) : (
          <>Chargé : <span className="font-semibold" style={{ color: 'var(--cs-ink)' }}>{charge?.nom}{charge?.id === moiId ? ' (vous)' : ''}</span></>
        )}
      </p>

      <p className="mt-auto text-[12.5px] leading-snug" style={{ color: criteres.length ? 'var(--cs-ink)' : 'var(--cs-mist)' }}>
        {criteres.length ? criteres.join(' · ') : 'Critères à renseigner'}
      </p>

      {client.aCompleter && (
        <span className="cs-pill w-fit" style={{ backgroundColor: 'var(--cs-gold-wash)', color: 'var(--cs-gold-deep)' }}>
          <i aria-hidden="true" />
          À compléter
        </span>
      )}
    </Link>
  )
}

function colonnesClients(statutDe: (c: Client) => string, comptes: Compte[], villes: Ville[], moiId: string | null): Colonne<Client>[] {
  const nomCharge = (c: Client) => (sansChargeActif(c.chargeId, comptes) ? null : comptes.find((x) => x.id === c.chargeId)?.nom ?? null)
  const nomsVilles = (c: Client) => [...villes.filter((v) => c.villeIds.includes(v.id)).map((v) => v.nom), ...c.villesHorsCatalogue].join(', ')
  return [
    { cle: 'nom', libelle: 'Client', tri: (c) => c.nom, rendu: (c) => <span className="[overflow-wrap:anywhere]">{c.nom}</span> },
    { cle: 'statut', libelle: 'Statut', tri: (c) => LIBELLES_STATUT_CLIENT[statutDe(c) as StatutClient] ?? statutDe(c), rendu: (c) => <PastilleStatut statut={statutDe(c)} />, largeur: 'w-[140px]' },
    {
      cle: 'personne', libelle: 'Personne', tri: (c) => (c.personnes[0] ? nomPersonne(c.personnes[0]) || null : null),
      rendu: (c) => c.personnes[0] ? (
        <span>
          {nomPersonne(c.personnes[0]) || 'Sans nom'}
          {c.personnes[0].telephone && <span className="block text-[12px] tabular-nums" style={{ color: 'var(--cs-mist)' }}>{afficherTelephone(c.personnes[0].telephone)}</span>}
        </span>
      ) : <span style={{ color: 'var(--cs-mist)' }}>Aucune</span>,
    },
    {
      cle: 'charge', libelle: 'Chargé', tri: (c) => nomCharge(c) || null,
      rendu: (c) => nomCharge(c)
        ? <span>{nomCharge(c)}{c.chargeId === moiId ? ' (vous)' : ''}</span>
        : <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>Sans chargé</span>,
    },
    { cle: 'budget', libelle: 'Budget', tri: (c) => c.budget, rendu: (c) => (c.budget !== null ? euros(c.budget) : '—'), droite: true },
    { cle: 'exploitation', libelle: 'Exploitation', tri: (c) => c.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') || null, rendu: (c) => c.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') || '—' },
    { cle: 'villes', libelle: 'Villes', tri: (c) => (c.villeIndifferente ? 'Peu importe' : nomsVilles(c) || null), rendu: (c) => (c.villeIndifferente ? 'Peu importe' : nomsVilles(c) || '—') },
    { cle: 'signature', libelle: 'Signature', tri: (c) => c.dateSignature, rendu: (c) => (c.dateSignature ? dateLongue(c.dateSignature) : '—'), droite: true },
  ]
}
