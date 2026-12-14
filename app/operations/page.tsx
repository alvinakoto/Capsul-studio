'use client'

import { Suspense, useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ChevronDownIcon, ChevronRightIcon, PlusIcon, SlidersHorizontalIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import CarteOperation from '@/components/operations/CarteOperation'
import VueGantt from '@/components/operations/gantt/VueGantt'
import {
  ContexteListeOperations, PanneauOperation, SANS_REFERENT, colonnesOperations, type ChampOperation, type ListeOperations,
} from '@/components/operations/EditionOperation'
import { FeuilleAbandon, FeuilleEtape, FeuilleFinDossier } from '@/components/operations/FeuillesOperation'
import { MessageFlottant } from '@/components/ui/message'
import { Tableau, useEcran, useEcranLarge } from '@/components/ui/tableau'
import { booleen, listeDe, parmi, texte, useEtatGarde, type Valider } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'
import { Alerte, Puce, Selecteur } from '@/components/clients/champs'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { chargesDesClients, modifierClient } from '@/lib/supabase/clients'
import {
  abandonner, changerEtape, chargerOperation, chargesHistoriques, clientsOuJInterviens, fusionnerColonnes, listerTableau, mesOperations,
  messageErreurOperation, modifierOperation, peutModifierOperation, rejoindre,
  type ColonnesOperation, type LigneTableau, type Operation,
} from '@/lib/supabase/operations'
import { listerVilles } from '@/lib/supabase/villes'
import type { Ville } from '@/lib/data/villes'
import {
  ETAPES, LIBELLES_ETAPE, LIBELLES_NATURE, LIBELLES_STATUT_OPERATION, NATURES_OPERATION, type Etape,
  type NatureOperation,
} from '@/lib/data/suivi'

// Écran Opérations (spécification v2, section 9, écran 2), derrière le drapeau
// SUIVI_ACTIF. En cours : colonnes par étape à partir de 1 280 px, puces
// d'étapes avec compteurs puis liste en dessous. Pas de glisser-déposer :
// l'étape change par sa feuille, sur l'opération. Onglet Terminées : compteurs
// par année, ville et chargé.
// Vue Gantt (docs/v2/vue-gantt) : à partir de 1 024 px, sur l'onglet En cours,
// choisie par la bascule Colonnes | Gantt et gardée dans l'adresse (?vue=gantt).
// Les filtres de la page s'y appliquent.
// Vue, onglet et filtres gardés sur l'appareil (lib/hooks/etatGarde.ts) : la page revient comme on l'a
// laissée, après un rechargement, un retour depuis une opération ou un passage par le menu.
// Modification rapide (components/operations/EditionOperation.tsx, docs/v2/modification-rapide) : les
// infos des cartes et des lignes se modifient sur place, l'étape par sa feuille ; l'adresse ouvre la fiche.

type Onglet = 'en_cours' | 'terminees' | 'abandonnees'
type Vue = 'colonnes' | 'liste' | 'gantt'
type Compteur = { type: 'annee' | 'ville' | 'charge'; valeur: string }
const ETAPES_EN_COURS = ETAPES.filter((e) => e !== 'terminee')
const VUES: Vue[] = ['colonnes', 'liste', 'gantt']
const validerVue = parmi(VUES)
const validerOnglet = parmi<Onglet>(['en_cours', 'terminees', 'abandonnees'])
const validerNature = parmi(NATURES_OPERATION)
const validerStatut = parmi<'en_cours' | 'standby'>(['en_cours', 'standby'])
const validerEtape = parmi(ETAPES_EN_COURS)
const validerCompteur: Valider<Compteur> = (v) => {
  const c = v as Partial<Compteur> | null
  return c && (c.type === 'annee' || c.type === 'ville' || c.type === 'charge') && typeof c.valeur === 'string'
    ? { type: c.type, valeur: c.valeur }
    : undefined
}
const validerRepliees = listeDe(ETAPES_EN_COURS)
const AUCUNE_ETAPE: Etape[] = []

interface Donnees {
  operations: LigneTableau[]
  comptes: Compte[]
  moi: Compte | null
  miennes: Set<string>
  historiques: Map<string, string>
  villes: Ville[]
  /** Chargé du client de chaque opération : les droits en dépendent (peutModifierOperation). */
  chargesClients: Map<string, string | null>
  /** Clients sur l'une des opérations desquels j'interviens : je peux modifier toutes leurs opérations. */
  jinterviens: Set<string>
}

/** Relecture après une modification : la liste, « Mes opérations » et les clients où j'interviens. */
async function relireListe(moiId: string | null) {
  const [operations, miennes, jinterviens] = await Promise.all([
    listerTableau(),
    moiId ? mesOperations(moiId) : Promise.resolve(new Set<string>()),
    moiId ? clientsOuJInterviens(moiId) : Promise.resolve(new Set<string>()),
  ])
  return { operations, miennes, jinterviens }
}

// Relectures après modification : seule la plus récente s'applique (une plus ancienne, arrivée après,
// montrerait un état dépassé). Une seule page des opérations à la fois : un compteur du module suffit.
let derniereRelecture = 0
async function relireSiDerniere(moiId: string | null) {
  const n = ++derniereRelecture
  const lu = await relireListe(moiId)
  return n === derniereRelecture ? lu : null
}

/** Année comptée d'une opération terminée : celle de l'acte, sinon de l'offre validée, sinon de la création. */
const annee = (o: LigneTableau) => (o.dateActe ?? o.dateOffreValidee ?? o.creeLe).slice(0, 4)

// useSearchParams dans une page construite d'avance : un Suspense autour (Next.js 16)
export default function OperationsPage() {
  return (
    <Suspense fallback={null}>
      <PageOperations />
    </Suspense>
  )
}

function PageOperations() {
  // Vue : celle de l'adresse (?vue=, lien partagé, retour arrière), sinon la dernière choisie sur cet appareil
  const v = useSearchParams().get('vue')
  const vueAdresse = validerVue(v)
  const [vueGardee, setVueGardee] = useEtatGarde<Vue>('capsul.pref.operations-vue', 'colonnes', { valider: validerVue })
  const vue: Vue = vueAdresse ?? vueGardee
  const ecranLarge = useEcranLarge()
  // ≥ 1 280 px : colonnes par étape (le filtre d'étape, posé sur un écran plus petit, n'y a pas de sens)
  const ecranColonnes = useEcran('(min-width: 80rem)')
  // API d'historique native (prise en charge par Next, useSearchParams suit) : après un chargement direct de
  // « ?vue=gantt », router.replace remettait l'ancienne adresse (constaté en recette, Next 16.2)
  // Retour aux colonnes : les cartes se rechargent (les dates ont pu changer dans le Gantt)
  const [rechargement, setRechargement] = useState(0)
  const changerVue = (v: Vue) => {
    if (v !== 'gantt' && vue === 'gantt') setRechargement((n) => n + 1)
    setVueGardee(v)
    window.history.replaceState(null, '', `?vue=${v}`)
  }
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [onglet, setOnglet] = useEtatGarde<Onglet>('capsul.filtre.operations.onglet', 'en_cours', { valider: validerOnglet })
  const [miennes, setMiennes] = useEtatGarde('capsul.filtre.operations.miennes', false, { valider: booleen })
  const [villeGardee, setVille] = useEtatGarde('capsul.filtre.operations.ville', '', { valider: texte })
  const [chargeGarde, setCharge] = useEtatGarde('capsul.filtre.operations.referent', '', { valider: texte })
  const [nature, setNature] = useEtatGarde<NatureOperation | null>('capsul.filtre.operations.nature', null, { valider: validerNature })
  const [statut, setStatut] = useEtatGarde<'en_cours' | 'standby' | null>('capsul.filtre.operations.statut', null, { valider: validerStatut })
  const [etape, setEtape] = useEtatGarde<Etape | null>('capsul.filtre.operations.etape', null, { valider: validerEtape })
  const [compteurGarde, setCompteur] = useEtatGarde<Compteur | null>('capsul.filtre.operations.compteur', null, { valider: validerCompteur })
  // Colonnes repliées du tableau (≥ 1 280 px)
  const [repliees, setRepliees] = useEtatGarde<Etape[]>('capsul.colonnes-repliees', AUCUNE_ETAPE, { valider: validerRepliees })
  const basculerColonne = (e: Etape) => setRepliees((r) => (r.includes(e) ? r.filter((x) => x !== e) : [...r, e]))
  // Sur téléphone, les filtres secondaires se replient derrière un bouton
  const [filtresOuverts, setFiltresOuverts] = useEtatGarde('capsul.pref.operations-filtres-ouverts', false, { valider: booleen })

  useEffect(() => {
    const supabase = createClient()
    chargerEquipe(supabase)
      .then(async (equipe) => {
        const [lu, historiques, villes, chargesClients] = await Promise.all([
          relireListe(equipe.moi?.id ?? null),
          chargesHistoriques(),
          listerVilles(),
          chargesDesClients(),
        ])
        setDonnees({ ...lu, historiques, villes, chargesClients, ...equipe })
      })
      .catch((err) => {
        console.error('Chargement des opérations échoué :', err)
        setErreur('Impossible de charger les opérations. Vérifiez la connexion, puis rechargez la page.')
      })
  }, [])

  useEffect(() => {
    if (rechargement === 0) return
    listerTableau()
      .then((operations) => setDonnees((d) => d && { ...d, operations }))
      .catch((err) => console.error('Rechargement des opérations échoué :', err))
  }, [rechargement])

  const operations = useMemo(() => donnees?.operations ?? [], [donnees])
  const comptes = useMemo(() => donnees?.comptes ?? [], [donnees])
  const villes = useMemo(() => donnees?.villes ?? [], [donnees])
  const moi = donnees?.moi ?? null
  const chargesClients = donnees?.chargesClients
  const jinterviens = donnees?.jinterviens

  // ─── Modification rapide ───────────────────────────────────────────────────
  const [epingles, setEpingles] = useState<ReadonlySet<string>>(() => new Set())
  const [panneau, setPanneau] = useState<{ id: string; champ: ChampOperation | null } | null>(null)
  const [feuilleEtape, setFeuilleEtape] = useState<{ operation: Operation; cible: Etape | null } | null>(null)
  const [feuilleAbandon, setFeuilleAbandon] = useState<LigneTableau | null>(null)
  const [finDossier, setFinDossier] = useState<{ clientId: string; nom: string } | null>(null)
  const [message, setMessage] = useState<{ texte: string; erreur?: boolean } | null>(null)
  useEffect(() => {
    if (!message) return
    const minuterie = setTimeout(() => setMessage(null), message.erreur ? 9000 : 6000)
    return () => clearTimeout(minuterie)
  }, [message])

  const relire = useCallback(async () => {
    try {
      const lu = await relireSiDerniere(moi?.id ?? null)
      if (lu) setDonnees((d) => d && { ...d, ...lu })
    } catch (err) {
      console.error('Relecture des opérations échouée :', err)
    }
  }, [moi])

  const epingler = useCallback((id: string, oui: boolean) => setEpingles((e) => {
    if (e.has(id) === oui) return e
    const suite = new Set(e)
    if (oui) suite.add(id)
    else suite.delete(id)
    return suite
  }), [])

  const edition = useMemo<ListeOperations>(() => ({
    moi, comptes, villes,
    peutModifier: (o) => peutModifierOperation(chargesClients?.get(o.clientId) ?? null, moi, comptes, !!jinterviens?.has(o.clientId)),
    enregistrer: async (id, colonnes: ColonnesOperation) => {
      await modifierOperation(id, colonnes)
      setDonnees((d) => d && { ...d, operations: d.operations.map((o) => (o.id === id ? fusionnerColonnes(o, colonnes, d.villes) : o)) })
      void relire()
    },
    ouvrirEtape: (o, cible) => {
      chargerOperation(o.id)
        .then((complete) => {
          if (complete) setFeuilleEtape({ operation: complete.operation, cible })
          else setMessage({ texte: 'Cette opération n’existe plus. Rechargez la page.', erreur: true })
        })
        .catch((err) => setMessage({ texte: messageErreurOperation(err), erreur: true }))
    },
    ouvrirAbandon: (o) => setFeuilleAbandon(o),
    agir: async (_o, action, texteSucces) => {
      try {
        await action()
        setMessage({ texte: texteSucces })
        await relire()
        return true
      } catch (err) {
        setMessage({ texte: messageErreurOperation(err), erreur: true })
        await relire()
        return false
      }
    },
    rejoindre: async (o) => {
      if (!moi) return
      try {
        await rejoindre(o.id, moi.id)
        setMessage({ texte: `Vous suivez ${o.adresse} : vous pouvez la modifier.` })
      } catch (err) {
        setMessage({ texte: messageErreurOperation(err), erreur: true })
      }
      await relire()
    },
    ouvrirPanneau: (o, champ) => setPanneau({ id: o.id, champ }),
    epingler,
  }), [moi, comptes, villes, chargesClients, jinterviens, relire, epingler])
  const operationPanneau = panneau ? operations.find((o) => o.id === panneau.id) ?? null : null

  /** Feuille d'étape validée : écriture, relecture, et au passage en Terminée la question de fin du dernier dossier. */
  const passerEtape = async (etape: Etape, complement: ColonnesOperation): Promise<boolean> => {
    const f = feuilleEtape
    if (!f) return false
    try {
      await changerEtape(f.operation.id, etape, complement)
    } catch (err) {
      setMessage({ texte: messageErreurOperation(err), erreur: true })
      return false
    }
    setFeuilleEtape(null)
    setMessage({ texte: `Étape : ${LIBELLES_ETAPE[etape]} · ${f.operation.adresse}` })
    await relire()
    if (etape === 'terminee') {
      const autres = operations.some((x) => x.id !== f.operation.id && x.clientId === f.operation.clientId && (x.statut === 'en_cours' || x.statut === 'standby'))
      const nom = operations.find((x) => x.id === f.operation.id)?.clientNom ?? ''
      if (!autres) setFinDossier({ clientId: f.operation.clientId, nom })
    }
    return true
  }

  const nomCompte = (id: string | null) => (id ? comptes.find((c) => c.id === id)?.nom ?? null : null)
  const chargeCompte = (o: LigneTableau) =>
    donnees?.historiques.get(o.id) ?? nomCompte(o.chargeId) ?? SANS_REFERENT

  const parOnglet = {
    en_cours: operations.filter((o) => o.statut === 'en_cours' || o.statut === 'standby'),
    terminees: operations.filter((o) => o.statut === 'terminee'),
    abandonnees: operations.filter((o) => o.statut === 'abandonnee'),
  }

  const estMienne = (o: LigneTableau) => !!moi && (o.chargeId === moi.id || !!donnees?.miennes.has(o.id))
  const villesPresentes = [...new Set(operations.map((o) => o.villeNom).filter((v): v is string => !!v))]
    .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
  const referents = comptes.filter((c) => operations.some((o) => o.chargeId === c.id))
  // Filtre gardé qui ne correspond plus à rien (ville sans opération, référent parti) : ignoré
  const ville = villesPresentes.includes(villeGardee) ? villeGardee : ''
  const charge = referents.some((c) => c.id === chargeGarde) ? chargeGarde : ''
  const valeurCompteur = (type: Compteur['type'], o: LigneTableau) =>
    type === 'annee' ? annee(o) : type === 'ville' ? o.villeNom ?? 'Sans ville' : chargeCompte(o)
  const compteur = compteurGarde && parOnglet.terminees.some((o) => valeurCompteur(compteurGarde.type, o) === compteurGarde.valeur)
    ? compteurGarde
    : null
  // Retour depuis une opération, rechargement : même position dans la page
  useDefilementGarde('operations', !!donnees)

  /** Filtres communs, sans le statut ni le compteur des terminées (qui restent ainsi tous visibles). Une
   * opération qu'on modifie reste affichée jusqu'à la fermeture de sa fenêtre ou de son panneau. */
  const filtrerSansCompteur = (lignes: LigneTableau[]) => lignes.filter((o) => epingles.has(o.id) || panneau?.id === o.id || (
    (!miennes || estMienne(o)) && (!ville || o.villeNom === ville) && (!charge || o.chargeId === charge) && (!nature || o.nature === nature)))

  const filtrer = (lignes: LigneTableau[]) => filtrerSansCompteur(lignes).filter((o) =>
    (onglet !== 'en_cours' || !statut || o.statut === statut)
    && (onglet !== 'terminees' || !compteur
      || valeurCompteur(compteur.type, o) === compteur.valeur))

  const visibles = filtrer(parOnglet[onglet])
  // Opérations retenues par les filtres, passées au Gantt en une chaîne (valeur simple, stable d'un affichage à l'autre)
  const idsVisibles = visibles.map((o) => o.id).join(',')
  const gantt = vue === 'gantt' && onglet === 'en_cours' && ecranLarge
  // Liste : le tableau, sur les trois onglets (≥ 1 024 px)
  const liste = vue === 'liste' && ecranLarge
  // Filtre d'étape : seulement avec les puces d'étapes (En cours, sous 1 280 px) ; gardé pour y revenir
  const etapeFiltre = onglet === 'en_cours' && !ecranColonnes ? etape : null
  const visiblesEtape = etapeFiltre ? visibles.filter((o) => o.etape === etapeFiltre) : visibles
  const filtresActifs = miennes || !!ville || !!charge || !!nature || !!statut || !!etapeFiltre || !!compteur
  const nbFiltresSecondaires = [ville, charge, nature, statut].filter(Boolean).length

  const effacerFiltres = () => {
    setMiennes(false); setVille(''); setCharge(''); setNature(null); setStatut(null); setEtape(null); setCompteur(null)
  }
  const changerOnglet = (o: Onglet) => { setOnglet(o); setEtape(null); setCompteur(null); setStatut(null) }
  // Adresse qui demande une vue (lien, retour arrière) : elle devient la vue gardée. L'onglet n'est jamais
  // forcé (hors En cours, la vue Gantt affiche les cartes) : il garderait sinon ses filtres effacés
  const suivreAdresse = useEffectEvent((v: Vue) => setVueGardee(v))
  useEffect(() => { if (vueAdresse) suivreAdresse(vueAdresse) }, [vueAdresse])

  const nouvelle = (
    <Link href="/operations/nouvelle" className="cs-btn cs-btn-primary h-10 px-4">
      <PlusIcon size={15} strokeWidth={2.4} aria-hidden="true" />
      Nouvelle opération
    </Link>
  )

  return (
    <ContexteListeOperations.Provider value={edition}>
    <div className="max-w-[1440px] mx-auto px-4 md:px-10 py-8">
      <div className="flex items-end justify-between gap-5 flex-wrap">
        <div>
          <p className="cs-eyebrow">Capsul Studio</p>
          <h1 className="cs-h1 mt-1.5">Opérations</h1>
          {donnees && (
            <p className="text-[13.5px] mt-1" style={{ color: 'var(--cs-mist)' }}>
              {parOnglet.en_cours.length === 0
                ? 'Aucune opération en cours'
                : `${parOnglet.en_cours.length} opération${parOnglet.en_cours.length > 1 ? 's' : ''} en cours`}
            </p>
          )}
        </div>
        {nouvelle}
      </div>

      {erreur && <Alerte ton="erreur" className="mt-7">{erreur}</Alerte>}

      {!donnees && !erreur && (
        <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-[150px] rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }} />
          ))}
        </div>
      )}

      {donnees && moi && !moi.actif && (
        <div className="mt-8 rounded-[14px] border-2 border-dashed py-16 px-6 text-center" style={{ borderColor: 'var(--cs-line)' }}>
          <p className="cs-h3">Votre compte attend son activation</p>
          <p className="cs-sub mt-1">Alvin ou Lucas doivent l’activer avant que vous voyiez les opérations.</p>
        </div>
      )}

      {donnees && moi?.actif !== false && operations.length === 0 && (
        <div className="mt-8 rounded-[14px] border-2 border-dashed py-20 px-6 text-center" style={{ borderColor: 'var(--cs-line)' }}>
          <p className="cs-h3">Aucune opération pour l’instant</p>
          <p className="cs-sub mt-1 mb-6 mx-auto max-w-[52ch]">
            Une opération naît d’un client : depuis sa fiche, ou depuis une fiche d’analyse retenue pour lui.
          </p>
          {nouvelle}
        </div>
      )}

      {donnees && operations.length > 0 && (
        <div className="mt-7 space-y-3">
          {/* Onglets, et la bascule Colonnes | Gantt (ordinateur, onglet En cours) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-0.5 p-1 rounded-[11px] bg-white w-fit max-w-full" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Opérations affichées">
              <Filtre actif={onglet === 'en_cours'} onClick={() => changerOnglet('en_cours')} libelle="En cours" nombre={parOnglet.en_cours.length} />
              <Filtre actif={onglet === 'terminees'} onClick={() => changerOnglet('terminees')} libelle="Terminées" nombre={parOnglet.terminees.length} />
              <Filtre actif={onglet === 'abandonnees'} onClick={() => changerOnglet('abandonnees')} libelle="Abandonnées" nombre={parOnglet.abandonnees.length} />
            </div>
            <div className="hidden lg:flex gap-0.5 p-1 rounded-[11px] bg-white" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Vue">
              <Filtre actif={vue === 'colonnes' || (vue === 'gantt' && onglet !== 'en_cours')} onClick={() => changerVue('colonnes')} libelle={onglet === 'en_cours' ? 'Colonnes' : 'Cartes'} />
              <Filtre actif={vue === 'liste'} onClick={() => changerVue('liste')} libelle="Liste" />
              {onglet === 'en_cours' && <Filtre actif={vue === 'gantt'} onClick={() => changerVue('gantt')} libelle="Gantt" />}
            </div>
          </div>

          {/* Filtres : « Mes opérations » toujours visible, les autres repliés sur téléphone */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Affiner la liste">
            <Puce actif={miennes} onClick={() => setMiennes(!miennes)}>
              Mes opérations <Nombre n={parOnglet[onglet].filter(estMienne).length} />
            </Puce>
            <button
              type="button"
              onClick={() => setFiltresOuverts(!filtresOuverts)}
              aria-expanded={filtresOuverts}
              aria-controls="operations-filtres"
              className="cs-btn rounded-full px-3.5 md:hidden"
            >
              <SlidersHorizontalIcon size={15} strokeWidth={2} aria-hidden="true" />
              Filtres{nbFiltresSecondaires > 0 ? ` (${nbFiltresSecondaires})` : ''}
              <ChevronDownIcon size={15} strokeWidth={2} aria-hidden="true" className={`transition-transform ${filtresOuverts ? 'rotate-180' : ''}`} />
            </button>
          </div>
          <div id="operations-filtres" className={`${filtresOuverts ? 'flex' : 'hidden'} md:flex flex-wrap items-center gap-2`} role="group" aria-label="Autres filtres">
            {onglet === 'en_cours' && (['en_cours', 'standby'] as const).map((s) => (
              <Puce key={s} actif={statut === s} onClick={() => setStatut(statut === s ? null : s)}>
                {LIBELLES_STATUT_OPERATION[s]} <Nombre n={parOnglet.en_cours.filter((o) => o.statut === s).length} />
              </Puce>
            ))}
            {NATURES_OPERATION.map((n) => (
              <Puce key={n} actif={nature === n} onClick={() => setNature(nature === n ? null : n)}>
                {LIBELLES_NATURE[n]}
              </Puce>
            ))}
            <div className="w-[170px]">
              <label htmlFor="filtre-ville" className="sr-only">Ville</label>
              <Selecteur id="filtre-ville" valeur={ville} onChange={setVille}>
                <option value="">Toutes les villes</option>
                {villesPresentes.map((v) => <option key={v} value={v}>{v}</option>)}
              </Selecteur>
            </div>
            <div className="w-[190px]">
              <label htmlFor="filtre-charge" className="sr-only">Référent</label>
              <Selecteur id="filtre-charge" valeur={charge} onChange={setCharge}>
                <option value="">Tous les référents</option>
                {referents.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.id === moi?.id ? ' (vous)' : ''}</option>)}
              </Selecteur>
            </div>
          </div>

          {filtresActifs && (
            <p className="flex flex-wrap items-center gap-3 text-[12px]" style={{ color: 'var(--cs-mist)' }} aria-live="polite">
              {(() => { const n = gantt || liste ? visibles.length : visiblesEtape.length; return n === 0 ? 'Aucun résultat' : `${n} résultat${n > 1 ? 's' : ''}` })()}
              <button type="button" onClick={effacerFiltres} className="cs-link cs-cible text-[12px]">Effacer les filtres</button>
            </p>
          )}
        </div>
      )}

      {/* Gantt (≥ 1 024 px), à la place des colonnes et de la liste ; jamais monté sur un petit écran */}
      {donnees && gantt && parOnglet.en_cours.length > 0 && (
        <VueGantt idsVisibles={idsVisibles} comptes={comptes} moi={moi} />
      )}

      {/* En cours : colonnes par étape (≥ 1 280 px) */}
      {donnees && onglet === 'en_cours' && parOnglet.en_cours.length > 0 && (
        <div className={gantt || liste ? 'lg:hidden' : undefined}>
          {/* Colonnes d'au moins 210 px, repliables en bande étroite (clic sur l'en-tête, choix gardé dans le
              navigateur) : le tableau défile à l'horizontale quand l'écran est juste */}
          <div className="mt-6 hidden xl:block overflow-x-auto pb-2">
          <div className="flex gap-3 items-start">
            {ETAPES_EN_COURS.map((e) => {
              const colonne = visibles.filter((o) => o.etape === e)
              const repliee = repliees.includes(e)
              if (repliee) {
                return (
                  <section key={e} aria-label={`${LIBELLES_ETAPE[e]}, colonne repliée`} className="shrink-0 w-11 self-stretch rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }}>
                    <button
                      type="button"
                      onClick={() => basculerColonne(e)}
                      aria-expanded={false}
                      title={`Déplier ${LIBELLES_ETAPE[e]}`}
                      className="w-full h-full min-h-[160px] flex flex-col items-center gap-2 py-3 rounded-[14px] hover:bg-[rgba(14,34,64,.05)]"
                      style={{ color: 'var(--cs-navy)' }}
                    >
                      <ChevronRightIcon size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span className="text-[11px] tabular-nums opacity-60">{colonne.length}</span>
                      <span className="text-[12px] font-bold whitespace-nowrap [writing-mode:vertical-rl] rotate-180">{LIBELLES_ETAPE[e]}</span>
                    </button>
                  </section>
                )
              }
              return (
                <section key={e} aria-labelledby={`colonne-${e}`} className="flex-1 min-w-[210px] rounded-[14px] p-2" style={{ backgroundColor: 'var(--cs-stone)' }}>
                  <h2 id={`colonne-${e}`} className="text-[12px] font-bold" style={{ color: 'var(--cs-navy)' }}>
                    <button
                      type="button"
                      onClick={() => basculerColonne(e)}
                      aria-expanded={true}
                      title={`Replier ${LIBELLES_ETAPE[e]}`}
                      className="w-full flex items-center gap-1.5 px-1.5 pt-1 pb-2 rounded-lg text-left group"
                    >
                      <ChevronDownIcon size={14} strokeWidth={2.2} aria-hidden="true" className="opacity-50 group-hover:opacity-100" />
                      <span className="flex-1">{LIBELLES_ETAPE[e]}</span>
                      <span className="text-[11px] tabular-nums opacity-60">{colonne.length}</span>
                    </button>
                  </h2>
                  {colonne.length === 0 ? (
                    <p className="cs-hint px-1.5 pb-2">Aucune opération</p>
                  ) : (
                    <ul className="space-y-2">
                      {colonne.map((o) => <li key={o.id}><CarteOperation operation={o} comptes={comptes} /></li>)}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
          </div>

          {/* Puces d'étapes puis liste (< 1 280 px) */}
          <div className="xl:hidden mt-5">
            <div className="-mx-4 px-4 overflow-x-auto pb-1">
              <div className="flex gap-2 w-max" role="group" aria-label="Filtrer par étape">
                <Puce actif={!etape} onClick={() => setEtape(null)}>Toutes <Nombre n={visibles.length} /></Puce>
                {ETAPES_EN_COURS.map((e) => (
                  <Puce key={e} actif={etape === e} onClick={() => setEtape(etape === e ? null : e)}>
                    {LIBELLES_ETAPE[e]} <Nombre n={visibles.filter((o) => o.etape === e).length} />
                  </Puce>
                ))}
              </div>
            </div>
            <ListeCartes operations={visiblesEtape} comptes={comptes} avecEtape />
          </div>
        </div>
      )}

      {/* Terminées : compteurs par année, ville et chargé */}
      {donnees && onglet === 'terminees' && parOnglet.terminees.length > 0 && (
        <div className="mt-5 cs-card p-[18px] space-y-4">
          {([
            ['annee', 'Par année', (o: LigneTableau) => annee(o)],
            ['ville', 'Par ville', (o: LigneTableau) => o.villeNom ?? 'Sans ville'],
            ['charge', 'Par chargé', chargeCompte],
          ] as const).map(([type, titre, cle]) => {
            const comptage = new Map<string, number>()
            filtrerSansCompteur(parOnglet.terminees).forEach((o) => comptage.set(cle(o), (comptage.get(cle(o)) ?? 0) + 1))
            const entrees = [...comptage.entries()].sort((a, b) =>
              type === 'annee' ? b[0].localeCompare(a[0]) : b[1] - a[1] || a[0].localeCompare(b[0], 'fr'))
            return (
              <div key={type}>
                <p className="cs-label mb-2">{titre}</p>
                <div className="flex flex-wrap gap-2">
                  {entrees.map(([valeur, n]) => {
                    const actif = compteur?.type === type && compteur.valeur === valeur
                    return (
                      <Puce key={valeur} actif={actif} onClick={() => setCompteur(actif ? null : { type, valeur })}>
                        {valeur} <Nombre n={n} />
                      </Puce>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <p className="cs-hint">
            L’année est celle de l’acte, sinon de l’offre validée, sinon de la création. Pour une opération reprise de Notion, le chargé compté est le premier nom de « Personne assignées ».
          </p>
        </div>
      )}

      {/* Liste : tableau triable, sur l'onglet affiché */}
      {donnees && liste && visibles.length > 0 && (
        <div className="mt-5">
          <Tableau
            libelle="Opérations"
            memoire={`operations.${onglet}`}
            lignes={visibles}
            cle={(o) => o.id}
            lien={(o) => `/operations/${o.id}`}
            triInitial={onglet === 'en_cours' ? { cle: 'echeance', sens: 'asc' } : { cle: 'cloture', sens: 'desc' }}
            colonnes={colonnesOperations(edition, onglet, chargeCompte)}
            ouvrirAuClic={false}
          />
        </div>
      )}

      {donnees && onglet !== 'en_cours' && !liste && <ListeCartes operations={visibles} comptes={comptes} avecEtape={onglet === 'abandonnees'} />}

      {donnees && operations.length > 0 && parOnglet[onglet].length === 0 && (
        <div className="py-16 text-center">
          <p className="cs-h3">
            {onglet === 'en_cours' ? 'Aucune opération en cours' : onglet === 'terminees' ? 'Aucune opération terminée' : 'Aucune opération abandonnée'}
          </p>
        </div>
      )}

      {donnees && parOnglet[onglet].length > 0 && visiblesEtape.length === 0 && filtresActifs && (
        <div className={`py-16 text-center${gantt ? ' lg:hidden' : ''}`}>
          <p className="cs-h3">Aucune opération ne correspond</p>
          <p className="cs-sub mt-1 mb-4">Changez de filtre, ou effacez-les.</p>
          <button type="button" onClick={effacerFiltres} className="cs-btn">Effacer les filtres</button>
        </div>
      )}

      {operationPanneau && (
        <PanneauOperation key={operationPanneau.id} o={operationPanneau} champ={panneau?.champ ?? null} onFermer={() => setPanneau(null)} />
      )}
      {feuilleEtape && (
        <FeuilleEtape
          ouverte onOuverte={(o) => { if (!o) setFeuilleEtape(null) }}
          operation={feuilleEtape.operation} cibleInitiale={feuilleEtape.cible} onValider={passerEtape}
        />
      )}
      <FeuilleAbandon
        key={feuilleAbandon?.id ?? 'aucune'}
        ouverte={!!feuilleAbandon} onOuverte={(o) => { if (!o) setFeuilleAbandon(null) }}
        onValider={async (motif) => {
          const o = feuilleAbandon
          if (!o) return false
          const ok = await edition.agir(o, () => abandonner(o.id, motif), `Abandonnée · ${o.adresse}`)
          if (ok) setFeuilleAbandon(null)
          return ok
        }}
      />
      <FeuilleFinDossier
        ouverte={!!finDossier} onOuverte={(o) => { if (!o) setFinDossier(null) }} nomClient={finDossier?.nom ?? ''}
        onChoisir={async (statut) => {
          if (!finDossier) return false
          try {
            await modifierClient(finDossier.clientId, { statut })
            setFinDossier(null)
            return true
          } catch (err) {
            setMessage({ texte: messageErreurOperation(err), erreur: true })
            return false
          }
        }}
      />
      {message && <MessageFlottant texte={message.texte} erreur={message.erreur} />}
    </div>
    </ContexteListeOperations.Provider>
  )
}

function ListeCartes({ operations, comptes, avecEtape }: { operations: LigneTableau[]; comptes: Compte[]; avecEtape: boolean }) {
  if (operations.length === 0) return null
  return (
    <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {operations.map((o) => <li key={o.id}><CarteOperation operation={o} comptes={comptes} avecEtape={avecEtape} /></li>)}
    </ul>
  )
}

function Nombre({ n }: { n: number }) {
  return <span className="text-[11px] font-bold tabular-nums opacity-70">{n}</span>
}

function Filtre({ actif, onClick, libelle, nombre }: { actif: boolean; onClick: () => void; libelle: string; nombre?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={`cs-cible inline-flex items-center gap-1.5 rounded-lg px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors ${actif ? '' : 'hover:text-[var(--cs-navy)]'}`}
      style={{ backgroundColor: actif ? 'var(--cs-navy)' : 'transparent', color: actif ? '#fff' : 'var(--cs-mist)' }}
    >
      {libelle}
      {nombre !== undefined && <span className="text-[11px] font-bold opacity-60 tabular-nums">{nombre}</span>}
    </button>
  )
}
