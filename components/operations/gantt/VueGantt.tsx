'use client'

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { Alerte } from '@/components/clients/champs'
import type { Compte } from '@/lib/supabase/charge'
import {
  changerEtape, chargerOperation, clientsOuJInterviens, initiales, listerOperationsGantt, messageErreurOperation, modificationsDesOperations, modifierOperation,
  peutModifierOperation, type LigneGantt as Ligne,
} from '@/lib/supabase/operations'
import { LIBELLES_ETAPE, rangEtape, type Etape } from '@/lib/data/suivi'
import type { ColonnesOperation } from '@/lib/supabase/operations'
import { aujourdhuiParis } from '@/lib/utils/dates'
import {
  CHAINE, ECHELLES, LIBELLES_ECHELLE, LIBELLES_PRISE, NIVEAUX, SEUIL_CHARGE_REFERENT, bornes, charge, decaler, ecart, etendue, fenetre,
  jalonsParPeriode, jourCourt, jourDe, jourLong, jourSemaine, niveauxPour, prochaineDate, referencesInitiales, unites, valeurDe,
  type CleGantt, type Decalage, type Echelle, type Jour, type OperationGantt, type Prise, type Reference,
} from '@/lib/data/gantt'
import { LigneGantt, operationGantt } from './LigneGantt'
import { FeuilleEtape, FeuilleFinDossier } from '@/components/operations/FeuillesOperation'
import { MessageFlottant } from '@/components/ui/message'
import { modifierClient } from '@/lib/supabase/clients'
import PanneauGantt from './PanneauGantt'
import { useEtatGarde, type Valider } from '@/lib/hooks/etatGarde'

// Vue Gantt des opérations en cours (docs/v2/vue-gantt/README.md), sur
// ordinateur seulement (la page ne la propose qu'à partir de 1 024 px).
// Règles : lib/data/gantt.ts. Les gestionnaires sont délégués au conteneur,
// qui lit les attributs data-* posés par LigneGantt ; les écouteurs du
// glisser passent par useEffectEvent (aucune ref lue à l'affichage).
// Un geste = une écriture (modifierOperation) : le trigger écrit une seule
// ligne « informations modifiées » dans le fil.

type Groupe = 'referent' | 'ville' | 'client' | 'etape' | 'aucun'
const GROUPES: [Groupe, string][] = [['referent', 'Référent'], ['ville', 'Ville'], ['client', 'Client'], ['etape', 'Étape'], ['aucun', 'Aucun']]
interface Reglages { groupe: Groupe; echelle: Echelle | 'ajuste'; compact: boolean; reference: boolean }
const REGLAGES_DEFAUT: Reglages = { groupe: 'referent', echelle: 'semaines', compact: false, reference: false }
const CLE_STOCKAGE = 'capsul.gantt'
const GAUCHE = 300
/** Aujourd'hui (ou la date gardée en changeant d'échelle) à 22 % de la largeur visible. */
const PART = 0.22
const AUCUNE: Ligne[] = []

// Réglages, groupes repliés et période choisie gardés (lib/hooks/etatGarde.ts) : réglages et groupes sur
// l'appareil, période pour l'onglet. « Tout voir » est recalculé à l'ouverture (largeur et opérations du jour).
const validerReglages: Valider<Reglages> = (v) => {
  const r = (v && typeof v === 'object' ? v : {}) as Partial<Reglages>
  return {
    groupe: GROUPES.some(([g]) => g === r.groupe) ? r.groupe! : REGLAGES_DEFAUT.groupe,
    echelle: r.echelle === 'ajuste' || ECHELLES.includes(r.echelle as Echelle) ? r.echelle! : REGLAGES_DEFAUT.echelle,
    compact: r.compact === true,
    reference: r.reference === true,
  }
}
type GroupesReplies = Partial<Record<Groupe, string[]>>
const AUCUN_GROUPE_REPLIE: GroupesReplies = {}
const validerGroupesReplies: Valider<GroupesReplies> = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const r: GroupesReplies = {}
  for (const [g] of GROUPES) {
    const l = (v as Record<string, unknown>)[g]
    if (Array.isArray(l)) r[g] = l.filter((x): x is string => typeof x === 'string')
  }
  return r
}
type Periode = { debut: Jour; fin: Jour }
const validerPeriode: Valider<Periode> = (v) => {
  const p = v as Partial<Periode> | null
  return p && Number.isFinite(p.debut) && Number.isFinite(p.fin) ? { debut: p.debut!, fin: p.fin! } : undefined
}

const comparer = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1)

/** File des écritures, par opération : deux gestes rapprochés arrivent en base dans l'ordre. */
const filesEcriture = new Map<string, Promise<unknown>>()

interface Donnees { lignes: Ligne[]; jinterviens: Set<string>; references: Map<string, Reference> }
/** Aperçu en cours : glisser (souris), flèches (clavier, delta = écart appliqué), ou limite de prêt saisie dans le panneau. */
interface Brouillon { id: string; prise: Prise; decalage: Decalage; source: 'souris' | 'clavier' | 'panneau'; delta: number; fantome: [Jour, Jour] }
interface Glisse { id: string; prise: Prise; x0: number; bouge: boolean }
type Valeurs = Partial<Record<CleGantt, string | null>>
interface Bulle { x: number; y: number; texte: string }

/** Position de départ, en pointillé pendant un glisser. */
function fantomeDe(o: OperationGantt, prise: Prise, aujourdhui: Jour): [Jour, Jour] {
  if (prise === 'chantier') {
    const b = bornes(o, aujourdhui)
    return [b.debutTravaux?.jour ?? aujourdhui, b.finTravaux?.jour ?? aujourdhui]
  }
  const v = valeurDe(o, prise, aujourdhui) ?? aujourdhui
  return [v, v]
}

function texteGlisser(o: OperationGantt, prise: Prise, d: Decalage, aujourdhui: Jour, clavier: boolean): string {
  const cle: CleGantt = prise === 'chantier' ? 'date_debut_travaux' : prise
  const avant = valeurDe(o, cle, aujourdhui), apres = valeurDe({ ...o, dates: d.dates }, cle, aujourdhui)
  const lignes = [LIBELLES_PRISE[prise]]
  if (avant !== null && apres !== null) lignes.push(`${jourLong(avant)} → ${jourLong(apres)} (${ecart(apres - avant)})`)
  if (d.suivantes.length) lignes.push(`Décale aussi : ${d.suivantes.map((c) => LIBELLES_PRISE[c].toLowerCase()).join(', ')}`)
  lignes.push(clavier ? 'Entrée : valider · Échap : annuler' : prise === 'date_limite_pret' ? 'Échap : annuler' : 'Alt : ne déplacer que cette date · Échap : annuler')
  return lignes.join('\n')
}

function texteDecalage(l: Ligne, prise: Prise, d: Decalage): string {
  const cle: CleGantt = prise === 'chantier' ? 'date_debut_travaux' : prise
  const nouvelle = d.dates[cle] ? jourCourt(jourDe(d.dates[cle] as string)) : ''
  const n = d.suivantes.length
  const suite = n ? `, ${n} date${n > 1 ? 's' : ''} suivante${n > 1 ? 's' : ''} décalée${n > 1 ? 's' : ''}` : ''
  return `${LIBELLES_PRISE[prise]} : ${nouvelle} (${ecart(d.ecart)})${suite} · ${l.operation.adresse}`
}

export default function VueGantt({ idsVisibles, comptes, moi }: {
  /** Identifiants des opérations retenues par les filtres de la page, séparés par des virgules. */
  idsVisibles: string
  comptes: Compte[]
  moi: Compte | null
}) {
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [aujourdhui, setAujourdhui] = useState(() => jourDe(aujourdhuiParis()))
  const [reglages, setReglages] = useEtatGarde<Reglages>(CLE_STOCKAGE, REGLAGES_DEFAUT, { valider: validerReglages })
  const [ppjAjuste, setPpjAjuste] = useState(4)
  const [largeurVisible, setLargeurVisible] = useState(0)
  // Groupes repliés, par façon de regrouper (replier un référent ne replie rien quand on regroupe par ville)
  const [groupesReplies, setGroupesReplies] = useEtatGarde<GroupesReplies>('capsul.pref.gantt-groupes-replies', AUCUN_GROUPE_REPLIE, { valider: validerGroupesReplies })
  const fermes = useMemo(() => new Set(groupesReplies[reglages.groupe] ?? []), [groupesReplies, reglages.groupe])
  const [selection, setSelection] = useState<string | null>(null)
  const [periode, setPeriode] = useEtatGarde<Periode | null>('capsul.gantt.periode', null, { portee: 'onglet', valider: validerPeriode })
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null)
  const [glisse, setGlisse] = useState<Glisse | null>(null)
  const [confirmation, setConfirmation] = useState<{ ligne: Ligne; prise: Prise; decalage: Decalage; origine: 'gantt' | 'panneau' } | null>(null)
  // Incrémenté quand une saisie du panneau est refusée ou annulée : ses champs reprennent la date enregistrée
  const [remise, setRemise] = useState(0)
  // Feuille de changement d'étape ouverte depuis le panneau, puis question de fin du dernier dossier du client
  const [feuilleEtape, setFeuilleEtape] = useState(false)
  const [finDossier, setFinDossier] = useState<{ clientId: string; nom: string } | null>(null)
  const [message, setMessage] = useState<{ texte: string; annulable: boolean; erreur?: boolean } | null>(null)
  const [pile, setPile] = useState<{ id: string; avant: Valeurs }[]>([])
  const [annonce, setAnnonce] = useState('')
  const [bulle, setBulle] = useState<Bulle | null>(null)
  // Défilement demandé par un bouton (« Aujourd'hui », « Tout voir ») : appliqué par un effet
  const [defilement, setDefilement] = useState<{ jour: Jour; part: number; lisse: boolean; n: number } | null>(null)
  // Le conteneur, par une ref de rappel : il est recréé quand la liste filtrée redevient non vide. L'état `noeud`
  // relance les effets ; la ref sert à le modifier (défilement, hauteur).
  const conteneur = useRef<HTMLDivElement | null>(null)
  const [noeud, setNoeud] = useState<HTMLDivElement | null>(null)
  const brancher = useCallback((el: HTMLDivElement | null) => { conteneur.current = el; setNoeud(el) }, [])
  // Jour au repère de 22 %, tenu à jour au défilement : gardé quand l'échelle change
  const jourRepere = useRef<Jour | null>(null)
  const placePour = useRef<HTMLDivElement | null>(null)

  // ─── Données ──────────────────────────────────────────────────────────────
  const moiId = moi?.id ?? null
  useEffect(() => {
    let annule = false
    Promise.all([listerOperationsGantt(), moiId ? clientsOuJInterviens(moiId) : Promise.resolve(new Set<string>())])
      .then(async ([lignes, jinterviens]) => {
        const modifications = await modificationsDesOperations(lignes.map((l) => l.operation.id))
        if (!annule) setDonnees({ lignes, jinterviens, references: referencesInitiales(modifications) })
      })
      .catch((err) => {
        console.error('Chargement du Gantt échoué :', err)
        if (!annule) setErreur('Impossible de charger le Gantt. Vérifiez la connexion, puis rechargez la page.')
      })
    return () => { annule = true }
  }, [moiId])

  // Un onglet resté ouvert la nuit passe au jour suivant
  useEffect(() => {
    const minuterie = setInterval(() => { const j = jourDe(aujourdhuiParis()); setAujourdhui((a) => (a === j ? a : j)) }, 60_000)
    return () => clearInterval(minuterie)
  }, [])

  const lignes = donnees?.lignes ?? AUCUNE
  const retenues = useMemo(() => new Set(idsVisibles ? idsVisibles.split(',') : []), [idsVisibles])
  const visibles = useMemo(() => lignes.filter((l) => retenues.has(l.operation.id)), [lignes, retenues])
  const fen = useMemo(() => fenetre(lignes.map((l) => etendue(operationGantt(l), aujourdhui)), aujourdhui), [lignes, aujourdhui])
  const ppj = reglages.echelle === 'ajuste' ? ppjAjuste : NIVEAUX[reglages.echelle].pixelsParJour
  const niveaux = reglages.echelle === 'ajuste' ? niveauxPour(ppj) : NIVEAUX[reglages.echelle]
  const largeur = Math.round((fen.fin - fen.debut) * ppj)
  const basses = useMemo(() => unites(niveaux.bas, fen.debut, fen.fin, ppj), [niveaux.bas, fen, ppj])
  const hautes = useMemo(() => unites(niveaux.haut, fen.debut, fen.fin, ppj), [niveaux.haut, fen, ppj])
  const X = (j: Jour) => (j - fen.debut) * ppj + ppj / 2

  const nomCompte = useCallback((id: string | null) => (id ? comptes.find((c) => c.id === id)?.nom ?? null : null), [comptes])
  // Référents en objets stables (la ligne est mémoïsée) : par compte, et par nom repris de Notion
  const referents = useMemo(() => new Map(comptes.map((c) => [c.id, { nom: c.nom, initiales: initiales(c.nom) }])), [comptes])
  const historiques = useMemo(() => {
    const noms = new Set(lignes.map((l) => l.operation.chargeHistorique).filter((n): n is string => !!n))
    return new Map([...noms].map((n) => [n, { nom: n, initiales: initiales(n) }]))
  }, [lignes])
  const referentDe = useCallback((l: Ligne) =>
    (l.operation.chargeId ? referents.get(l.operation.chargeId) : undefined)
      ?? (l.operation.chargeHistorique ? historiques.get(l.operation.chargeHistorique) : undefined) ?? null, [referents, historiques])
  const peutModifier = useCallback(
    (l: Ligne) => peutModifierOperation(l.clientChargeId, moi, comptes, !!donnees?.jinterviens.has(l.operation.clientId)),
    [moi, comptes, donnees],
  )

  const groupes = useMemo(() => {
    const cle = (l: Ligne): [string, string] => {
      switch (reglages.groupe) {
        case 'referent': return [l.operation.chargeId ?? '-', nomCompte(l.operation.chargeId) ?? 'Sans référent']
        case 'ville': return [l.villeNom ?? '-', l.villeNom ?? 'Sans ville']
        case 'client': return [l.operation.clientId, l.clientNom || 'Client']
        case 'etape': return [l.operation.etape, LIBELLES_ETAPE[l.operation.etape]]
        case 'aucun': return ['', '']
      }
    }
    const m = new Map<string, { cle: string; libelle: string; lignes: Ligne[] }>()
    for (const l of visibles) {
      const [k, libelle] = cle(l)
      if (!m.has(k)) m.set(k, { cle: k, libelle, lignes: [] })
      m.get(k)!.lignes.push(l)
    }
    const liste = [...m.values()]
    for (const g of liste) {
      g.lignes.sort((a, b) => comparer(prochaineDate(operationGantt(a), aujourdhui), prochaineDate(operationGantt(b), aujourdhui))
        || a.operation.adresse.localeCompare(b.operation.adresse, 'fr'))
    }
    liste.sort(reglages.groupe === 'etape'
      ? (a, b) => rangEtape(a.cle as Etape) - rangEtape(b.cle as Etape)
      : (a, b) => a.libelle.localeCompare(b.libelle, 'fr', { sensitivity: 'base' }))
    return liste
  }, [visibles, reglages.groupe, nomCompte, aujourdhui])

  const charges = useMemo(
    () => new Map(groupes.map((g) => [g.cle, charge(g.lignes.map((l) => operationGantt(l)), basses, aujourdhui)])),
    [groupes, basses, aujourdhui],
  )
  const pied = useMemo(() => jalonsParPeriode(visibles.map((l) => operationGantt(l)), basses, aujourdhui), [visibles, basses, aujourdhui])
  const etendues = useMemo(() => new Map(visibles.map((l) => [l.operation.id, etendue(operationGantt(l), aujourdhui)])), [visibles, aujourdhui])
  const ligneSelectionnee = selection ? lignes.find((l) => l.operation.id === selection) ?? null : null

  // ─── Taille, défilement, zoom ─────────────────────────────────────────────
  useEffect(() => {
    const el = conteneur.current
    if (!el) return
    const haut = el.getBoundingClientRect().top + window.scrollY
    const ajuster = () => {
      el.style.height = `${Math.max(420, Math.min(980, window.innerHeight - haut - 24))}px`
      setLargeurVisible(el.clientWidth)
    }
    const observateur = new ResizeObserver(ajuster)
    observateur.observe(el)
    window.addEventListener('resize', ajuster)
    return () => { observateur.disconnect(); window.removeEventListener('resize', ajuster) }
  }, [noeud])

  // Première ouverture (et conteneur recréé) : aujourd'hui au repère
  useEffect(() => {
    const el = conteneur.current
    if (!el || !donnees || placePour.current === el) return
    placePour.current = el
    el.scrollLeft = Math.max(0, (aujourdhui - fen.debut) * ppj - (el.clientWidth - GAUCHE) * PART)
  }, [noeud, donnees, aujourdhui, fen.debut, ppj])

  // Changement d'échelle : le jour au repère reste en place
  useLayoutEffect(() => {
    const el = conteneur.current
    const jour = jourRepere.current
    if (!el || jour === null) return
    el.scrollLeft = Math.max(0, (jour - fen.debut) * ppj - (el.clientWidth - GAUCHE) * PART)
  }, [noeud, ppj, fen.debut])

  const surDefilement = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    jourRepere.current = fen.debut + (el.scrollLeft + (el.clientWidth - GAUCHE) * PART) / ppj
    if (bulle && !glisse && brouillon?.source !== 'clavier') setBulle(null)
  }

  const changerEchelle = (echelle: Echelle) => setReglages((r) => ({ ...r, echelle }))
  const toutVoir = () => {
    if (visibles.length === 0 || largeurVisible === 0) return
    let a = Infinity, b = -Infinity
    for (const [x, y] of etendues.values()) { a = Math.min(a, x); b = Math.max(b, y) }
    setPpjAjuste(Math.max(0.6, (largeurVisible - GAUCHE - 30) / (b - a + 10)))
    setReglages((r) => ({ ...r, echelle: 'ajuste' }))
    setDefilement((d) => ({ jour: a - 5, part: 0, lisse: false, n: (d?.n ?? 0) + 1 }))
  }
  const allerAujourdhui = () => setDefilement((d) => ({ jour: aujourdhui, part: PART, lisse: true, n: (d?.n ?? 0) + 1 }))
  // « Tout voir » gardé : recalculé une fois à l'ouverture, quand la largeur et les opérations sont connues
  const ajusteAOuverture = useRef(false)
  const ajusterAOuverture = useEffectEvent(() => toutVoir())
  useEffect(() => {
    if (ajusteAOuverture.current || reglages.echelle !== 'ajuste' || !donnees || largeurVisible === 0 || visibles.length === 0) return
    ajusteAOuverture.current = true
    ajusterAOuverture()
  }, [reglages.echelle, donnees, largeurVisible, visibles.length])
  // Appliqué une fois par demande : un changement d'échelle ensuite garde le jour au repère, sans y revenir
  const defiler = useEffectEvent((d: { jour: Jour; part: number; lisse: boolean }) => {
    const el = conteneur.current
    if (!el) return
    el.scrollTo({ left: Math.max(0, (d.jour - fen.debut) * ppj - (el.clientWidth - GAUCHE) * d.part), behavior: d.lisse ? 'smooth' : 'auto' })
  })
  useEffect(() => { if (defilement) defiler(defilement) }, [defilement])

  const surMolette = useEffectEvent((e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    const ordre: Echelle[] = ['trimestres', 'mois', 'semaines', 'jours']
    const i = ordre.indexOf(reglages.echelle === 'ajuste' ? 'mois' : reglages.echelle)
    const j = Math.min(3, Math.max(0, i + (e.deltaY < 0 ? 1 : -1)))
    if (ordre[j] !== reglages.echelle) changerEchelle(ordre[j])
  })
  useEffect(() => {
    const el = conteneur.current
    if (!el) return
    const ecouteur = (e: WheelEvent) => surMolette(e)
    el.addEventListener('wheel', ecouteur, { passive: false })
    return () => el.removeEventListener('wheel', ecouteur)
  }, [noeud])

  // ─── Ouvrir et fermer le panneau ──────────────────────────────────────────
  const ouvrir = (id: string) => { setSelection(id); setBulle(null) }
  const fermer = () => {
    const id = selection
    setSelection(null)
    // Le clavier revient à la ligne sans rien faire défiler : le Gantt reste où on l'a laissé
    if (id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-ouvrir="${id}"]`)?.focus({ preventScroll: true }))
  }
  /** Après la confirmation de la limite de prêt : le focus revient d'où elle est partie. */
  const rendreFocusPret = (id: string, origine: 'gantt' | 'panneau') => requestAnimationFrame(() => {
    const cible = origine === 'panneau'
      ? document.getElementById('gantt-date_limite_pret')
      : document.querySelector<HTMLElement>(`[data-op="${id}"][data-prise="date_limite_pret"]`)
    cible?.focus({ preventScroll: true })
  })

  // ─── Écritures, annulation ────────────────────────────────────────────────
  const appliquer = (id: string, valeurs: Valeurs) => setDonnees((d) => d && ({
    ...d,
    lignes: d.lignes.map((l) => (l.operation.id === id ? { ...l, operation: { ...l.operation, dates: { ...l.operation.dates, ...valeurs } } } : l)),
  }))

  /** Échec d'une écriture : seules les dates encore telles qu'on les a écrites reprennent leur valeur d'avant. */
  const revenir = (id: string, valeurs: Valeurs, avant: Valeurs) => setDonnees((d) => d && ({
    ...d,
    lignes: d.lignes.map((l) => {
      if (l.operation.id !== id) return l
      const retour = Object.fromEntries((Object.keys(avant) as CleGantt[]).filter((c) => (l.operation.dates[c] ?? null) === (valeurs[c] ?? null)).map((c) => [c, avant[c] ?? null]))
      return { ...l, operation: { ...l.operation, dates: { ...l.operation.dates, ...retour } } }
    }),
  }))

  const enregistrer = (id: string, valeurs: Valeurs, avant: Valeurs, texte: string, annulation: boolean) => {
    appliquer(id, valeurs)
    // L'annulation est possible dès le dépôt (Ctrl+Z juste après) ; retirée si l'écriture échoue
    const entree = { id, avant }
    if (!annulation) {
      setPile((p) => [...p.slice(-19), entree])
      // Première modification d'une date : sa référence est la valeur d'avant (le fil l'aura désormais)
      setDonnees((d) => {
        if (!d) return d
        const ref: Reference = { ...(d.references.get(id) ?? {}) }
        for (const c of CHAINE) if (c in valeurs && !ref[c]) { const v = avant[c] ?? valeurs[c]; if (v) ref[c] = v }
        return { ...d, references: new Map(d.references).set(id, ref) }
      })
    }
    const ecriture = (filesEcriture.get(id) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => modifierOperation(id, valeurs))
      .then(
        () => { setMessage({ texte, annulable: !annulation }); setAnnonce(texte) },
        (err) => {
          revenir(id, valeurs, avant)
          if (!annulation) setPile((p) => p.filter((x) => x !== entree))
          setRemise((n) => n + 1)
          const t = messageErreurOperation(err)
          setMessage({ texte: t, annulable: false, erreur: true })
          setAnnonce(t)
        },
      )
    filesEcriture.set(id, ecriture)
  }

  const valider = (l: Ligne, prise: Prise, d: Decalage) => {
    setBrouillon(null)
    setConfirmation(null)
    const cles = Object.keys(d.changements) as CleGantt[]
    if (cles.length === 0) return
    const avant = Object.fromEntries(cles.map((c) => [c, l.operation.dates[c] ?? null])) as Valeurs
    void enregistrer(l.operation.id, d.changements, avant, texteDecalage(l, prise, d), false)
  }

  /** La limite d'obtention du prêt est une date du compromis : seule modification qui demande une confirmation. */
  const proposer = (l: Ligne, prise: Prise, d: Decalage, origine: 'gantt' | 'panneau' = 'gantt') => {
    if (Object.keys(d.changements).length === 0) { setBrouillon(null); setRemise((n) => n + 1); return }
    if (prise === 'date_limite_pret') setConfirmation({ ligne: l, prise, decalage: d, origine })
    else valider(l, prise, d)
  }

  const annulerDernier = () => {
    const derniere = pile[pile.length - 1]
    if (!derniere) return
    setPile((p) => p.slice(0, -1))
    const l = lignes.find((x) => x.operation.id === derniere.id)
    if (!l) return
    const actuelles = Object.fromEntries(Object.keys(derniere.avant).map((c) => [c, l.operation.dates[c as CleGantt] ?? null])) as Valeurs
    void enregistrer(derniere.id, derniere.avant, actuelles, `Modification annulée · ${l.operation.adresse}`, true)
  }

  useEffect(() => {
    if (!message) return
    const minuterie = setTimeout(() => setMessage(null), message.erreur ? 9000 : 6000)
    return () => clearTimeout(minuterie)
  }, [message])

  const surToucheGlobale = useEffectEvent((e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).matches('input, textarea, select')) {
      e.preventDefault()
      annulerDernier()
    }
  })
  useEffect(() => {
    const ecouteur = (e: KeyboardEvent) => surToucheGlobale(e)
    document.addEventListener('keydown', ecouteur)
    return () => document.removeEventListener('keydown', ecouteur)
  }, [])

  // ─── Glisser ──────────────────────────────────────────────────────────────
  const decalageSouris = (g: Glisse, clientX: number, seule: boolean) => {
    const l = lignes.find((x) => x.operation.id === g.id)
    if (!l) return null
    const o = operationGantt(l)
    return { l, o, d: decaler(o, g.prise, Math.round((clientX - g.x0) / ppj), aujourdhui, seule) }
  }
  const surMouvement = useEffectEvent((e: PointerEvent) => {
    if (!glisse) return
    if (!glisse.bouge && Math.abs(e.clientX - glisse.x0) < 5) return
    const r = decalageSouris(glisse, e.clientX, e.altKey)
    if (!r) return
    if (!glisse.bouge) setGlisse({ ...glisse, bouge: true })
    setBrouillon({ id: glisse.id, prise: glisse.prise, decalage: r.d, source: 'souris', delta: 0, fantome: fantomeDe(r.o, glisse.prise, aujourdhui) })
    setBulle({ x: e.clientX, y: e.clientY, texte: texteGlisser(r.o, glisse.prise, r.d, aujourdhui, false) })
  })
  const surRelachement = useEffectEvent((e: PointerEvent) => {
    const g = glisse
    if (!g) return
    setGlisse(null)
    setBulle(null)
    if (!g.bouge) { setBrouillon(null); ouvrir(g.id); return }
    const r = decalageSouris(g, e.clientX, e.altKey)
    if (r) proposer(r.l, g.prise, r.d)
    else setBrouillon(null)
  })
  const surEchapGlisser = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    setGlisse(null)
    setBrouillon(null)
    setBulle(null)
    setAnnonce('Déplacement annulé')
  })
  const enGlisse = glisse !== null
  useEffect(() => {
    if (!enGlisse) return
    const bouger = (e: PointerEvent) => surMouvement(e)
    const lacher = (e: PointerEvent) => surRelachement(e)
    const touche = (e: KeyboardEvent) => surEchapGlisser(e)
    document.addEventListener('pointermove', bouger)
    document.addEventListener('pointerup', lacher)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('pointermove', bouger)
      document.removeEventListener('pointerup', lacher)
      document.removeEventListener('keydown', touche)
    }
  }, [enGlisse])

  // ─── Panneau ──────────────────────────────────────────────────────────────
  // Échap ferme le panneau, où que soit le focus (le panneau est hors du conteneur du Gantt)
  const surEchapPanneau = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || confirmation || glisse || brouillon || feuilleEtape || finDossier) return
    fermer()
  })
  const panneauOuvert = selection !== null
  useEffect(() => {
    if (!panneauOuvert) return
    const ecouteur = (e: KeyboardEvent) => surEchapPanneau(e)
    document.addEventListener('keydown', ecouteur)
    return () => document.removeEventListener('keydown', ecouteur)
  }, [panneauOuvert])

  const changerDepuisPanneau = (cle: CleGantt, iso: string) => {
    if (!ligneSelectionnee) return
    const o = operationGantt(ligneSelectionnee)
    const v0 = valeurDe(o, cle, aujourdhui)
    if (v0 === null) return
    const d = decaler(o, cle, jourDe(iso) - v0, aujourdhui)
    if (cle === 'date_limite_pret') setBrouillon({ id: ligneSelectionnee.operation.id, prise: cle, decalage: d, source: 'panneau', delta: 0, fantome: fantomeDe(o, cle, aujourdhui) })
    proposer(ligneSelectionnee, cle, d, 'panneau')
  }

  /**
   * Passer à l'étape suivante depuis le panneau : même feuille et même écriture que la fiche de l'opération
   * (changerEtape). L'opération est relue ensuite : ses dates deviennent réelles, et elle sort du Gantt si elle
   * est terminée (question « Le client cherche-t-il un autre bien ? » s'il n'a plus d'opération en cours).
   */
  const passerEtape = async (etape: Etape, complement: ColonnesOperation): Promise<boolean> => {
    const l = ligneSelectionnee
    if (!l) return false
    try {
      await changerEtape(l.operation.id, etape, complement)
      const relue = await chargerOperation(l.operation.id)
      const active = relue && (relue.operation.statut === 'en_cours' || relue.operation.statut === 'standby')
      setDonnees((d) => d && ({
        ...d,
        lignes: active
          ? d.lignes.map((x) => (x.operation.id === l.operation.id ? { ...x, operation: relue.operation } : x))
          : d.lignes.filter((x) => x.operation.id !== l.operation.id),
      }))
      setFeuilleEtape(false)
      const texte = `Étape : ${LIBELLES_ETAPE[etape]} · ${l.operation.adresse}`
      setMessage({ texte, annulable: false })
      setAnnonce(texte)
      if (!active) {
        setSelection(null)
        const autres = lignes.some((x) => x.operation.id !== l.operation.id && x.operation.clientId === l.operation.clientId)
        if (etape === 'terminee' && !autres) setFinDossier({ clientId: l.operation.clientId, nom: l.clientNom })
      }
      return true
    } catch (err) {
      const t = messageErreurOperation(err)
      setMessage({ texte: t, annulable: false, erreur: true })
      setAnnonce(t)
      return false
    }
  }

  // ─── Délégation des événements du conteneur ───────────────────────────────
  const surPointeur = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const t = (e.target as Element).closest<HTMLElement>('[data-prise]')
    if (!t?.dataset.op || !t.dataset.prise) return
    e.preventDefault()
    setBulle(null)
    setGlisse({ id: t.dataset.op, prise: t.dataset.prise as Prise, x0: e.clientX, bouge: false })
  }
  const surClic = (e: React.MouseEvent) => {
    const t = e.target as Element
    if (t.closest('[data-prise]')) return // traité au relâchement du pointeur, ou au clavier
    const groupe = t.closest<HTMLElement>('[data-groupe]')
    if (groupe) {
      const k = groupe.dataset.groupe!
      setGroupesReplies((r) => {
        const l = r[reglages.groupe] ?? []
        return { ...r, [reglages.groupe]: l.includes(k) ? l.filter((x) => x !== k) : [...l, k] }
      })
      return
    }
    const p = t.closest<HTMLElement>('[data-periode]')
    if (p) {
      const [debut, fin] = p.dataset.periode!.split(':').map(Number)
      setPeriode((x) => (x && x.debut === debut && x.fin === fin ? null : { debut, fin }))
      return
    }
    const o = t.closest<HTMLElement>('[data-ouvrir], [data-op]')
    const id = o?.dataset.ouvrir ?? o?.dataset.op
    if (id) ouvrir(id)
  }
  const surTouche = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement
    const prise = t.dataset?.prise as Prise | undefined
    const id = t.dataset?.op
    if (prise && id && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const l = lignes.find((x) => x.operation.id === id)
      if (!l) return
      const pas = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 7 : 1)
      const total = (brouillon?.source === 'clavier' && brouillon.id === id && brouillon.prise === prise ? brouillon.delta : 0) + pas
      const o = operationGantt(l)
      const d = decaler(o, prise, total, aujourdhui, e.altKey)
      // Le total gardé est l'écart réellement appliqué : au-delà d'une butée, un appui en sens inverse agit tout de suite
      setBrouillon({ id, prise, decalage: d, source: 'clavier', delta: d.ecart, fantome: fantomeDe(o, prise, aujourdhui) })
      const r = t.getBoundingClientRect()
      setBulle({ x: r.left, y: r.bottom, texte: texteGlisser(o, prise, d, aujourdhui, true) })
      return
    }
    if (prise && id && e.key === 'Enter') {
      e.preventDefault()
      setBulle(null)
      const l = lignes.find((x) => x.operation.id === id)
      if (l && brouillon?.source === 'clavier' && brouillon.id === id && brouillon.prise === prise) proposer(l, prise, brouillon.decalage)
      else ouvrir(id)
      return
    }
    if (e.key === 'Escape') {
      if (brouillon) { e.stopPropagation(); setBrouillon(null); setBulle(null); setAnnonce('Déplacement annulé') } else setBulle(null)
    }
  }
  const surSortieFocus = (e: React.FocusEvent) => {
    const t = e.target as HTMLElement
    if (brouillon?.source === 'clavier' && !confirmation && t.dataset?.prise) {
      setBrouillon(null)
      setAnnonce('Déplacement annulé')
    }
    if (!glisse) setBulle(null)
  }
  const surEntreeFocus = (e: React.FocusEvent) => {
    const t = (e.target as Element).closest<HTMLElement>('[data-bulle]')
    if (!t || glisse) return
    const r = t.getBoundingClientRect()
    setBulle({ x: r.left, y: r.bottom, texte: t.dataset.bulle! })
  }
  const surSurvol = (e: React.PointerEvent) => {
    if (glisse || brouillon?.source === 'clavier') return
    const t = (e.target as Element).closest<HTMLElement>('[data-bulle]')
    if (t) setBulle({ x: e.clientX, y: e.clientY, texte: t.dataset.bulle! })
  }
  const surSortieSurvol = (e: React.PointerEvent) => {
    if (glisse || brouillon?.source === 'clavier') return
    const vers = (e.relatedTarget as Element | null)?.closest?.('[data-bulle]')
    if (!vers) setBulle(null)
  }

  // ─── Affichage ────────────────────────────────────────────────────────────
  if (erreur) return <Alerte ton="erreur" className="mt-6">{erreur}</Alerte>
  if (!donnees) return <Skeleton className="mt-6 h-[520px] rounded-[14px]" style={{ backgroundColor: 'var(--cs-stone)' }} />

  const attenuee = (l: Ligne) => {
    if (!periode) return false
    const e = etendues.get(l.operation.id)
    return !e || !(e[0] < periode.fin && e[1] >= periode.debut)
  }

  return (
    <div className="mt-6 space-y-3">
      <BarreReglages
        reglages={reglages}
        onGroupe={(groupe) => setReglages((r) => ({ ...r, groupe }))}
        onEchelle={changerEchelle}
        onToutVoir={toutVoir}
        onAujourdhui={allerAujourdhui}
        onReference={(reference) => setReglages((r) => ({ ...r, reference }))}
        onCompact={(compact) => setReglages((r) => ({ ...r, compact }))}
      />
      <Legende />

      {visibles.length === 0 ? (
        <div className="py-16 text-center">
          <p className="cs-h3">Aucune opération en cours ne correspond</p>
          <p className="cs-sub mt-1">Changez de filtre, ou effacez-les.</p>
        </div>
      ) : (
        <div
          ref={brancher}
          className={`cs-g${reglages.compact ? ' cs-g-compact' : ''}`}
          style={{ '--cs-g-h': reglages.compact ? '28px' : '40px', '--cs-g-b': reglages.compact ? '12px' : '18px', height: 600 } as React.CSSProperties}
          role="region"
          aria-label="Gantt des opérations en cours. Tab parcourt les lignes et les dates prévues ; flèches pour décaler une date, Entrée pour valider."
          onScroll={surDefilement}
          onPointerDown={surPointeur}
          onPointerOver={surSurvol}
          onPointerOut={surSortieSurvol}
          onClick={surClic}
          onKeyDown={surTouche}
          onFocus={surEntreeFocus}
          onBlur={surSortieFocus}
        >
          <div className="relative" style={{ width: GAUCHE + largeur }}>
            {/* En-tête */}
            <div className="cs-g-tete">
              <div className="cs-g-gauche flex items-end gap-2.5 px-3 pb-2 cs-label" style={{ width: GAUCHE }}>
                <span className="flex-1">Opération</span>
                {reglages.groupe !== 'referent' && <span>Réf.</span>}
                {reglages.groupe !== 'etape' && <span className="hidden xl:inline w-[92px] text-center">Étape</span>}
              </div>
              <div className="cs-g-temps" style={{ width: largeur }}>
                {hautes.map((u) => (
                  <div key={u.debut} className="cs-g-unite-haut" style={{ left: (u.debut - fen.debut) * ppj, width: (u.fin - u.debut) * ppj }}>
                    {niveaux.haut === 'mois' ? libelleDuMois(u.debut) : u.libelle}
                  </div>
                ))}
                {basses.map((u) => (
                  <div
                    key={u.debut}
                    className="cs-g-unite-bas"
                    data-we={niveaux.bas === 'jour' && [0, 6].includes(jourSemaine(u.debut)) ? '' : undefined}
                    data-auj={aujourdhui >= u.debut && aujourdhui < u.fin ? '' : undefined}
                    style={{ left: (u.debut - fen.debut) * ppj, width: (u.fin - u.debut) * ppj }}
                  >
                    {u.libelle}
                  </div>
                ))}
                <span className="cs-g-puce-auj" style={{ left: X(aujourdhui) }}>Aujourd’hui</span>
              </div>
            </div>

            {/* Corps */}
            <div className="relative">
              <div className="cs-g-fond" style={{ left: GAUCHE, width: largeur }} aria-hidden="true">
                {ppj >= 6 && Array.from({ length: Math.ceil((fen.fin - fen.debut) / 7) + 1 }, (_, i) => {
                  const samedi = fen.debut + ((6 - jourSemaine(fen.debut) + 7) % 7) + i * 7
                  return samedi < fen.fin ? <span key={samedi} className="cs-g-we" style={{ left: (samedi - fen.debut) * ppj, width: 2 * ppj }} /> : null
                })}
                {basses.map((u) => <span key={`b${u.debut}`} className="cs-g-trait" style={{ left: (u.debut - fen.debut) * ppj }} />)}
                {hautes.map((u) => <span key={`h${u.debut}`} className="cs-g-trait" data-fort="" style={{ left: (u.debut - fen.debut) * ppj }} />)}
                {periode && <span className="cs-g-periode" style={{ left: (periode.debut - fen.debut) * ppj, width: (periode.fin - periode.debut) * ppj }} />}
                <span className="cs-g-ligne-auj" style={{ left: X(aujourdhui) }} />
              </div>

              {groupes.map((g) => {
                const ferme = fermes.has(g.cle)
                return (
                  <div key={g.cle || 'tout'}>
                    {reglages.groupe !== 'aucun' && (
                      <div className="cs-g-ligne cs-g-groupe">
                        <div className="cs-g-gauche" style={{ width: GAUCHE }}>
                          <button
                            type="button"
                            data-groupe={g.cle}
                            aria-expanded={!ferme}
                            aria-label={`${ferme ? 'Déplier' : 'Replier'} ${g.libelle}`}
                            className="cs-cible grid place-items-center w-5 h-5 rounded text-[var(--cs-mist)] hover:text-[var(--cs-navy)]"
                          >
                            <span aria-hidden="true" className="transition-transform motion-reduce:transition-none" style={{ transform: ferme ? 'rotate(-90deg)' : undefined }}>▾</span>
                          </button>
                          {reglages.groupe === 'referent' && (
                            <span className="grid place-items-center w-6 h-6 rounded-full text-[11px] font-bold" style={{ backgroundColor: 'var(--cs-stone)' }}>
                              {g.cle === '-' ? '?' : initiales(g.libelle)}
                            </span>
                          )}
                          <span className="flex-1 truncate">{g.libelle}</span>
                          <span className="rounded-full border bg-white px-2 text-[12px] font-bold tabular-nums" style={{ borderColor: 'var(--cs-line)', color: 'var(--cs-mist)' }}>{g.lignes.length}</span>
                        </div>
                        <div className="cs-g-temps" style={{ width: largeur }}>
                          {(charges.get(g.cle) ?? []).map((c) => {
                            if (c.operations === 0) return null
                            const w = (c.fin - c.debut) * ppj
                            const trop = reglages.groupe === 'referent' && g.cle !== '-' && c.operations > SEUIL_CHARGE_REFERENT
                            const niveau = c.operations >= 6 ? 4 : c.operations >= 4 ? 3 : c.operations >= 2 ? 2 : 1
                            const choisie = !!periode && periode.debut === c.debut && periode.fin === c.fin
                            const texte = `${c.operations} opération${c.operations > 1 ? 's' : ''} en cours${c.jalons ? `\n${c.jalons} jalon${c.jalons > 1 ? 's' : ''} (compromis, acte, livraison)` : ''}\nDu ${jourCourt(c.debut)} au ${jourCourt(c.fin - 1)}${trop ? `\nAu-delà du seuil de ${SEUIL_CHARGE_REFERENT} par référent` : ''}\nClic : mettre la période en évidence`
                            return (
                              <button
                                key={c.debut}
                                type="button"
                                tabIndex={-1}
                                className="cs-g-charge"
                                data-niveau={niveau}
                                data-trop={trop ? '' : undefined}
                                data-periode={`${c.debut}:${c.fin}`}
                                data-bulle={texte}
                                aria-pressed={choisie}
                                aria-label={texte.replace(/\n/g, '. ')}
                                style={{ left: (c.debut - fen.debut) * ppj + 1, width: w - 2 }}
                              >
                                {w >= 16 ? c.operations : ''}
                                {c.jalons > 0 && w >= 22 && <i />}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                    {!ferme && g.lignes.map((l) => {
                      const id = l.operation.id
                      const enCours = brouillon?.id === id ? brouillon : null
                      return (
                        <LigneGantt
                          key={id}
                          ligne={l}
                          dates={enCours ? enCours.decalage.dates : l.operation.dates}
                          peutModifier={peutModifier(l)}
                          selectionnee={selection === id}
                          attenuee={attenuee(l)}
                          aujourdhui={aujourdhui}
                          debut={fen.debut}
                          pixelsParJour={ppj}
                          largeur={largeur}
                          gauche={GAUCHE}
                          compact={reglages.compact}
                          reference={donnees.references.get(id)}
                          montrerReference={reglages.reference || selection === id}
                          fantome={enCours ? enCours.fantome : null}
                          referent={referentDe(l)}
                          groupe={reglages.groupe === 'referent' || reglages.groupe === 'etape' ? reglages.groupe : null}
                        />
                      )
                    })}
                  </div>
                )
              })}
            </div>

            {/* Pied : jalons de l'équipe par période */}
            <div className="cs-g-pied">
              <div className="cs-g-gauche flex flex-col justify-center px-3 text-[13px] font-bold leading-tight" style={{ width: GAUCHE, color: 'var(--cs-navy)' }}>
                Jalons de l’équipe
                <span className="text-[12px] font-medium" style={{ color: 'var(--cs-mist)' }}>compromis, actes, livraisons</span>
              </div>
              <div className="cs-g-temps" style={{ width: largeur }}>
                {basses.map((u, i) => {
                  const c = pied[i]
                  const n = c.compromis + c.acte + c.livraison
                  if (!n) return null
                  const w = (u.fin - u.debut) * ppj
                  return (
                    <span
                      key={u.debut}
                      className="cs-g-pied-barres"
                      style={{ left: (u.debut - fen.debut) * ppj, width: w }}
                      data-bulle={`Du ${jourCourt(u.debut)} au ${jourCourt(u.fin - 1)}\n${c.compromis} compromis, ${c.acte} acte${c.acte > 1 ? 's' : ''}, ${c.livraison} livraison${c.livraison > 1 ? 's' : ''}`}
                    >
                      {w >= 14 ? n : ''}
                      {c.compromis > 0 && <i style={{ height: 4 * c.compromis, backgroundColor: 'var(--cs-g-offre)' }} />}
                      {c.acte > 0 && <i style={{ height: 4 * c.acte, backgroundColor: 'var(--cs-navy)' }} />}
                      {c.livraison > 0 && <i style={{ height: 4 * c.livraison, backgroundColor: 'var(--cs-pos)' }} />}
                    </span>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="cs-hint">
        Glissez un losange, une poignée ou un chantier prévu ; Alt ne déplace que la date tenue. Au clavier : Tab jusqu’à une date, flèches (Maj : une semaine), Entrée pour valider. Un clic sur une ligne ouvre ses dates. Ctrl+Z annule. Ctrl+molette change l’échelle.
      </p>

      {bulle && <BulleGantt bulle={bulle} />}
      {ligneSelectionnee && (
        <div data-panneau="">
          <PanneauGantt
            ligne={ligneSelectionnee}
            peutModifier={peutModifier(ligneSelectionnee)}
            aujourdhui={aujourdhui}
            reference={donnees.references.get(ligneSelectionnee.operation.id)}
            referent={referentDe(ligneSelectionnee)?.nom ?? null}
            onChanger={changerDepuisPanneau}
            onFermer={fermer}
            remise={remise}
            onPasserEtape={() => setFeuilleEtape(true)}
          />
        </div>
      )}
      {ligneSelectionnee && (
        <FeuilleEtape
          ouverte={feuilleEtape} onOuverte={setFeuilleEtape} operation={ligneSelectionnee.operation} cibleInitiale={null}
          onValider={passerEtape}
        />
      )}
      <FeuilleFinDossier
        ouverte={!!finDossier} onOuverte={(o) => { if (!o) setFinDossier(null) }} nomClient={finDossier?.nom ?? ''}
        onChoisir={async (statut) => {
          if (!finDossier) return false
          try {
            await modifierClient(finDossier.clientId, { statut })
            setFinDossier(null)
            return true
          } catch (err) {
            setMessage({ texte: messageErreurOperation(err), annulable: false, erreur: true })
            return false
          }
        }}
      />
      {confirmation && (
        <Confirmation
          ligne={confirmation.ligne}
          decalage={confirmation.decalage}
          onConfirmer={() => {
            valider(confirmation.ligne, confirmation.prise, confirmation.decalage)
            rendreFocusPret(confirmation.ligne.operation.id, confirmation.origine)
          }}
          onAnnuler={() => {
            setConfirmation(null)
            setBrouillon(null)
            setRemise((n) => n + 1)
            setAnnonce('Limite d’obtention du prêt inchangée')
            rendreFocusPret(confirmation.ligne.operation.id, confirmation.origine)
          }}
        />
      )}
      {message && (
        <MessageFlottant
          texte={message.texte} erreur={message.erreur}
          action={message.annulable && (
            <button type="button" onClick={annulerDernier} className="cs-btn cs-btn-gold h-8 px-3 text-[13px]">Annuler</button>
          )}
        />
      )}
      <div className="sr-only" aria-live="polite">{annonce}</div>
    </div>
  )
}

const libelleDuMois = (j: Jour) => {
  const d = new Date(j * 86_400_000)
  return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

// ─── Réglages et légende ──────────────────────────────────────────────────────

function BarreReglages({ reglages, onGroupe, onEchelle, onToutVoir, onAujourdhui, onReference, onCompact }: {
  reglages: Reglages
  onGroupe: (g: Groupe) => void
  onEchelle: (e: Echelle) => void
  onToutVoir: () => void
  onAujourdhui: () => void
  onReference: (v: boolean) => void
  onCompact: (v: boolean) => void
}) {
  return (
    <div className="cs-card flex flex-wrap items-center gap-x-5 gap-y-2.5 px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="cs-label">Regrouper par</span>
        <Segments libelle="Regrouper par" valeur={reglages.groupe} options={GROUPES} onChange={onGroupe} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="cs-label">Échelle</span>
        <Segments libelle="Échelle" valeur={reglages.echelle} options={ECHELLES.map((e) => [e, LIBELLES_ECHELLE[e]] as [Echelle, string])} onChange={onEchelle} />
        <button type="button" className="cs-btn h-9" onClick={onToutVoir} aria-pressed={reglages.echelle === 'ajuste'}>Tout voir</button>
        <button type="button" className="cs-btn h-9" onClick={onAujourdhui}>Aujourd’hui</button>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer" style={{ color: 'var(--cs-ink)' }}>
          <input type="checkbox" checked={reglages.reference} onChange={(e) => onReference(e.target.checked)} className="w-4 h-4 accent-[var(--cs-navy)]" />
          Référence initiale
        </label>
        <label className="inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer" style={{ color: 'var(--cs-ink)' }}>
          <input type="checkbox" checked={reglages.compact} onChange={(e) => onCompact(e.target.checked)} className="w-4 h-4 accent-[var(--cs-navy)]" />
          Compact
        </label>
      </div>
    </div>
  )
}

function Segments<T extends string>({ libelle, valeur, options, onChange }: { libelle: string; valeur: string; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-0.5 p-1 rounded-[11px] bg-white" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label={libelle}>
      {options.map(([v, l]) => {
        const actif = v === valeur
        return (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            aria-pressed={actif}
            className={`rounded-lg px-[11px] py-1.5 text-[13px] font-semibold transition-colors ${actif ? '' : 'hover:text-[var(--cs-navy)]'}`}
            style={{ backgroundColor: actif ? 'var(--cs-navy)' : 'transparent', color: actif ? '#fff' : 'var(--cs-mist)' }}
          >
            {l}
          </button>
        )
      })}
    </div>
  )
}

function Legende() {
  const item = 'inline-flex items-center gap-1.5 whitespace-nowrap'
  const pastille = (style: React.CSSProperties) => <i className="cs-g-legende" style={style} aria-hidden="true" />
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-0.5 text-[13px]" style={{ color: 'var(--cs-mist)' }}>
      <span className={item}>{pastille({ backgroundColor: 'var(--cs-g-compromis)' })}Réel</span>
      <span className={item}>{pastille({ backgroundColor: 'color-mix(in srgb, var(--cs-g-compromis) 13%, #fff)', boxShadow: 'inset 0 0 0 1.5px var(--cs-g-compromis)' })}Prévu</span>
      <span className={item}>{pastille({ border: '1.5px dashed var(--cs-g-compromis)' })}Estimé (aucune date)</span>
      <span className={item}>{pastille({ background: 'repeating-linear-gradient(135deg, var(--cs-neg-wash) 0 6px, #fff 6px 12px)', boxShadow: 'inset 0 0 0 1.5px var(--cs-neg)' })}Retard</span>
      <span className={item}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="2" width="8" height="8" transform="rotate(45 6 6)" fill="var(--cs-navy)" /></svg>Acte</span>
      <span className={item}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="2" width="8" height="8" transform="rotate(45 6 6)" fill="var(--cs-pos)" /></svg>Livraison</span>
      <span className={item}><svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true"><path d="M1 0v14" stroke="#7D7A74" strokeWidth="2" /><path d="M2 0l9 4-9 4z" fill="#7D7A74" /></svg>Limite de prêt</span>
      <span className={item}><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="7" fill="var(--cs-pos)" /><path d="M4 7.2l2 2 4-4.4" stroke="#fff" strokeWidth="1.8" fill="none" /></svg>Accord de prêt</span>
      <span className={item}>
        {(['offre', 'compromis', 'travaux', 'deco'] as const).map((p) => <span key={p}>{pastille({ backgroundColor: `var(--cs-g-${p})`, width: 18 })}</span>)}
        Offre, compromis, travaux, décoration
      </span>
    </div>
  )
}

/** Infobulle : première ligne en gras, placée près du pointeur sans sortir de la fenêtre. */
function BulleGantt({ bulle }: { bulle: Bulle }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const n = el.current
    if (!n) return
    const r = n.getBoundingClientRect()
    n.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 10, bulle.x + 14))}px`
    n.style.top = `${bulle.y + r.height + 24 > window.innerHeight ? bulle.y - r.height - 12 : bulle.y + 18}px`
  }, [bulle])
  const [titre, ...reste] = bulle.texte.split('\n')
  return (
    <div ref={el} className="cs-g-bulle" style={{ left: bulle.x + 14, top: bulle.y + 18 }} aria-hidden="true">
      <b style={{ color: '#F2D7A6' }}>{titre}</b>
      {reste.length > 0 && `\n${reste.join('\n')}`}
    </div>
  )
}

function Confirmation({ ligne, decalage, onConfirmer, onAnnuler }: { ligne: Ligne; decalage: Decalage; onConfirmer: () => void; onAnnuler: () => void }) {
  const bouton = useRef<HTMLButtonElement>(null)
  useEffect(() => { bouton.current?.focus() }, [])
  const nouvelle = decalage.dates.date_limite_pret ? jourLong(jourDe(decalage.dates.date_limite_pret)) : ''
  return (
    <div className="fixed inset-0 z-[95] grid place-items-center bg-[rgba(14,34,64,.35)] px-4" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onAnnuler() } }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="gantt-confirmation-titre" aria-describedby="gantt-confirmation-texte" className="cs-card w-full max-w-[420px] p-5">
        <h2 id="gantt-confirmation-titre" className="cs-h2">Changer la limite d’obtention du prêt ?</h2>
        <p id="gantt-confirmation-texte" className="cs-sub mt-2 leading-relaxed">
          {ligne.operation.adresse} : nouvelle limite le {nouvelle}. C’est une date du compromis : la changer suppose un avenant signé par les parties.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="cs-btn" onClick={onAnnuler}>Annuler</button>
          <button ref={bouton} type="button" className="cs-btn cs-btn-primary" onClick={onConfirmer}>Changer la date</button>
        </div>
      </div>
    </div>
  )
}
