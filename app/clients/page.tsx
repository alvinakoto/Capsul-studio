'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { PlusIcon, SlidersHorizontalIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { CarteClient, ContexteListeClients, PanneauClient, colonnesClients, type ListeClients } from '@/components/clients/EditionClient'
import { Alerte, GroupePuces, Puce, SaisieMontant, Selecteur } from '@/components/clients/champs'
import {
  CRITERES_RECHERCHE_VIDES, PREFIXE_HORS_CATALOGUE, cleRecherche, correspondCriteres, correspondRecherche,
  nombreCriteres, type CriteresRecherche,
} from '@/components/clients/recherche'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { listerClients, sansChargeActif, statutsAffiches, type Client } from '@/lib/supabase/clients'
import { clientsOuJInterviens } from '@/lib/supabase/operations'
import { listerVilles } from '@/lib/supabase/villes'
import {
  EXPLOITATIONS_RECHERCHEES, LIBELLES_EXPLOITATION, LIBELLES_STATUT_CLIENT, estClientActif, type StatutClient, type StatutClientDeduit,
} from '@/lib/data/suivi'
import type { Ville } from '@/lib/data/villes'
import {
  AfficherPlus, ChampRecherche, EnteteListe, Filtre, Nombre, PuceDepliante, PuceListe, RangeeFiltres, Resultats, Segments,
} from '@/components/ui/filtres'
import { BasculeVue, Tableau, useEcranLarge } from '@/components/ui/tableau'
import { booleen, nombrePositif, parmi, texte, useEtatGarde, type Valider } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'
import { useTitrePage } from '@/lib/hooks/titrePage'

// Écran Clients (spécification v2, section 9, écran 4), derrière le drapeau
// SUIVI_ACTIF : recherche tolérante, statuts, « Mes clients », « Sans chargé »,
// « À compléter », et critères pour répondre à « j'ai un bien à Troyes à
// 140 000 €, qui cherche ? ». Les infos des cartes et des lignes se modifient
// sur place (components/clients/EditionClient.tsx, docs/v2/modification-rapide) ;
// le nom du client ouvre sa fiche.
// La liste s'ouvre sur les clients actifs (ni terminés, ni OFF), 30 cartes à la fois (lot 1 de la reprise de
// l'interface, décembre 2026). Le nombre d'un filtre est celui des clients qu'il laisserait, les autres filtres
// gardés. Une recherche qui ne trouve personne ici montre ce qu'elle trouve parmi tous les clients.

type Portefeuille = 'tous' | 'miens' | 'sans_charge'
type FiltreStatut = 'actifs' | 'tous' | StatutClient | StatutClientDeduit
const STATUTS = Object.keys(LIBELLES_STATUT_CLIENT) as (StatutClient | StatutClientDeduit)[]
/** Actifs d'abord, puis chaque statut (les actifs, les terminés, les OFF), puis tous. */
const FILTRES_STATUT: { valeur: FiltreStatut; libelle: string }[] = [
  { valeur: 'actifs', libelle: 'Actifs' },
  ...STATUTS.filter(estClientActif).map((s) => ({ valeur: s, libelle: LIBELLES_STATUT_CLIENT[s] })),
  { valeur: 'termine', libelle: 'Terminés' }, { valeur: 'off', libelle: LIBELLES_STATUT_CLIENT.off },
  { valeur: 'tous', libelle: 'Tous' },
]
/** Cartes affichées d'un coup. */
const PAGE = 30

// Filtres gardés sur l'appareil, recherche tapée gardée pour l'onglet (lib/hooks/etatGarde.ts)
const validerVue = parmi(['cartes', 'tableau'] as const)
const validerStatut = parmi<FiltreStatut>(['actifs', 'tous', ...STATUTS])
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
  /** Clients sur l'une des opérations desquels j'interviens : je peux les modifier (option 2). */
  jinterviens: Set<string>
}

export default function ClientsPage() {
  useTitrePage('Clients')
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [recherche, setRecherche] = useEtatGarde('capsul.clients.recherche', '', { portee: 'onglet', valider: texte })
  const [statut, setStatut] = useEtatGarde<FiltreStatut>('capsul.filtre.clients.statut', 'actifs', { valider: validerStatut })
  const [portefeuille, setPortefeuille] = useEtatGarde<Portefeuille>('capsul.filtre.clients.portefeuille', 'tous', { valider: validerPortefeuille })
  const [aCompleter, setACompleter] = useEtatGarde('capsul.filtre.clients.a-completer', false, { valider: booleen })
  const [criteresGardes, setCriteres] = useEtatGarde('capsul.filtre.clients.criteres', CRITERES_RECHERCHE_VIDES, { valider: validerCriteres })
  const [criteresOuverts, setCriteresOuverts] = useEtatGarde('capsul.pref.clients-criteres-ouverts', false, { valider: booleen })
  const [nbAffiches, setNbAffiches] = useEtatGarde('capsul.clients.nombre', PAGE, { portee: 'onglet', valider: nombrePositif })
  // Cartes ou tableau (≥ 1 024 px)
  const [vue, setVue] = useEtatGarde('capsul.vue-clients', 'cartes', { valider: validerVue })
  const ecranLarge = useEcranLarge()
  const tableau = vue === 'tableau' && ecranLarge

  useEffect(() => {
    Promise.all([chargerEquipe(createClient()), listerClients(), listerVilles(), statutsAffiches()])
      .then(async ([equipe, clients, villes, statuts]) => {
        const jinterviens = equipe.moi ? await clientsOuJInterviens(equipe.moi.id) : new Set<string>()
        setDonnees({ clients, villes, statuts, jinterviens, ...equipe })
      })
      .catch((err) => {
        console.error('Chargement des clients échoué :', err)
        setErreur('Impossible de charger les clients. Vérifiez la connexion, puis rechargez la page.')
      })
  }, [])

  const clients = useMemo(() => donnees?.clients ?? [], [donnees])
  const comptes = useMemo(() => donnees?.comptes ?? [], [donnees])
  const villes = useMemo(() => donnees?.villes ?? [], [donnees])
  const moi = donnees?.moi ?? null
  const statuts = donnees?.statuts
  const jinterviens = donnees?.jinterviens
  const statutDe = useCallback((c: Client) => statuts?.get(c.id) ?? c.statut, [statuts])

  // Modification rapide : clients en cours de modification (gardés affichés malgré les filtres) et panneau ouvert
  const [epingles, setEpingles] = useState<ReadonlySet<string>>(() => new Set())
  const [panneau, setPanneau] = useState<string | null>(null)
  const epingler = useCallback((id: string, oui: boolean) => setEpingles((e) => {
    if (e.has(id) === oui) return e
    const suite = new Set(e)
    if (oui) suite.add(id)
    else suite.delete(id)
    return suite
  }), [])
  const liste = useMemo<ListeClients>(() => ({
    moi, comptes, villes, statutDe,
    intervient: (c) => !!jinterviens?.has(c.id),
    majClient: (id, m) => setDonnees((d) => d && {
      ...d,
      clients: d.clients.map((c) => (c.id === id ? { ...c, ...(typeof m === 'function' ? m(c) : m) } : c)),
    }),
    relireStatuts: () => {
      statutsAffiches()
        .then((s) => setDonnees((d) => d && { ...d, statuts: s }))
        .catch((err) => console.error('Relecture des statuts échouée :', err))
    },
    ouvrirPanneau: (c) => setPanneau(c.id),
    epingler,
  }), [moi, comptes, villes, statutDe, jinterviens, epingler])
  const clientPanneau = panneau ? clients.find((c) => c.id === panneau) ?? null : null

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

  const correspondStatut = (c: Client, f: FiltreStatut) => f === 'tous' || (f === 'actifs' ? estClientActif(statutDe(c)) : statutDe(c) === f)
  // Chaque filtre, vrai quand il n'est pas posé
  const filtres = {
    recherche: (c: Client) => correspondRecherche(c, recherche),
    statut: (c: Client) => correspondStatut(c, statut),
    portefeuille: (c: Client) => portefeuille === 'tous' || (portefeuille === 'miens' ? estMien(c) : estSansCharge(c)),
    aCompleter: (c: Client) => !aCompleter || c.aCompleter,
    criteres: (c: Client) => correspondCriteres(c, criteres, villes),
  }
  type Cle = keyof typeof filtres
  const passe = (c: Client, sauf?: Cle) => (Object.keys(filtres) as Cle[]).every((f) => f === sauf || filtres[f](c))
  /** Clients que ce filtre laisserait, les autres filtres gardés : le nombre affiché à côté de lui. */
  const nombreAvec = (cle: Cle, test: (c: Client) => boolean) => clients.filter((c) => passe(c, cle) && test(c)).length

  // Un client qu'on modifie reste affiché jusqu'à la fermeture de sa fenêtre ou de son panneau
  const visibles = clients.filter((c) => epingles.has(c.id) || panneau === c.id || passe(c))
  const cherche = recherche.trim() !== ''
  const trouves = cherche ? clients.filter(filtres.recherche) : []
  // Ce que la recherche trouve au-delà des filtres : montré tout de suite si rien n'y répond ici
  const ailleurs = cherche && visibles.length === 0 ? trouves : []

  // Les 7 statuts de Notion : Sous offre, Sous projet et Standby se déduisent des opérations (vue clients_liste)
  const statutsProposes = FILTRES_STATUT
    .map((f) => ({ ...f, nombre: nombreAvec('statut', (c) => correspondStatut(c, f.valeur)) }))
    .filter((f) => f.nombre > 0 || f.valeur === statut || f.valeur === 'actifs' || f.valeur === 'tous')
  const nbCriteres = nombreCriteres(criteres)
  const filtresActifs = cherche || statut !== 'actifs' || portefeuille !== 'tous' || aCompleter || nbCriteres > 0

  /** Tout voir de ce que la recherche trouve : les filtres partent, la recherche reste. */
  const retirerFiltres = () => {
    setStatut('tous')
    setPortefeuille('tous')
    setACompleter(false)
    setCriteres(CRITERES_RECHERCHE_VIDES)
  }
  const effacerFiltres = () => {
    retirerFiltres()
    setStatut('actifs')
    setRecherche('')
  }
  const changerStatut = (v: string) => { setStatut(validerStatut(v) ?? 'actifs'); setNbAffiches(PAGE) }

  const nouveauClient = (
    <Link href="/clients/nouveau" className="cs-btn cs-btn-primary h-10 px-4">
      <PlusIcon size={15} strokeWidth={2.4} aria-hidden="true" />
      Nouveau client
    </Link>
  )

  return (
    <ContexteListeClients.Provider value={liste}>
    <div className="mx-auto max-w-[1180px] px-4 pb-8 pt-5 md:px-10 lg:pt-7">
      <EnteteListe
        titre="Clients"
        onglets={donnees && clients.length > 0 && (
          <div className="lg:hidden">
            <PuceListe id="clients-statut" nom="Statut des clients affichés" valeur={statut} onChange={changerStatut} options={statutsProposes} />
          </div>
        )}
        recherche={donnees && clients.length > 0 && (
          <ChampRecherche
            valeur={recherche} onChange={(v) => { setRecherche(v); setNbAffiches(PAGE) }} placeholder="Nom, mail ou téléphone…"
            libelle="Rechercher un client par nom, mail ou téléphone"
          />
        )}
        vue={<BasculeVue valeur={vue} options={[['cartes', 'Cartes'], ['tableau', 'Tableau']]} onChange={setVue} />}
        action={nouveauClient}
      />

      {erreur && <Alerte ton="erreur" className="mt-6">{erreur}</Alerte>}

      {!donnees && !erreur && (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-[150px] rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }} />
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
        <div className="mt-3 space-y-2 lg:mt-4 lg:space-y-3">
          {/* Statuts : à partir de 1 024 px (en dessous, à côté du titre) */}
          <Segments libelle="Filtrer par statut">
            {statutsProposes.map((f) => (
              <Filtre key={f.valeur} actif={statut === f.valeur} onClick={() => changerStatut(f.valeur)} libelle={f.libelle} nombre={f.nombre} />
            ))}
          </Segments>

          <RangeeFiltres libelle="Affiner la liste">
            <Puce actif={portefeuille === 'miens'} onClick={() => setPortefeuille(portefeuille === 'miens' ? 'tous' : 'miens')}>
              Mes clients <Nombre n={nombreAvec('portefeuille', estMien)} />
            </Puce>
            <Puce actif={portefeuille === 'sans_charge'} onClick={() => setPortefeuille(portefeuille === 'sans_charge' ? 'tous' : 'sans_charge')}>
              Sans chargé <Nombre n={nombreAvec('portefeuille', estSansCharge)} />
            </Puce>
            <Puce actif={aCompleter} onClick={() => setACompleter(!aCompleter)}>
              À compléter <Nombre n={nombreAvec('aCompleter', (c) => c.aCompleter)} />
            </Puce>
            <PuceDepliante
              libelle="Critères" icone={<SlidersHorizontalIcon size={14} strokeWidth={2.1} aria-hidden="true" />} nombre={nbCriteres}
              ouvert={criteresOuverts} onClick={() => setCriteresOuverts(!criteresOuverts)} bloc="clients-criteres"
            />
          </RangeeFiltres>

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
                <button type="button" onClick={() => setCriteres(CRITERES_RECHERCHE_VIDES)} className="cs-link cs-cible mt-4 text-[13px]">
                  Effacer les critères
                </button>
              )}
            </div>
          )}

          {filtresActifs && (
            <Resultats n={visibles.length} horsFiltres={trouves.length - trouves.filter((c) => passe(c)).length} onToutVoir={retirerFiltres} onEffacer={effacerFiltres} />
          )}
        </div>
      )}

      {donnees && clients.length > 0 && visibles.length === 0 && (
        ailleurs.length > 0 ? (
          <section className="mt-6" aria-labelledby="titre-ailleurs">
            <h2 id="titre-ailleurs" className="mb-2 text-[14px] font-bold" style={{ color: 'var(--cs-navy)' }}>
              Rien avec vos filtres, mais {ailleurs.length === 1 ? 'un client correspond' : `${ailleurs.length} clients correspondent`} dans tout Studio
            </h2>
            <GrilleClients clients={ailleurs.slice(0, PAGE)} />
          </section>
        ) : (
          <div className="py-16 text-center">
            <p className="cs-h3">Aucun client ne correspond</p>
            <p className="cs-sub mt-1 mb-4 mx-auto max-w-[56ch]">
              {nbCriteres > 0
                ? 'Personne ne cherche avec ces critères. Élargissez le budget ou la ville, ou effacez les filtres.'
                : portefeuille === 'miens' && !cherche
                  ? 'Aucun client ne vous est attribué ici.'
                  : 'Essayez un autre nom, un mail ou quelques chiffres du téléphone, ou effacez les filtres.'}
            </p>
            <button type="button" onClick={effacerFiltres} className="cs-btn">Effacer les filtres</button>
          </div>
        )
      )}

      {donnees && visibles.length > 0 && tableau && (
        <div className="mt-4">
          <Tableau
            libelle="Clients"
            memoire="clients"
            lignes={visibles}
            cle={(c) => c.id}
            lien={(c) => `/clients/${c.id}`}
            triInitial={{ cle: 'nom', sens: 'asc' }}
            colonnes={colonnesClients(liste)}
            ouvrirAuClic={false}
          />
        </div>
      )}

      {donnees && visibles.length > 0 && !tableau && (
        <div className="mt-4">
          <GrilleClients clients={visibles.slice(0, nbAffiches)} />
          <AfficherPlus restant={visibles.length - nbAffiches} pas={PAGE} onPlus={() => setNbAffiches((n) => n + PAGE)} />
        </div>
      )}

      {clientPanneau && <PanneauClient key={clientPanneau.id} client={clientPanneau} onFermer={() => setPanneau(null)} />}
    </div>
    </ContexteListeClients.Provider>
  )
}

function GrilleClients({ clients }: { clients: Client[] }) {
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
      {clients.map((c) => <li key={c.id}><CarteClient client={c} /></li>)}
    </ul>
  )
}
