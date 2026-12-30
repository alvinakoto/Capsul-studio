'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CheckIcon, ChevronDownIcon, LockIcon, RotateCcwIcon, XIcon } from 'lucide-react'
import { IconeDocument } from './icones'
import ZoneDepot from './ZoneDepot'
import { Alerte, Puce } from '@/components/clients/champs'
import { useSuiviActif } from '@/components/layout/suivi'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { TexteAjout } from '@/components/suivi/fiche'
import { CaseExpliquee } from '@/components/ui/case-expliquee'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { MessageFlottant } from '@/components/ui/message'
import {
  CATEGORIES_DOCUMENT, FORMATS_ACCEPTES, MOTS_CATEGORIE, QUI_VOIT_CONFIDENTIEL, categoriesProposees, estConfidentielle, libelleCategorie, nettoyerNom, semblePieceIdentite,
  type CategorieDocument, type DocumentRange,
} from '@/lib/data/documents'
import { FileEnvois, nomsEnvois, type Envoi } from '@/lib/hooks/envois'
import { EnvoiInterrompu, confirmerDocument, envoyerFichier, estEnvoiPerdu, garderFicheEnPdf, messageErreurDocument, prevenirDocuments } from '@/lib/supabase/documents'
import { ensureJpeg, estFichierImage } from '@/lib/utils/convertHeic'

// Ajouter des documents (v2, sprint 5, spécification section 5) : la même fenêtre partout, sur la fiche d'une opération, d'un
// client, une tâche qui attend un document, ou des fichiers déposés sur la page. Les fichiers partent dès qu'ils sont
// choisis ; le temps de dire ce qu'ils sont, ils sont souvent arrivés. Rien n'est au dossier avant « Ajouter », et la
// fenêtre peut être fermée à tout moment : un envoi abandonné s'efface de lui-même. Règles : lib/data/documents.ts,
// lib/hooks/envois.ts.

export interface AmorceDocuments {
  /** Où les ranger ; `nom`, sous le titre : « 51 rue de Venise · Maxime Jolivet ». */
  dossier: { clientId: string; operationId: string | null; nom: string }
  /** Fichiers déjà choisis (déposés sur la page) ; absents : le sélecteur de l'appareil s'ouvre. */
  fichiers?: File[]
  /** Type connu d'avance (« + Ajouter un devis »). */
  categorie?: CategorieDocument
  /** Tâche que ce document termine : la fenêtre propose de la cocher (`suffit` : d'office). */
  tache?: { titre: string; suffit: boolean; cocher: () => void }
  /** Noms déjà au dossier, pour signaler un doublon. */
  noms?: string[]
  /** Documents rangés : le mail en cours les joint. */
  onRanges?: (ranges: DocumentRange[]) => void
}

const Contexte = createContext<((a: AmorceDocuments) => void) | null>(null)

/** Ouvre la fenêtre « Ajouter des documents » ; null quand le compte ne peut pas en ajouter (suivi éteint, compte inactif). */
export const useAjoutDocuments = () => useContext(Contexte)

const ContexteFiche = createContext<((operationId: string) => void) | null>(null)
/** Garde en PDF la fiche d'analyse d'une opération, en arrière-plan : on peut changer de page. null : pas permis. */
export const useGarderFiche = () => useContext(ContexteFiche)

const DUREE_MESSAGE = 6000

export function AjoutDocumentsProvider({ children }: { children: React.ReactNode }) {
  const suivi = useSuiviActif()
  const { actif, id: moi } = useUtilisateur()
  const permis = suivi && actif === true
  const selecteur = useRef<HTMLInputElement | null>(null)
  const enAttente = useRef<AmorceDocuments | null>(null)
  const [ouverte, setOuverte] = useState<{ amorce: AmorceDocuments; file: FileEnvois } | null>(null)
  const courante = useRef<FileEnvois | null>(null)
  // Documents en train d'être rangés : ni Échap ni la croix, le temps de savoir s'ils le sont tous
  const occupee = useRef(false)
  const [message, setMessage] = useState<{ texte: string; erreur?: boolean; enCours?: boolean; reessayer?: () => void } | null>(null)

  const fichesEnCours = useRef(new Set<string>())
  const garderFiche = useCallback(async function garder(operationId: string) {
    if (fichesEnCours.current.has(operationId)) return   // double clic : une seule copie
    fichesEnCours.current.add(operationId)
    setMessage({ texte: 'Fiche d’analyse en cours d’enregistrement…', enCours: true })
    try {
      await garderFicheEnPdf(operationId)
      setMessage({ texte: 'Fiche d’analyse gardée en PDF, dans les documents.' })
    } catch (err) {
      setMessage({ texte: messageErreurDocument(err), erreur: true, reessayer: () => void garder(operationId) })
    } finally {
      fichesEnCours.current.delete(operationId)
    }
  }, [])

  const ouvrir = useCallback((a: AmorceDocuments) => {
    setMessage(null)
    if (!a.fichiers) {
      enAttente.current = a
      selecteur.current?.click()
      return
    }
    if (a.fichiers.length === 0) return
    // Fenêtre déjà ouverte : les fichiers s'ajoutent aux siens
    if (courante.current) return courante.current.ajouter(a.fichiers, a.categorie)
    const file = nouvelleFile(a.dossier)
    courante.current = file
    file.ajouter(a.fichiers, a.categorie)
    setOuverte({ amorce: a, file })
  }, [])
  const fermer = useCallback(() => {
    if (occupee.current) return
    courante.current?.arreter()
    courante.current = null
    setOuverte(null)
  }, [])
  const occuper = useCallback((o: boolean) => { occupee.current = o }, [])

  useEffect(() => {
    if (!message || message.enCours) return
    const minuterie = window.setTimeout(() => setMessage(null), message.erreur ? DUREE_MESSAGE * 2 : DUREE_MESSAGE)
    return () => window.clearTimeout(minuterie)
  }, [message])

  return (
    <Contexte.Provider value={permis ? ouvrir : null}>
      <ContexteFiche.Provider value={permis ? garderFiche : null}>{children}</ContexteFiche.Provider>
      {permis && (
        <>
          <input
            ref={selecteur} type="file" multiple accept={FORMATS_ACCEPTES} hidden aria-hidden="true" tabIndex={-1}
            onChange={(e) => {
              const fichiers = [...e.currentTarget.files ?? []]
              e.currentTarget.value = ''   // le même fichier peut être choisi de nouveau
              if (enAttente.current) ouvrir({ ...enAttente.current, fichiers })
            }}
          />
          <Feuille open={!!ouverte} onOpenChange={(o) => { if (!o) fermer() }}>
            {ouverte && (
              <Fenetre
                amorce={ouverte.amorce} file={ouverte.file} moi={moi} onAutres={() => ouvrir({ ...ouverte.amorce, fichiers: undefined })} onFermer={fermer} onOccupee={occuper}
                onRanges={(texte) => { fermer(); if (texte) setMessage({ texte }) }}
              />
            )}
          </Feuille>
          {ouverte && <ZoneDepot dossier={ouverte.amorce.dossier} place="documents" />}
        </>
      )}
      {message && (
        <MessageFlottant
          texte={message.texte} erreur={message.erreur}
          action={message.reessayer && <button type="button" onClick={message.reessayer} className="cs-cible shrink-0 font-semibold underline underline-offset-2">Réessayer</button>}
        />
      )}
    </Contexte.Provider>
  )
}

const nouvelleFile = (dossier: AmorceDocuments['dossier']) => new FileEnvois({
  identifiant: () => crypto.randomUUID(),
  estPhoto: estFichierImage,
  convertir: ensureJpeg,
  envoyer: (d, options) => envoyerFichier({ ...d, clientId: dossier.clientId, operationId: dossier.operationId }, options),
  estCoupure: (err) => err instanceof EnvoiInterrompu,
  messageErreur: messageErreurDocument,
  attendre: (ms) => new Promise((suite) => window.setTimeout(suite, ms)),
})

// ─── Fenêtre ──────────────────────────────────────────────────────────────────

const partant = (e: Envoi) => e.etat !== 'refuse'

function Fenetre({ amorce, file, moi, onAutres, onFermer, onOccupee, onRanges }: {
  amorce: AmorceDocuments
  file: FileEnvois
  moi: string | null
  /** Choisir d'autres fichiers. */
  onAutres: () => void
  onFermer: () => void
  /** Les documents se rangent : la fenêtre ne se ferme pas. */
  onOccupee: (o: boolean) => void
  /** Tout est au dossier : la fenêtre se ferme, ce message le confirme ; null : ce qui l'a ouverte le montre déjà. */
  onRanges: (message: string | null) => void
}) {
  const envois = useSyncExternalStore(file.abonner, file.lire, file.lire)
  const noms = useMemo(() => nomsEnvois(envois, amorce.noms ?? []), [envois, amorce.noms])
  const partants = envois.filter(partant)
  const sansType = partants.filter((e) => !e.categorie)
  const [manqueType, setManqueType] = useState(false)
  // « Ajouter » demandé : les documents se rangent dès que tous les fichiers sont arrivés
  const [demande, setDemande] = useState(false)
  const [rangement, setRangement] = useState(false)
  const [tacheFaite, setTacheFaite] = useState(amorce.tache?.suffit ?? false)
  /** Déjà au dossier, quand la fenêtre reste ouverte sur les autres. */
  const [ranges, setRanges] = useState({ nombre: 0, invisibles: 0 })
  // Fichiers refusés avant « Ajouter » : la personne les a vus. Refusé après (photo illisible, trouvée à la conversion), un
  // fichier garde la fenêtre ouverte : il ne disparaît pas sans un mot
  const vusRefuses = useRef<ReadonlySet<string>>(new Set())

  // Page rechargée ou fermée pendant l'envoi : le navigateur demande d'abord
  useEffect(() => {
    if (envois.length === 0) return
    const prevenir = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', prevenir)
    return () => window.removeEventListener('beforeunload', prevenir)
  }, [envois.length])
  useEffect(() => {
    const reprendre = () => file.reessayerTout()
    window.addEventListener('online', reprendre)
    return () => window.removeEventListener('online', reprendre)
  }, [file])

  const enEchec = partants.some((e) => e.etat === 'erreur')
  const prets = partants.length > 0 && partants.every((e) => e.etat === 'pret')
  // Envoi en échec, ou fichier déposé entre-temps, qui attend son type : « Ajouter » sera demandé de nouveau
  if (demande && !rangement && (enEchec || partants.length === 0 || sansType.length > 0)) {
    setDemande(false)
    setManqueType(sansType.length > 0)
  }

  const ranger = async () => {
    setRangement(true)
    onOccupee(true)
    const faits: DocumentRange[] = []
    const total = { ...ranges }
    for (const e of partants) {
      if (e.erreur) file.signaler(e.id, null)   // refusé tout à l'heure
      try {
        const [nom, categorie] = [nettoyerNom(noms.get(e.id) ?? e.fichier), e.categorie!]
        const lisible = await confirmerDocument(e.id, { nom, categorie, confidentiel: false })
        total.nombre++
        if (!lisible) total.invisibles++
        faits.push({
          lisible,
          document: {
            id: e.id, clientId: amorce.dossier.clientId, operationId: amorce.dossier.operationId, categorie, nom, mime: e.mime, taille: e.taille, confidentiel: estConfidentielle(categorie),
            ajoutePar: moi, creeLe: new Date().toISOString(), supprimeLe: null, supprimePar: null, emailId: null, ficheId: null,
          },
        })
      } catch (err) {
        file.signaler(e.id, messageErreurDocument(err), estEnvoiPerdu(err))
        if (err instanceof EnvoiInterrompu) break   // réseau perdu : les suivants attendront aussi
      }
    }
    onOccupee(false)
    prevenirDocuments()
    if (faits.length > 0) amorce.onRanges?.(faits)
    if (file.lire().every((e) => faits.some((f) => f.document.id === e.id) || vusRefuses.current.has(e.id))) {
      if (amorce.tache && tacheFaite) amorce.tache.cocher()
      return onRanges(amorce.onRanges && total.invisibles === 0 ? null : messageRanges(total))
    }
    // Refusé, ou déposé pendant l'enregistrement : il reste seul dans la fenêtre, avec la raison
    setRanges(total)
    faits.forEach((f) => file.retirer(f.document.id))
    setRangement(false)
    setDemande(false)
  }
  const lancer = useRef(ranger)
  useEffect(() => { lancer.current = ranger })
  const aRanger = demande && prets && !rangement
  useEffect(() => { if (aRanger) void lancer.current() }, [aRanger])

  const valider = () => {
    if (sansType.length > 0) {
      setManqueType(true)
      document.getElementById(`type-${sansType[0].id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    vusRefuses.current = new Set(envois.filter((e) => !partant(e)).map((e) => e.id))
    file.reessayerTout()   // un envoi en échec repart : « Ajouter » veut dire tous
    setDemande(true)
  }

  const n = partants.length
  const titre = n > 1 ? `Ajouter ${n} documents` : `Ajouter ${amorce.categorie ? MOTS_CATEGORIE[amorce.categorie].un : 'un document'}`
  const enCours = demande || rangement
  const part = partants.length > 0 ? partants.reduce((s, e) => s + e.part, 0) / partants.length : 0
  return (
    <FeuilleContenu
      titre={titre} description={amorce.dossier.nom} retenue
      pied={(
        <>
          <button type="button" className="cs-btn cs-btn-lg px-4" disabled={rangement} onClick={onFermer}>{n === 0 ? 'Fermer' : 'Annuler'}</button>
          <button type="button" className="cs-btn cs-btn-primary cs-btn-lg flex-1 px-5 sm:flex-none" disabled={enCours || n === 0} onClick={valider}>
            {rangement || (demande && prets) ? 'Enregistrement…' : demande ? `Envoi, ${pourcent(part)}` : n > 1 ? titre : 'Ajouter'}
          </button>
        </>
      )}
    >
      {ranges.nombre > 0 && (
        <p className="mb-3 flex items-start gap-1.5 text-[14px] font-semibold leading-snug" style={{ color: 'var(--cs-pos)' }} role="status">
          <CheckIcon size={15} strokeWidth={2.8} className="mt-[2.5px] shrink-0" aria-hidden="true" />
          {messageRanges(ranges)}
        </p>
      )}
      <ul className="divide-y divide-[var(--cs-line-soft)] border-y border-[var(--cs-line-soft)]" data-ajout-documents>
        {envois.map((e) => (
          <LigneEnvoi
            key={e.id} e={e} nom={noms.get(e.id) ?? e.fichier} operation={amorce.dossier.operationId !== null} fige={enCours} manque={manqueType && !e.categorie && partant(e)}
            doublon={partant(e) && !!amorce.noms?.some((x) => x.toLowerCase() === (noms.get(e.id) ?? '').toLowerCase())}
            autres={partant(e) && e.categorie ? sansType.length : 0}
            onCategorie={(c) => file.choisirCategorie([e.id], c)}
            onIdem={() => file.choisirCategorie(sansType.map((x) => x.id), e.categorie!)}
            onRetirer={() => { if (envois.length === 1) onFermer(); else file.retirer(e.id) }} onReessayer={() => file.reessayer(e.id)}
          />
        ))}
      </ul>
      <button type="button" className="cs-ajout mt-2.5 disabled:opacity-50" disabled={enCours} onClick={onAutres}><TexteAjout>Autre fichier</TexteAjout></button>
      {amorce.tache && (
        <CaseExpliquee className="mt-3" cochee={tacheFaite} titre="Marquer la tâche comme faite" libelle={`Marquer comme faite : ${amorce.tache.titre}`} desactivee={enCours} onChange={() => setTacheFaite((f) => !f)}>
          {amorce.tache.titre}
        </CaseExpliquee>
      )}
      <p className="sr-only" role="status">{prets ? 'Fichiers arrivés.' : enEchec ? 'Un envoi a échoué.' : ''}</p>
    </FeuilleContenu>
  )
}

const pourcent = (part: number) => `${Math.floor(part * 100)}\u00a0%`

function messageRanges({ nombre, invisibles }: { nombre: number; invisibles: number }): string {
  const ajoutes = nombre > 1 ? `${nombre} documents ajoutés.` : 'Document ajouté.'
  if (invisibles === 0) return ajoutes
  const quoi = invisibles === nombre ? (nombre > 1 ? 'Confidentiels, ils ne sont vus que par' : 'Confidentiel, il n’est vu que par') : `${invisibles} confidentiel${invisibles > 1 ? 's ne sont vus' : ' n’est vu'} que par`
  return `${ajoutes} ${quoi} ${QUI_VOIT_CONFIDENTIEL}.`
}

// ─── Un fichier ───────────────────────────────────────────────────────────────

function LigneEnvoi({ e, nom, operation, fige, manque, doublon, autres, onCategorie, onIdem, onRetirer, onReessayer }: {
  e: Envoi
  nom: string
  operation: boolean
  /** « Ajouter » demandé : plus rien ne change. */
  fige: boolean
  /** Le type manque, et « Ajouter » vient d'être demandé. */
  manque: boolean
  /** Un document du même nom est déjà au dossier. */
  doublon: boolean
  /** Autres fichiers encore sans type : « Idem pour les 4 autres ». */
  autres: number
  onCategorie: (c: CategorieDocument) => void
  onIdem: () => void
  onRetirer: () => void
  onReessayer: () => void
}) {
  const refuse = e.etat === 'refuse'
  const confidentiel = !refuse && estConfidentielle(e.categorie)
  // Type choisi ici, d'un appui : « Idem » n'est proposé qu'à ce fichier-là
  const [choisi, setChoisi] = useState(false)
  const choisir = (c: CategorieDocument) => { setChoisi(true); onCategorie(c) }
  return (
    <li className="flex gap-3 py-3.5">
      <IconeDocument mime={e.image ? 'image/jpeg' : null} nom={e.fichier} confidentiel={confidentiel} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <p className="min-w-0 flex-1 pt-px text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{nom}</p>
          <Etat e={e} />
          <button
            type="button" aria-label={`Retirer ${nom}`} title="Retirer" disabled={fige} onClick={onRetirer}
            className="cs-cible -mr-1 -mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)] disabled:opacity-0"
          >
            <XIcon size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        {e.etat === 'envoi' && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--cs-stone)]" role="progressbar" aria-label={`Envoi de ${nom}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(e.part * 100)}>
            <div className="h-full rounded-full bg-[var(--cs-gold)] transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${Math.max(e.part * 100, 3)}%` }} />
          </div>
        )}
        {e.erreur && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] font-medium leading-snug" style={{ color: 'var(--cs-neg)' }} role="alert">
            <span className="min-w-0 flex-[1_1_220px]">{e.erreur}</span>
            {e.etat === 'erreur' && (
              <button type="button" className="cs-btn !h-8 shrink-0" onClick={onReessayer}><RotateCcwIcon size={14} strokeWidth={2.2} aria-hidden="true" />Réessayer</button>
            )}
          </div>
        )}
        {!refuse && (
          <div id={`type-${e.id}`} className="mt-2">
            {e.categorie ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <PuceType valeur={e.categorie} libelle={`Type de ${nom}`} fige={fige} onChange={choisir} />
                {choisi && autres > 0 && !fige && (
                  <button type="button" className="cs-cible text-[13.5px] font-semibold text-[var(--cs-navy)] underline-offset-2 hover:underline" onClick={onIdem}>
                    {autres === 1 ? 'Idem pour l’autre' : `Idem pour les ${autres} autres`}
                  </button>
                )}
              </div>
            ) : (
              <div role="group" aria-label={`Quel document ? ${nom}`}>
                <p className="mb-2 text-[13.5px] font-semibold" style={{ color: manque ? 'var(--cs-neg)' : 'var(--cs-navy)' }}>{manque ? 'Choisissez d’abord ce que c’est.' : 'Quel document ?'}</p>
                <div className="flex flex-wrap gap-2">
                  {categoriesProposees({ operation, image: e.image }).map((c) => <Puce key={c} actif={false} onClick={() => choisir(c)}>{libelleCategorie(c)}</Puce>)}
                  <PuceType valeur={null} libelle={`Autre type pour ${nom}`} fige={fige} onChange={choisir} />
                </div>
              </div>
            )}
          </div>
        )}
        {confidentiel && (
          <p className="mt-2 flex items-start gap-1.5 text-[13px] font-medium leading-snug" style={{ color: 'var(--cs-gold-ink)' }}>
            <LockIcon size={13} strokeWidth={2.3} className="mt-[2.5px] shrink-0" aria-hidden="true" />
            <span>Confidentiel : vu par {QUI_VOIT_CONFIDENTIEL}</span>
          </p>
        )}
        {!refuse && semblePieceIdentite(e.fichier) && <Alerte ton="attention" className="mt-2.5">Une pièce d’identité ? Elles ne se gardent pas dans Studio : retirez-la, et transmettez-la directement au notaire ou à la banque.</Alerte>}
        {doublon && <p className="cs-hint mt-2">Un document du même nom est déjà au dossier.</p>}
      </div>
    </li>
  )
}

function Etat({ e }: { e: Envoi }) {
  const classe = 'flex shrink-0 items-center gap-1 whitespace-nowrap pt-0.5 text-[13px] font-medium tabular-nums'
  if (e.etat === 'pret') return <span className={classe} style={{ color: 'var(--cs-pos)' }}><CheckIcon size={14} strokeWidth={2.8} aria-hidden="true" />prêt</span>
  if (e.etat === 'envoi') return <span className={classe} style={{ color: 'var(--cs-mist)' }} aria-hidden="true">{pourcent(e.part)}</span>
  if (e.etat === 'attente') return <span className={classe} style={{ color: 'var(--cs-mist)' }}>en attente</span>
  return null
}

/** Le type choisi, ou « Autre » : une puce qui ouvre la liste de l'appareil, avec tous les types. */
function PuceType({ valeur, libelle, fige, onChange }: { valeur: CategorieDocument | null; libelle: string; fige: boolean; onChange: (c: CategorieDocument) => void }) {
  return (
    <span
      className={`relative inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors pointer-coarse:min-h-11 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--cs-navy)] ${
        valeur ? 'border-[var(--cs-navy)] bg-[var(--cs-navy)] text-white' : 'border-[var(--cs-line)] bg-white text-[var(--cs-ink)] hover:border-[var(--cs-mist)]'
      }`}
    >
      <span aria-hidden="true">{valeur ? libelleCategorie(valeur) : 'Autre'}</span>
      <ChevronDownIcon size={14} strokeWidth={2.3} aria-hidden="true" />
      <select
        aria-label={libelle} value={valeur ?? ''} disabled={fige} onChange={(ev) => onChange(ev.target.value as CategorieDocument)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-[16px] opacity-0 disabled:cursor-default"
      >
        {!valeur && <option value="" disabled>Choisir un type</option>}
        {CATEGORIES_DOCUMENT.map((c) => <option key={c} value={c}>{c === 'autre' ? 'Autre document' : libelleCategorie(c)}</option>)}
      </select>
    </span>
  )
}
