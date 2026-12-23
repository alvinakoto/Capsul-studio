'use client'

import { useMemo, useReducer, useState, useEffect, useRef, type ReactElement } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { createBrowserClient } from '@supabase/ssr'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import BlocA from './BlocA'
import BlocB, { type StagedPhoto, type PhotoType } from './BlocB'
import BlocC from './BlocC'
import BlocD from './BlocD'
import BlocE from './BlocE'
import BlocF from './BlocF'
import type { TypeScenario } from '@/lib/engine/suggestions'
import RecapSticky from './RecapSticky'
import BarreWizardMobile, { type ActionWizard } from './BarreWizardMobile'
import { createProject, updateProject } from '@/lib/supabase/projects'
import { uploadPhoto, getProjectPhotos, deletePhoto, type ExistingPhoto } from '@/lib/supabase/storage'
import { villeInfosToForm, type Ville, type VilleInfosForm } from '@/lib/data/villes'
import type { ImmeubleSaisie } from '@/lib/data/immeuble'
import type { SurfaceSaisie, TypeSurfacePrincipale } from '@/lib/data/surfaces'
import type { TypeBienFiche } from '@/lib/data/typesBien'
import { listerVilles } from '@/lib/supabase/villes'
import { effacerBrouillon, lireBrouillon, useBrouillon } from '@/lib/hooks/brouillon'
import { BandeauBrouillon } from '@/components/ui/bandeau-brouillon'
import { useMots } from '@/components/layout/mots'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface WizardState {
  // Bloc A
  nom_projet: string                   // vide → le nom du projet suit l'adresse du bien
  client_id: string                    // client auquel la fiche est rattachée ('' = aucun ; v2, suivi allumé)
  adresse: string
  ville: string                        // nom de la ville (affichage, nom du projet)
  ville_id: string                     // ville du catalogue `villes` ('' = aucune)
  ville_infos: VilleInfosForm          // page « La ville » de la fiche, pré-rempli depuis le catalogue
  surface_m2: number | ''               // surface principale (cartes, couverture, suggestions)
  surface_type: TypeSurfacePrincipale | ''  // type de la surface principale ('' = non précisé, fiches d'avant)
  surfaces: SurfaceSaisie[]             // surfaces en plus, page « Le bien » (lib/data/surfaces.ts)
  dpe_actuel: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | ''
  dpe_apres_travaux: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | ''
  type_bien: TypeBienFiche | ''           // lib/data/typesBien.ts
  immeuble: ImmeubleSaisie | null      // lots d'un immeuble ; null = bien simple (ou immeuble saisi avant les lots)
  description_bien: string

  // Bloc C
  prix_achat: number | ''
  frais_notaire_pct: number
  travaux: number | ''
  travaux_postes: string[]             // identifiants du catalogue lib/data/travaux.ts
  commentaire_travaux: string          // optionnel — bas de la page Travaux de la fiche
  mobilier: number | ''
  honoraires_capsul: number | ''
  honoraires_override: boolean
  autres_frais: number
  travaux_estime: boolean
  frais_notaire_estime: boolean
  negociation_envisagee: boolean
  prix_affiche_origine: number | ''
  frais_agence: number | ''            // optionnel — permet de baser les honoraires Capsul sur le prix net vendeur

  // Bloc D
  is_comptant: boolean
  apport: number | ''
  duree_annees: number
  taux_interet_pct: number | ''
  taux_assurance_pct: number
  taux_interet_estime: boolean
  taux_assurance_estime: boolean

  // Bloc E
  taxe_fonciere: number | ''
  charges_copro_annuelles: number | ''
  assurance_pno: number | ''
  frais_comptabilite: number | ''
  electricite_eau: number
  internet: number
  chauffage: number
  cfe: number
  autres_charges: number
  charges_copro_estime: boolean
  taxe_fonciere_estime: boolean
  assurance_pno_estime: boolean
  frais_comptabilite_estime: boolean
  cfe_estime: boolean
  autres_charges_estime: boolean
}

export type WizardAction =
  | { type: 'SET_FIELD'; field: keyof WizardState; value: WizardState[keyof WizardState] }
  | { type: 'RESET' }
  | { type: 'REMPLACER'; state: WizardState }

const initialState: WizardState = {
  nom_projet: '',
  client_id: '',
  adresse: '',
  ville: '',
  ville_id: '',
  ville_infos: villeInfosToForm(),
  surface_m2: '',
  surface_type: 'habitable',
  surfaces: [],
  dpe_actuel: '',
  dpe_apres_travaux: '',
  type_bien: '',
  immeuble: null,
  description_bien: '',

  prix_achat: '',
  frais_notaire_pct: 8.0,
  travaux: '',
  travaux_postes: [],
  commentaire_travaux: '',
  mobilier: '',
  honoraires_capsul: '',
  honoraires_override: false,
  autres_frais: 0,
  travaux_estime: true,
  frais_notaire_estime: true,
  negociation_envisagee: true,
  prix_affiche_origine: '',
  frais_agence: '',

  is_comptant: false,
  apport: '',
  duree_annees: 20,
  taux_interet_pct: '',
  taux_assurance_pct: 0,
  taux_interet_estime: true,
  taux_assurance_estime: true,

  taxe_fonciere: '',
  charges_copro_annuelles: '',
  assurance_pno: 200,
  frais_comptabilite: 430,
  electricite_eau: 0,
  internet: 0,
  chauffage: 0,
  cfe: 300,
  autres_charges: 0,
  charges_copro_estime: false,
  taxe_fonciere_estime: false,
  assurance_pno_estime: true,
  frais_comptabilite_estime: false,
  cfe_estime: true,
  autres_charges_estime: false,
}

function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case 'SET_FIELD':
      return { ...state, [action.field]: action.value }
    case 'RESET':
      return initialState
    case 'REMPLACER':
      return action.state
    default:
      return state
  }
}

// ─── Blocs ────────────────────────────────────────────────────────────────────

const BLOCS = [
  { id: 'A', label: 'Bien' },
  { id: 'B', label: 'Photos' },
  { id: 'C', label: 'Finances' },
  { id: 'D', label: 'Financement' },
  { id: 'E', label: 'Charges' },
  { id: 'F', label: 'Scénarios' },
]

// ─── Composant ────────────────────────────────────────────────────────────────

/** Brouillon du wizard (lib/hooks/brouillon.ts) : la saisie, l'étape et le scénario choisi. */
interface ValeursWizard { state: WizardState; bloc: string; scenario: TypeScenario | null; explicite?: boolean }

export default function WizardShell({
  projectId,
  initialData,
  editProjectId,
  baseBrouillon = null,
}: {
  projectId?: string
  initialData?: Partial<WizardState>
  editProjectId?: string
  /** Modification : updated_at de la fiche ouverte ; un brouillon d'une version plus ancienne est écarté. */
  baseBrouillon?: string | null
}): ReactElement {
  const mots = useMots()
  // État de départ : la fiche enregistrée (modification) ou un formulaire vide, éventuellement lié à un client
  const [depart] = useState<WizardState>(() => (initialData ? { ...initialState, ...initialData } : initialState))
  const cleBrouillon = editProjectId
    ? `projet.${editProjectId}`
    : `projet.nouveau${initialData?.client_id ? `.client.${initialData.client_id}` : ''}`
  // Saisie reprise d'un rechargement ou d'une visite précédente (photos à remettre)
  const [brouillon, setBrouillon] = useState(() => lireBrouillon<ValeursWizard>(cleBrouillon, editProjectId ? baseBrouillon : null))
  const [state, dispatch] = useReducer(
    wizardReducer,
    brouillon?.valeurs.state ? { ...depart, ...brouillon.valeurs.state } : depart
  )

  // Photos staged (nouvelles)
  const [coverPhoto, setCoverPhoto] = useState<StagedPhoto | null>(null)
  const [mainPhoto, setMainPhoto] = useState<StagedPhoto | null>(null)
  const [secondaryPhotos, setSecondaryPhotos] = useState<StagedPhoto[]>([])
  const [localisationPhoto, setLocalisationPhoto] = useState<StagedPhoto | null>(null)

  // Photos existantes (mode édition)
  const [existingCover, setExistingCover] = useState<ExistingPhoto | null>(null)
  const [existingMain, setExistingMain] = useState<ExistingPhoto | null>(null)
  const [existingSecondary, setExistingSecondary] = useState<ExistingPhoto[]>([])
  const [existingLocalisation, setExistingLocalisation] = useState<ExistingPhoto | null>(null)

  // Chargement des photos existantes en mode édition
  useEffect(() => {
    if (!editProjectId) return
    getProjectPhotos(editProjectId).then((photos) => {
      setExistingCover(photos.find((p) => p.type === 'cover') ?? null)
      setExistingMain(photos.find((p) => p.type === 'main') ?? null)
      setExistingSecondary(photos.filter((p) => p.type === 'secondary'))
      setExistingLocalisation(photos.find((p) => p.type === 'localisation') ?? null)
    })
  }, [editProjectId])

  const handleDeleteExisting = async (photo: ExistingPhoto) => {
    try {
      await deletePhoto(photo.id, photo.storagePath)
    } catch (err) {
      // Photo laissée à l'écran : sa ligne existe encore, un nouvel essai reste possible
      console.error('Erreur lors de la suppression de la photo :', err)
      alert(`Erreur : ${err instanceof Error ? err.message : 'la photo n’a pas pu être supprimée.'}`)
      return
    }
    if (photo.type === 'cover') setExistingCover(null)
    else if (photo.type === 'main') setExistingMain(null)
    else if (photo.type === 'localisation') setExistingLocalisation(null)
    else setExistingSecondary((prev) => prev.filter((p) => p.id !== photo.id))
  }

  // Catalogue de villes (select du Bloc A, suggestion de scénario du Bloc F)
  const [villes, setVilles] = useState<Ville[] | null>(null)
  const [erreurVilles, setErreurVilles] = useState(false)
  useEffect(() => {
    listerVilles().then(setVilles).catch(() => { setVilles([]); setErreurVilles(true) })
  }, [])
  const majVille = (ville: Ville) => setVilles((prev) =>
    [...(prev ?? []).filter((v) => v.id !== ville.id), ville]
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }))
  )
  const villeTouristique = villes?.find((v) => v.id === state.ville_id)?.zoneTouristique ?? false

  const [activeBloc, setActiveBloc] = useState(() =>
    BLOCS.some((b) => b.id === brouillon?.valeurs.bloc) ? brouillon!.valeurs.bloc : 'A')
  const refEtapes = useRef<HTMLElement>(null)
  const refOnglets = useRef<HTMLOListElement>(null)

  // À chaque changement d'étape. Fait ici plutôt qu'au clic : les gestionnaires
  // passés au rendu ne lisent ainsi aucune ref (règle react-hooks/refs).
  useEffect(() => {
    // Remonte au début du formulaire s'il est passé au-dessus de l'écran
    // (sur téléphone, on finit chaque étape tout en bas d'une longue page)
    const etapes = refEtapes.current
    if (etapes && etapes.getBoundingClientRect().top < 0) etapes.scrollIntoView({ block: 'start' })

    // Sous 768 px, les étapes défilent à l'horizontale : l'étape en cours est
    // ramenée au centre, pour que ses voisines restent visibles des deux côtés
    const liste = refOnglets.current
    const actif = liste?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!liste || !actif || liste.scrollWidth <= liste.clientWidth) return
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    liste.scrollTo({
      left: actif.offsetLeft - (liste.clientWidth - actif.offsetWidth) / 2,
      behavior: reduit ? 'auto' : 'smooth',
    })
  }, [activeBloc])
  const [saving, setSaving] = useState(false)
  const [wizardScenario, setWizardScenario] = useState<TypeScenario | null>(() => brouillon?.valeurs.scenario ?? null)
  const [scenarioExplicite, setScenarioExplicite] = useState(() => brouillon?.valeurs.explicite === true)
  const choisirScenario = (type: TypeScenario, explicite: boolean) => { setWizardScenario(type); setScenarioExplicite(explicite) }
  const router = useRouter()

  // ─── Brouillon ─────────────────────────────────────────────────────────────
  const photosAjoutees = (coverPhoto ? 1 : 0) + (mainPhoto ? 1 : 0) + (localisationPhoto ? 1 : 0) + secondaryPhotos.length
  const modifie = JSON.stringify(state) !== JSON.stringify(depart)
  const valeursBrouillon = useMemo<ValeursWizard>(() => ({ state, bloc: activeBloc, scenario: wizardScenario, explicite: scenarioExplicite }), [state, activeBloc, wizardScenario, scenarioExplicite])
  const { garde, effacer } = useBrouillon(cleBrouillon, valeursBrouillon, {
    modifie,
    base: editProjectId ? baseBrouillon : null,
    photos: photosAjoutees,
    reprise: brouillon,
  })
  const repartir = () => {
    effacerBrouillon(cleBrouillon)
    dispatch({ type: 'REMPLACER', state: depart })
    setActiveBloc('A')
    setWizardScenario(null)
    setScenarioExplicite(false)
    // Photos ajoutées depuis l'ouverture : retirées aussi
    for (const p of [coverPhoto, mainPhoto, localisationPhoto, ...secondaryPhotos]) if (p) URL.revokeObjectURL(p.preview)
    setCoverPhoto(null); setMainPhoto(null); setLocalisationPhoto(null); setSecondaryPhotos([])
    setBrouillon(null)
  }
  // Avant de quitter la page : les photos ajoutées ne sont pas gardées, ni la saisie si le navigateur refuse
  useEffect(() => {
    if (saving || !(photosAjoutees > 0 || (modifie && !garde))) return
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', avertir)
    return () => window.removeEventListener('beforeunload', avertir)
  }, [saving, photosAjoutees, modifie, garde])

  const setField = <K extends keyof WizardState>(field: K, value: WizardState[K]) => {
    dispatch({ type: 'SET_FIELD', field, value })
  }

  // ─── Handlers photos ────────────────────────────────────────────────────────

  const handleSetCover = (file: File | null) => {
    if (coverPhoto) URL.revokeObjectURL(coverPhoto.preview)
    if (file) {
      setCoverPhoto({
        file,
        preview: URL.createObjectURL(file),
        type: 'cover',
        legende: '',
      })
    } else {
      setCoverPhoto(null)
    }
  }

  const handleSetMain = (file: File | null) => {
    if (mainPhoto) URL.revokeObjectURL(mainPhoto.preview)
    if (file) {
      setMainPhoto({
        file,
        preview: URL.createObjectURL(file),
        type: 'main',
        legende: '',
      })
    } else {
      setMainPhoto(null)
    }
  }

  const handleAddSecondary = (files: File[]) => {
    const remaining = 6 - secondaryPhotos.length
    const toAdd = files.slice(0, remaining).map<StagedPhoto>((f) => ({
      file: f,
      preview: URL.createObjectURL(f),
      type: 'secondary' as PhotoType,
      legende: '',
    }))
    setSecondaryPhotos((prev) => [...prev, ...toAdd])
  }

  const handleRemoveSecondary = (index: number) => {
    setSecondaryPhotos((prev) => {
      URL.revokeObjectURL(prev[index].preview)
      return prev.filter((_, i) => i !== index)
    })
  }

  const handleUpdateLegende = (target: 'main', legende: string) => {
    if (target === 'main' && mainPhoto) {
      setMainPhoto({ ...mainPhoto, legende })
    }
  }

  const handleSetLocalisation = (file: File | null) => {
    if (localisationPhoto) URL.revokeObjectURL(localisationPhoto.preview)
    if (file) {
      setLocalisationPhoto({
        file,
        preview: URL.createObjectURL(file),
        type: 'localisation',
        legende: '',
      })
    } else {
      setLocalisationPhoto(null)
    }
  }

  // ─── Sauvegarde ────────────────────────────────────────────────────────────

  const handleSave = async () => {
    try {
      setSaving(true)

      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      )
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Non connecté')

      if (editProjectId) {
        // ── Mode édition : UPDATE + upload des nouvelles photos ─────────
        await updateProject(editProjectId, state)
        const uploads: Promise<void>[] = []
        if (coverPhoto)
          uploads.push(uploadPhoto(editProjectId, coverPhoto.file, 0, 'cover', coverPhoto.legende))
        if (mainPhoto)
          uploads.push(uploadPhoto(editProjectId, mainPhoto.file, 0, 'main', mainPhoto.legende))
        if (localisationPhoto)
          uploads.push(uploadPhoto(editProjectId, localisationPhoto.file, 0, 'localisation', ''))
        secondaryPhotos.forEach((p, i) =>
          uploads.push(uploadPhoto(editProjectId, p.file, existingSecondary.length + i, 'secondary', p.legende))
        )
        await Promise.all(uploads)
        effacer()
        router.push(`/projets/${editProjectId}`)
        return
      }

      // ── Mode création : INSERT + upload photos ──────────────────────
      // Le loyer cible se saisit désormais uniquement dans le simulateur
      // (ScenarioPanel) après création du projet ; seul le type de scénario
      // choisi ici est transmis.
      const newProjectId = await createProject(
        state, user.id,
        wizardScenario ? { scenarioType: wizardScenario } : undefined
      )

      const uploads: Promise<void>[] = []
      if (coverPhoto) {
        uploads.push(uploadPhoto(newProjectId, coverPhoto.file, 0, 'cover', coverPhoto.legende))
      }
      if (mainPhoto) {
        uploads.push(uploadPhoto(newProjectId, mainPhoto.file, 0, 'main', mainPhoto.legende))
      }
      if (localisationPhoto) {
        uploads.push(uploadPhoto(newProjectId, localisationPhoto.file, 0, 'localisation', ''))
      }
      secondaryPhotos.forEach((p, i) => {
        uploads.push(uploadPhoto(newProjectId, p.file, i, 'secondary', p.legende))
      })
      await Promise.all(uploads)
      effacer()

      router.push(`/projets/${newProjectId}`)

    } catch (err: any) {
      console.error('Erreur lors de la sauvegarde :', err)
      const msg = err?.message ?? err?.error_description ?? JSON.stringify(err)
      alert(`Erreur : ${msg}`)
    } finally {
      setSaving(false)
    }
  }

  const blocs = BLOCS
  const currentIndex = blocs.findIndex((b) => b.id === activeBloc)
  const blocPrecedent = currentIndex > 0 ? blocs[currentIndex - 1] : null
  const blocSuivant = currentIndex < blocs.length - 1 ? blocs[currentIndex + 1] : null
  const precedent = blocPrecedent ? () => setActiveBloc(blocPrecedent.id) : null
  const suivant = blocSuivant ? () => setActiveBloc(blocSuivant.id) : null

  // Action principale, la même dans la barre du bas (téléphone) et en fin de formulaire.
  // En modification, c'est l'enregistrement, possible à chaque étape : on passe d'une
  // étape à l'autre par les étapes du haut et les boutons de fin d'étape.
  const enCours = saving ? 'Enregistrement…' : null
  const action: ActionWizard = editProjectId
    ? { label: enCours ?? 'Enregistrer', labelLong: enCours ?? 'Enregistrer les modifications', onClick: handleSave, variante: 'enregistrer', disabled: saving }
    : blocSuivant && suivant
      ? { label: 'Suivant', labelLong: `Suivant : ${blocSuivant.label}`, onClick: suivant, variante: 'suivant' }
      : { label: enCours ?? 'Enregistrer', labelLong: enCours ?? mots.enregistrer, onClick: handleSave, variante: 'enregistrer', disabled: saving }

  return (
    // Sous 1 280 px : place réservée en bas pour la barre du wizard
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start pb-20 xl:pb-0">
      {/* Zone principale */}
      <div className="min-w-0">
        {brouillon && (
          <div className="mb-5">
            <BandeauBrouillon enregistreLe={brouillon.enregistreLe} photos={brouillon.photos} modification={!!editProjectId} onRepartir={repartir} />
          </div>
        )}
        {/* Étapes, en onglets libellés à toutes les tailles. Sous 768 px, ils défilent
            à l'horizontale (l'onglet coupé au bord montre qu'il y en a d'autres) : la barre
            de progression qui les remplaçait ne laissait pas deviner qu'on pouvait la toucher. */}
        <nav ref={refEtapes} className="mb-6 scroll-mt-4 md:mb-7" aria-label="Étapes">
          <ol
            ref={refOnglets}
            className="relative -mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:grid md:grid-cols-6 md:overflow-visible md:px-0"
          >
            {blocs.map((bloc, i) => {
              const active = i === currentIndex
              return (
                <li key={bloc.id} className="min-w-[96px] shrink-0 md:min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveBloc(bloc.id)}
                    aria-current={active ? 'step' : undefined}
                    className="grid w-full gap-1 pb-2.5 pr-3 pt-1 text-left transition-colors hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)] md:pr-0 md:pt-0"
                    style={{
                      borderBottom: `2px solid ${active ? 'var(--cs-navy)' : 'var(--cs-line)'}`,
                      color: active ? 'var(--cs-navy)' : 'var(--cs-mist)',
                    }}
                  >
                    <span className="text-[11px] font-bold tracking-[0.08em]" style={{ color: active ? 'var(--cs-gold-ink)' : undefined }}>
                      ÉTAPE {i + 1}
                    </span>
                    <span className="whitespace-nowrap text-[13px] font-semibold">{bloc.label}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <Tabs value={activeBloc} onValueChange={setActiveBloc}>
          <TabsContent value="A">
            <BlocA state={state} setField={setField} villes={villes} erreurVilles={erreurVilles} onVilleMaj={majVille} />
          </TabsContent>
          <TabsContent value="B">
            <BlocB
              coverPhoto={coverPhoto}
              mainPhoto={mainPhoto}
              secondaryPhotos={secondaryPhotos}
              localisationPhoto={localisationPhoto}
              onSetCover={handleSetCover}
              onSetMain={handleSetMain}
              onAddSecondary={handleAddSecondary}
              onRemoveSecondary={handleRemoveSecondary}
              onUpdateLegende={handleUpdateLegende}
              onSetLocalisation={handleSetLocalisation}
              existingCover={existingCover}
              existingMain={existingMain}
              existingSecondary={existingSecondary}
              existingLocalisation={existingLocalisation}
              onDeleteExisting={handleDeleteExisting}
            />
          </TabsContent>
          <TabsContent value="C"><BlocC state={state} setField={setField} /></TabsContent>
          <TabsContent value="D"><BlocD state={state} setField={setField} /></TabsContent>
          <TabsContent value="E"><BlocE state={state} setField={setField} /></TabsContent>
          <TabsContent value="F">
            <BlocF
              state={state}
              setField={setField}
              villeTouristique={villeTouristique}
              scenario={wizardScenario}
              scenarioExplicite={scenarioExplicite}
              onScenarioChange={choisirScenario}
            />
          </TabsContent>
        </Tabs>

        {/* Fin d'étape en modification, sous 1 280 px : la barre du bas sert à enregistrer,
            on passe ici à l'étape voisine, là où l'on termine l'étape */}
        {editProjectId && (
          <nav className="mt-5 grid grid-cols-2 gap-3 xl:hidden" aria-label="Étapes voisines">
            {blocPrecedent && precedent && (
              <button
                type="button"
                onClick={precedent}
                aria-label={`Étape précédente : ${blocPrecedent.label}`}
                className="cs-card flex min-h-16 items-center gap-2 px-3 py-2.5 text-left transition-colors hover:border-[#D3CDC1] active:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]"
              >
                <ChevronLeftIcon size={18} strokeWidth={2.2} className="shrink-0 text-[var(--cs-mist)]" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--cs-mist)]">Précédent</span>
                  <span className="block truncate text-[14px] font-bold text-[var(--cs-navy)]">{blocPrecedent.label}</span>
                </span>
              </button>
            )}
            {blocSuivant && suivant && (
              <button
                type="button"
                onClick={suivant}
                aria-label={`Étape suivante : ${blocSuivant.label}`}
                className="cs-card col-start-2 flex min-h-16 items-center justify-end gap-2 border-[var(--cs-navy)] px-3 py-2.5 text-right transition-colors active:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]"
              >
                <span className="min-w-0">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--cs-gold-ink)]">Suivant</span>
                  <span className="block truncate text-[14px] font-bold text-[var(--cs-navy)]">{blocSuivant.label}</span>
                </span>
                <ChevronRightIcon size={18} strokeWidth={2.2} className="shrink-0 text-[var(--cs-navy)]" aria-hidden="true" />
              </button>
            )}
          </nav>
        )}

        {/* Navigation, à partir de 1 280 px (en dessous : BarreWizardMobile) */}
        <div className="cs-card hidden xl:flex items-center justify-between gap-3 mt-5 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <button
              onClick={precedent ?? undefined}
              disabled={!precedent}
              className="cs-btn"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
              Précédent
            </button>
            {editProjectId && blocSuivant && suivant && (
              <button onClick={suivant} className="cs-btn">
                {`Suivant : ${blocSuivant.label}`}
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
              </button>
            )}
          </div>
          {!editProjectId && (
            <span className="text-[12.5px]" style={{ color: 'var(--cs-mist)' }}>
              Étape <b style={{ color: 'var(--cs-navy)' }}>{currentIndex + 1}</b> sur {blocs.length}
            </span>
          )}
          <button onClick={action.onClick} disabled={action.disabled} className={`cs-btn ${action.variante === 'enregistrer' ? 'cs-btn-gold' : 'cs-btn-primary'}`}>
            {action.labelLong ?? action.label}
            {action.variante === 'suivant' && (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
            )}
          </button>
        </div>
      </div>

      {/* Récap, à partir de 1 280 px (en dessous : ouvert depuis la barre du bas) */}
      <div className="hidden xl:block xl:sticky xl:top-6">
        <RecapSticky state={state} />
      </div>

      <BarreWizardMobile state={state} onPrecedent={precedent} avecPrecedent={!editProjectId} action={action} />
    </div>
  )
}