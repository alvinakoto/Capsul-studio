'use client'

import { Suspense, useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CalendarPlusIcon, ChartColumnIcon, ChevronDownIcon, ChevronRightIcon, ClockIcon, PlusIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import VueGantt from '@/components/operations/gantt/VueGantt'
import {
  CarteOperationModifiable, ContexteListeOperations, PanneauOperation, SANS_REFERENT, colonnesOperations, type ListeOperations,
} from '@/components/operations/EditionOperation'
import { COULEURS_ETAPE } from '@/components/operations/PastilleEtape'
import { FeuilleAbandon, FeuilleEtape, FeuilleFinDossier } from '@/components/operations/FeuillesOperation'
import { MessageFlottant } from '@/components/ui/message'
import { Tableau, useEcran, useEcranLarge } from '@/components/ui/tableau'
import { booleen, listeDe, nombrePositif, parmi, texte, useEtatGarde, type Valider } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { Alerte, Puce } from '@/components/clients/champs'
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
  AfficherPlus, ChampRecherche, EnteteListe, Filtre, Nombre, OngletsListe, PuceDepliante, PuceListe, RangeeFiltres, Resultats,
} from '@/components/ui/filtres'
import {
  correspondOperation, datesACompleter, estEnRetard, sectionsUrgence, trierParCloture, trierParUrgence,
} from '@/lib/data/listeOperations'
import { ETAPES, LIBELLES_ETAPE, LIBELLES_ETAPE_COURTS, LIBELLES_NATURE, NATURES_OPERATION, type Etape, type NatureOperation } from '@/lib/data/suivi'

// Écran Opérations (spécification v2, section 9, écran 2), derrière le drapeau
// SUIVI_ACTIF, page d'arrivée de Studio. En cours : colonnes par étape à partir de 1 280 px,
// liste coupée par urgence en dessous. Pas de glisser-déposer :
// l'étape change par sa feuille, sur l'opération. Onglet Terminées : compteurs
// par année, ville et chargé.
// Ce qui presse d'abord (lot 1 de la reprise de l'interface, décembre 2026 ; règles : lib/data/listeOperations.ts) :
// tri par échéance, filtres « En retard » et « Dates à compléter », recherche par adresse, client ou ville. Le nombre
// d'un filtre est celui des opérations qu'il laisserait, les autres filtres gardés. Une recherche qui ne trouve rien
// dans l'onglet ou avec les filtres montre ce qu'elle trouve ailleurs.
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
/** Cartes affichées d'un coup sur les onglets Terminées et Abandonnées. */
const PAGE = 30
const VIDES: Record<Onglet, string> = {
  en_cours: 'Aucune opération en cours', terminees: 'Aucune opération terminée', abandonnees: 'Aucune opération abandonnée',
}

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
  useTitrePage('Opérations')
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
  // Recherche, « En retard » et « Dates à compléter » : le besoin du moment, gardé pour l'onglet du navigateur seulement
  const [recherche, setRecherche] = useEtatGarde('capsul.operations.recherche', '', { portee: 'onglet', valider: texte })
  const [retard, setRetard] = useEtatGarde('capsul.operations.retard', false, { portee: 'onglet', valider: booleen })
  const [dates, setDates] = useEtatGarde('capsul.operations.dates', false, { portee: 'onglet', valider: booleen })
  const [nbAffichees, setNbAffichees] = useEtatGarde('capsul.operations.nombre', PAGE, { portee: 'onglet', valider: nombrePositif })
  // Onglet Terminées : compteurs par année, ville et chargé, repliés par défaut
  const [compteursOuverts, setCompteursOuverts] = useEtatGarde('capsul.pref.operations-compteurs', false, { valider: booleen })
  // Colonnes repliées du tableau (≥ 1 280 px)
  const [repliees, setRepliees] = useEtatGarde<Etape[]>('capsul.colonnes-repliees', AUCUNE_ETAPE, { valider: validerRepliees })
  const basculerColonne = (e: Etape) => setRepliees((r) => (r.includes(e) ? r.filter((x) => x !== e) : [...r, e]))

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
  const [panneau, setPanneau] = useState<string | null>(null)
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
    ouvrirPanneau: (o) => setPanneau(o.id),
    epingler,
  }), [moi, comptes, villes, chargesClients, jinterviens, relire, epingler])
  const operationPanneau = panneau ? operations.find((o) => o.id === panneau) ?? null : null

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

  // Retour depuis une opération, rechargement : même position dans la page
  useDefilementGarde('operations', !!donnees)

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

  const enCours = onglet === 'en_cours'
  const cherche = recherche.trim() !== ''
  const trouve = (o: LigneTableau) => correspondOperation(o, recherche)
  // Chaque filtre, vrai quand il n'est pas posé (ou ne concerne pas l'onglet). Étape : la liste sous 1 280 px seulement
  // (les colonnes sont les étapes), gardée pour y revenir
  const etapeFiltre = enCours && !ecranColonnes ? etape : null
  const filtres = {
    recherche: trouve,
    miennes: (o: LigneTableau) => !miennes || estMienne(o),
    retard: (o: LigneTableau) => !enCours || !retard || estEnRetard(o),
    dates: (o: LigneTableau) => !enCours || !dates || datesACompleter(o).length > 0,
    etape: (o: LigneTableau) => !etapeFiltre || o.etape === etapeFiltre,
    ville: (o: LigneTableau) => !ville || o.villeNom === ville,
    charge: (o: LigneTableau) => !charge || o.chargeId === charge,
    nature: (o: LigneTableau) => !nature || o.nature === nature,
    statut: (o: LigneTableau) => !enCours || !statut || o.statut === statut,
    compteur: (o: LigneTableau) => onglet !== 'terminees' || !compteur || valeurCompteur(compteur.type, o) === compteur.valeur,
  }
  type Cle = keyof typeof filtres
  const passe = (o: LigneTableau, sauf?: Cle) => (Object.keys(filtres) as Cle[]).every((c) => c === sauf || filtres[c](o))
  /** Opérations de l'onglet que ce filtre laisserait, les autres filtres gardés : le nombre affiché à côté de lui. */
  const nombreAvec = (cle: Cle, test: (o: LigneTableau) => boolean) => parOnglet[onglet].filter((o) => passe(o, cle) && test(o)).length

  // Une opération qu'on modifie reste affichée jusqu'à la fermeture de sa fenêtre ou de son panneau
  const retenues = parOnglet[onglet].filter((o) => epingles.has(o.id) || panneau === o.id || passe(o))
  const visibles = enCours ? trierParUrgence(retenues) : trierParCloture(retenues)
  // Opérations retenues par les filtres, passées au Gantt en une chaîne (valeur simple, stable d'un affichage à l'autre)
  const idsVisibles = visibles.map((o) => o.id).join(',')
  const gantt = vue === 'gantt' && enCours && ecranLarge
  // Liste : le tableau, sur les trois onglets (≥ 1 024 px)
  const liste = vue === 'liste' && ecranLarge
  const nbFiltres = [miennes, enCours && retard, enCours && dates, etapeFiltre, ville, charge, nature, enCours && statut, onglet === 'terminees' && compteur]
    .filter(Boolean).length
  // Ce que la recherche trouve au-delà de l'onglet et des filtres : montré tout de suite si rien n'y répond ici
  const ailleurs = cherche && visibles.length === 0
    ? [...trierParUrgence(parOnglet.en_cours.filter(trouve)), ...trierParCloture([...parOnglet.terminees, ...parOnglet.abandonnees].filter(trouve))]
    : []

  const retirerFiltres = () => {
    setMiennes(false); setRetard(false); setDates(false); setVille(''); setCharge(''); setNature(null); setStatut(null); setEtape(null); setCompteur(null)
  }
  const effacerFiltres = () => { setRecherche(''); retirerFiltres() }
  const changerOnglet = (o: Onglet) => { setOnglet(o); setEtape(null); setCompteur(null); setStatut(null); setNbAffichees(PAGE) }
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

  // Vue : ordinateur seulement ; le Gantt, sur l'onglet En cours. Posée au bout des filtres ; entre 1 024 et 1 400 px,
  // à la place de « Nouvelle opération » (le bouton « Nouveau » du menu y suffit), pour garder deux lignes d'en-tête
  const bascule = (
    <div className="hidden lg:flex gap-0.5 p-1 rounded-[11px] bg-white" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Vue">
      <Filtre actif={vue === 'colonnes' || (vue === 'gantt' && !enCours)} onClick={() => changerVue('colonnes')} libelle={enCours ? 'Colonnes' : 'Cartes'} />
      <Filtre actif={vue === 'liste'} onClick={() => changerVue('liste')} libelle="Liste" />
      {enCours && <Filtre actif={vue === 'gantt'} onClick={() => changerVue('gantt')} libelle="Gantt" />}
    </div>
  )

  return (
    <ContexteListeOperations.Provider value={edition}>
    <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-5 md:px-10 lg:px-7 lg:pt-7">
      <EnteteListe
        titre="Opérations"
        onglets={donnees && operations.length > 0 && (
          <OngletsListe
            id="operations-onglet" libelle="Opérations affichées" valeur={onglet} onChange={(v) => changerOnglet(v as Onglet)}
            options={[
              { valeur: 'en_cours', libelle: 'En cours', nombre: parOnglet.en_cours.filter(trouve).length },
              { valeur: 'terminees', libelle: 'Terminées', nombre: parOnglet.terminees.filter(trouve).length },
              { valeur: 'abandonnees', libelle: 'Abandonnées', nombre: parOnglet.abandonnees.filter(trouve).length },
            ]}
          />
        )}
        recherche={donnees && operations.length > 0 && (
          <ChampRecherche
            valeur={recherche} onChange={(v) => { setRecherche(v); setNbAffichees(PAGE) }} placeholder="Adresse, client, ville…"
            libelle="Rechercher une opération par adresse, client ou ville"
          />
        )}
        vue={donnees && operations.length > 0 && <div className="hidden shrink-0 lg:block min-[87.5rem]:hidden">{bascule}</div>}
        action={nouvelle} actionEtroite={false}
      />

      {erreur && <Alerte ton="erreur" className="mt-6">{erreur}</Alerte>}

      {!donnees && !erreur && (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-[110px] rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }} />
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
        <div className="mt-3 space-y-2 lg:mt-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <RangeeFiltres libelle="Filtrer les opérations">
              <Puce actif={miennes} onClick={() => setMiennes(!miennes)}>
                Mes opérations <Nombre n={nombreAvec('miennes', estMienne)} />
              </Puce>
              {enCours && (
                <>
                  <Puce actif={retard} alerte={nombreAvec('retard', (o) => estEnRetard(o)) > 0} onClick={() => setRetard(!retard)}>
                    <ClockIcon size={14} strokeWidth={2.2} aria-hidden="true" />
                    En retard <Nombre n={nombreAvec('retard', (o) => estEnRetard(o))} />
                  </Puce>
                  <Puce actif={dates} onClick={() => setDates(!dates)}>
                    <CalendarPlusIcon size={14} strokeWidth={2.1} aria-hidden="true" />
                    Dates à compléter <Nombre n={nombreAvec('dates', (o) => datesACompleter(o).length > 0)} />
                  </Puce>
                  {!ecranColonnes && (
                    <PuceListe
                      id="filtre-etape" nom="Étape" toutes="Toutes les étapes" valeur={etape ?? ''} onChange={(v) => setEtape(validerEtape(v) ?? null)}
                      options={ETAPES_EN_COURS.map((e) => ({ valeur: e, libelle: LIBELLES_ETAPE[e], nombre: nombreAvec('etape', (o) => o.etape === e) }))}
                    />
                  )}
                </>
              )}
              <PuceListe
                id="filtre-ville" nom="Ville" toutes="Toutes les villes" valeur={ville} onChange={setVille}
                options={villesPresentes.map((v) => ({ valeur: v, libelle: v, nombre: nombreAvec('ville', (o) => o.villeNom === v) }))}
              />
              <PuceListe
                id="filtre-charge" nom="Référent" toutes="Tous les référents" valeur={charge} onChange={setCharge}
                options={referents.map((c) => ({ valeur: c.id, libelle: `${c.nom}${c.id === moi?.id ? ' (vous)' : ''}`, nombre: nombreAvec('charge', (o) => o.chargeId === c.id) }))}
              />
              <PuceListe
                id="filtre-nature" nom="Nature" toutes="Toutes les natures" valeur={nature ?? ''} onChange={(v) => setNature(validerNature(v) ?? null)}
                options={NATURES_OPERATION.map((n) => ({ valeur: n, libelle: LIBELLES_NATURE[n], nombre: nombreAvec('nature', (o) => o.nature === n) }))}
              />
              {onglet === 'terminees' && parOnglet.terminees.length > 0 && (
                <PuceDepliante
                  libelle="Compteurs" icone={<ChartColumnIcon size={14} strokeWidth={2.1} aria-hidden="true" />} nombre={compteur ? 1 : 0}
                  ouvert={compteursOuverts} onClick={() => setCompteursOuverts(!compteursOuverts)} bloc="operations-compteurs"
                />
              )}
              {enCours && (
                <PuceListe
                  id="filtre-statut" nom="Statut" toutes="Actives et standby" valeur={statut ?? ''} onChange={(v) => setStatut(validerStatut(v) ?? null)}
                  options={[
                    { valeur: 'en_cours', libelle: 'Actives', nombre: nombreAvec('statut', (o) => o.statut === 'en_cours') },
                    { valeur: 'standby', libelle: 'Standby', nombre: nombreAvec('statut', (o) => o.statut === 'standby') },
                  ]}
                />
              )}
            </RangeeFiltres>
            <div className="ml-auto hidden min-[87.5rem]:block">{bascule}</div>
          </div>

          {(cherche || nbFiltres > 0) && (
            <Resultats
              n={visibles.length}
              horsFiltres={cherche && nbFiltres > 0 ? parOnglet[onglet].filter(trouve).length - parOnglet[onglet].filter((o) => passe(o)).length : 0}
              onToutVoir={retirerFiltres} onEffacer={effacerFiltres}
            />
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
              navigateur) : le tableau défile à l'horizontale quand l'écran est juste. `relative` : sans lui, les
              textes réservés aux lecteurs d'écran (position absolue) élargissent toute la page */}
          <div className="relative mt-4 hidden xl:block overflow-x-auto pb-2">
          <div className="flex gap-1.5 items-start min-[87.5rem]:gap-2">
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
                      <Nombre n={colonne.length} />
                      <span className="text-[13px] font-bold whitespace-nowrap [writing-mode:vertical-rl] rotate-180">{LIBELLES_ETAPE[e]}</span>
                    </button>
                  </section>
                )
              }
              return (
                <section key={e} aria-labelledby={`colonne-${e}`} className="flex-1 min-w-[156px] rounded-[14px] p-1.5" style={{ backgroundColor: 'var(--cs-stone)' }}>
                  <h2 id={`colonne-${e}`} className="text-[13px] font-bold" style={{ color: 'var(--cs-navy)' }}>
                    <button
                      type="button"
                      onClick={() => basculerColonne(e)}
                      aria-expanded={true}
                      title={`Replier ${LIBELLES_ETAPE[e]}`}
                      className="w-full flex items-center gap-2 px-1.5 pt-1 pb-2 rounded-lg text-left group"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: COULEURS_ETAPE[e].vive }} aria-hidden="true" />
                      <span className="flex-1">{LIBELLES_ETAPE_COURTS[e]}</span>
                      <Nombre n={colonne.length} />
                      <ChevronDownIcon size={14} strokeWidth={2.2} aria-hidden="true" className="-ml-1 opacity-40 group-hover:opacity-100" />
                    </button>
                  </h2>
                  {colonne.length === 0 ? (
                    <p className="cs-hint px-1.5 pb-2">Aucune opération</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {colonne.map((o) => <li key={o.id}><CarteOperationModifiable o={o} avecEtape={false} avecClient compacte /></li>)}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
          </div>

          {/* Liste coupée par urgence (< 1 280 px) */}
          <div className="xl:hidden">
            {sectionsUrgence(visibles).map((sec) => (
              <section key={sec.cle} aria-labelledby={`section-${sec.cle}`} className="mt-4">
                <h2 id={`section-${sec.cle}`} className="mb-2 flex items-center gap-1.5 text-[14px] font-bold" style={{ color: sec.cle === 'retard' ? 'var(--cs-neg)' : 'var(--cs-navy)' }}>
                  {sec.titre} <Nombre n={sec.lignes.length} />
                </h2>
                <GrilleCartes operations={sec.lignes} avecEtape />
              </section>
            ))}
          </div>
        </div>
      )}

      {/* Terminées : compteurs par année, ville et chargé, ouverts à la demande */}
      {donnees && onglet === 'terminees' && compteursOuverts && parOnglet.terminees.length > 0 && (
        <div id="operations-compteurs" className="mt-3 cs-card p-[18px] space-y-4">
          {([
            ['annee', 'Par année', (o: LigneTableau) => annee(o)],
            ['ville', 'Par ville', (o: LigneTableau) => o.villeNom ?? 'Sans ville'],
            ['charge', 'Par chargé', chargeCompte],
          ] as const).map(([type, titre, cle]) => {
            const comptage = new Map<string, number>()
            parOnglet.terminees.filter((o) => passe(o, 'compteur')).forEach((o) => comptage.set(cle(o), (comptage.get(cle(o)) ?? 0) + 1))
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

      {donnees && !enCours && !liste && visibles.length > 0 && (
        <div className="mt-4">
          <GrilleCartes operations={visibles.slice(0, nbAffichees)} avecEtape={onglet === 'abandonnees'} titre="h2" />
          <AfficherPlus restant={visibles.length - nbAffichees} pas={PAGE} onPlus={() => setNbAffichees((n) => n + PAGE)} />
        </div>
      )}

      {donnees && operations.length > 0 && visibles.length === 0 && (
        ailleurs.length > 0 ? (
          <section className="mt-6" aria-labelledby="titre-ailleurs">
            <h2 id="titre-ailleurs" className="mb-2 text-[14px] font-bold" style={{ color: 'var(--cs-navy)' }}>
              Rien ici, mais {ailleurs.length === 1 ? 'une opération correspond' : `${ailleurs.length} opérations correspondent`} dans tout Studio
            </h2>
            <GrilleCartes operations={ailleurs.slice(0, PAGE)} avecEtape />
          </section>
        ) : (
          <div className="py-16 text-center">
            <p className="cs-h3">{parOnglet[onglet].length === 0 ? VIDES[onglet] : 'Aucune opération ne correspond'}</p>
            {parOnglet[onglet].length > 0 && (
              <>
                <p className="cs-sub mt-1 mb-4">{cherche ? 'Essayez une autre adresse, un nom de client ou une ville.' : 'Changez de filtre, ou effacez-les.'}</p>
                <button type="button" onClick={effacerFiltres} className="cs-btn">Effacer les filtres</button>
              </>
            )}
          </div>
        )
      )}

      {operationPanneau && (
        <PanneauOperation key={operationPanneau.id} o={operationPanneau} onFermer={() => setPanneau(null)} />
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

function GrilleCartes({ operations, avecEtape, titre }: { operations: LigneTableau[]; avecEtape: boolean; titre?: 'h2' | 'h3' }) {
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
      {operations.map((o) => <li key={o.id}><CarteOperationModifiable o={o} avecEtape={avecEtape} avecClient titre={titre} /></li>)}
    </ul>
  )
}
