'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronLeftIcon, PlusIcon, StarIcon, Trash2Icon } from 'lucide-react'
import ActionsContact from './ActionsContact'
import ChampsPersonne from './ChampsPersonne'
import CriteresClient from './CriteresClient'
import OrigineClient from './OrigineClient'
import PastilleStatut from './PastilleStatut'
import { Alerte, Champ, GroupePuces, Puce, Section, Selecteur, decritPar, styleErreur } from './champs'
import { Textarea } from '@/components/ui/textarea'
import { IndicateurEnregistrement, useEnregistrementAuto, type StatutEnregistrement } from '@/lib/hooks/enregistrementAuto'
import { peutEtreCharge, type Compte } from '@/lib/supabase/charge'
import type { Partenaire } from '@/lib/supabase/partenaires'
import {
  LIMITES_CLIENT, PERSONNE_VIDE, ajouterPersonne, changerPersonnePrincipale, criteresDepuisClient,
  criteresVersModification, erreurBudget, erreursOrigine, erreursPersonne, messageErreurClient, modifierClient,
  modifierPersonne, modifierVillesClient, nomPersonne, origineDepuisClient, origineVersModification,
  personneVersColonnes, peutModifierClient, peutReattribuerClient, retirerPersonne, saisieDepuisPersonne,
  sansChargeActif,
  type Client, type Personne, type SaisieCriteres, type SaisieOrigine, type SaisiePersonne,
} from '@/lib/supabase/clients'
import {
  DESCRIPTIONS_EXPLOITATION, LIBELLES_EXPLOITATION, LIBELLES_ORIGINE, LIBELLES_STATUT_CLIENT, LIBELLES_TYPE_CLIENT,
  STATUTS_CLIENT, TYPES_CLIENT, type StatutClient, type TypeClient,
} from '@/lib/data/suivi'
import type { Ville } from '@/lib/data/villes'
import { euros } from '@/lib/utils/format'
import { aujourdhuiParis, dateLongue } from '@/lib/utils/dates'
import { PAYS_PAR_DEFAUT, afficherTelephone } from '@/lib/utils/telephone'

// Fiche d'un client (spécification v2, section 9, écran 5), au sprint 1 :
// personnes, dossier (statut, type, date), chargé, critères, origine et notes.
// Chaque bloc s'enregistre seul, 0,8 s après la dernière frappe
// (useEnregistrementAuto), avec son état visible. Le chargé, la personne
// principale, l'ajout et le retrait d'une personne sont des actions explicites.
// Sans droit de modification (option 2), tout est en lecture. Les fiches
// proposées, opérations, tâches, documents et le fil arrivent aux sprints suivants.

type Inscrire = (vider: () => Promise<boolean>) => () => void

interface Props {
  clientInitial: Client
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  /** Clients proposés comme parrain (tous sauf celui-ci). */
  parrains: { id: string; nom: string }[]
  /** Arrivée depuis « Nouveau client » : message de confirmation. */
  cree: boolean
}

export default function FicheClient({ clientInitial, moi, comptes, villes, partenaires: partenairesInitiaux, parrains, cree }: Props) {
  const [client, setClient] = useState(clientInitial)
  const [partenaires, setPartenaires] = useState(partenairesInitiaux)
  const majClient = useCallback((m: Partial<Client>) => setClient((c) => ({ ...c, ...m })), [])

  // Enregistrements en attente de chaque bloc, vidés avant de changer de chargé
  // (sans quoi une modification partirait après la perte du droit de modifier)
  const vidages = useRef(new Set<() => Promise<boolean>>())
  const inscrire = useCallback<Inscrire>((vider) => {
    vidages.current.add(vider)
    return () => { vidages.current.delete(vider) }
  }, [])
  const toutEnregistrer = useCallback(
    async () => (await Promise.all([...vidages.current].map((vider) => vider()))).every(Boolean),
    [],
  )

  const peutModifier = peutModifierClient(client.chargeId, moi, comptes)
  const peutReattribuer = peutReattribuerClient(client.chargeId, moi, comptes)
  const lectureSeule = !peutModifier
  const charge = comptes.find((c) => c.id === client.chargeId) ?? null
  const sansCharge = sansChargeActif(client.chargeId, comptes)

  const ajouterPartenaire = (p: Partenaire) =>
    setPartenaires((liste) => [...liste, p].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })))

  return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 pt-8 pb-16">
      <Link href="/clients" className="cs-crumb mb-4">
        <ChevronLeftIcon size={14} strokeWidth={2} aria-hidden="true" />
        Clients
      </Link>

      <div className="min-w-0">
        <h1 className="cs-h1 [overflow-wrap:anywhere]">{client.nom}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]" style={{ color: 'var(--cs-mist)' }}>
          <PastilleStatut statut={client.statut} />
          <span>
            {sansCharge ? (
              <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>Sans chargé</span>
            ) : (
              <>Chargé : <span className="font-semibold" style={{ color: 'var(--cs-ink)' }}>{charge?.nom}{charge?.id === moi?.id ? ' (vous)' : ''}</span></>
            )}
          </span>
          {client.dateSignature && <span>Client depuis le {dateLongue(client.dateSignature)}</span>}
        </div>
      </div>

      <div className="mt-5 space-y-3 empty:hidden">
        {cree && (
          <Alerte ton="succes">
            Client créé. Critères, notes et autres personnes se complètent ici quand vous voulez : chaque bloc s’enregistre au fil de la saisie.
          </Alerte>
        )}
        {lectureSeule && (
          <Alerte ton="attention">
            {moi && !moi.actif
              ? 'Lecture seule : votre compte n’est pas activé.'
              : `Lecture seule : seuls ${charge ? `son chargé (${charge.nom})` : 'son chargé'}, les intervenants de ses opérations et les admins modifient ce client.`}
          </Alerte>
        )}
        {client.aCompleter && <BandeauACompleter client={client} lectureSeule={lectureSeule} onComplete={() => majClient({ aCompleter: false })} />}
      </div>

      <div className="mt-6 space-y-5">
        <BlocPersonnes client={client} lectureSeule={lectureSeule} inscrire={inscrire} />
        <BlocDossier client={client} lectureSeule={lectureSeule} inscrire={inscrire} onEnregistre={majClient} />
        <BlocCharge
          client={client} moi={moi} comptes={comptes} peutReattribuer={peutReattribuer}
          toutEnregistrer={toutEnregistrer} onReattribue={(chargeId) => majClient({ chargeId })}
        />
        <BlocCriteres client={client} villes={villes} lectureSeule={lectureSeule} inscrire={inscrire} />
        <BlocOrigine
          client={client} lectureSeule={lectureSeule} inscrire={inscrire}
          partenaires={partenaires} onPartenaireCree={ajouterPartenaire} parrains={parrains}
        />
        <BlocNotes client={client} lectureSeule={lectureSeule} inscrire={inscrire} />
      </div>
    </div>
  )
}

// ─── Enregistrement d'un bloc ─────────────────────────────────────────────────

/**
 * useEnregistrementAuto pour un bloc de la fiche : garde le message d'erreur
 * traduit de la dernière écriture, et inscrit le bloc pour qu'il soit vidé
 * avant un changement de chargé. `payload` null : saisie à corriger, rien ne part.
 */
function useBloc<T>(payload: T | null, enregistrer: (p: T) => Promise<void>, inscrire: Inscrire) {
  const [erreur, setErreur] = useState<string | null>(null)
  const enregistrerEtTraduire = useCallback(async (p: T) => {
    try {
      await enregistrer(p)
      setErreur(null)
    } catch (err) {
      setErreur(messageErreurClient(err))
      throw err
    }
  }, [enregistrer])
  const { statut, enregistrerMaintenant } = useEnregistrementAuto(payload, enregistrerEtTraduire)
  useEffect(() => inscrire(enregistrerMaintenant), [inscrire, enregistrerMaintenant])
  return { statut, enregistrerMaintenant, erreur }
}

/** État d'un bloc : à corriger (rien ne part), sinon celui de l'enregistrement automatique. */
function EtatBloc({ statut, aCorriger, lectureSeule, onReessayer }: {
  statut: StatutEnregistrement
  aCorriger: boolean
  lectureSeule: boolean
  onReessayer: () => void
}) {
  if (lectureSeule) return null
  if (aCorriger) return <span className="text-[12px] font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>À corriger, non enregistré</span>
  return <IndicateurEnregistrement statut={statut} onReessayer={onReessayer} />
}

function ErreurBloc({ statut, erreur }: { statut: StatutEnregistrement; erreur: string | null }) {
  if (statut !== 'error' || !erreur) return null
  return <Alerte ton="erreur" className="mt-4">{erreur}</Alerte>
}

/** Valeur en lecture seule : libellé et texte. */
function Lecture({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="cs-label">{libelle}</p>
      <div className="mt-1 text-[14px] font-medium [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{children}</div>
    </div>
  )
}

const Vide = ({ children = 'Non renseigné' }: { children?: ReactNode }) => (
  <span style={{ color: 'var(--cs-mist)' }}>{children}</span>
)

// ─── Personnes ────────────────────────────────────────────────────────────────

function BlocPersonnes({ client, lectureSeule, inscrire }: { client: Client; lectureSeule: boolean; inscrire: Inscrire }) {
  const [personnes, setPersonnes] = useState(client.personnes)
  const [ajout, setAjout] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const principale = personnes.find((p) => p.principale) ?? null
  const majPersonne = useCallback((id: string, colonnes: Partial<Personne>) =>
    setPersonnes((liste) => liste.map((p) => (p.id === id ? { ...p, ...colonnes } : p))), [])

  const definirPrincipale = async (id: string) => {
    setErreur(null)
    try {
      await changerPersonnePrincipale(id, principale?.id ?? null)
      setPersonnes((liste) => liste.map((p) => ({ ...p, principale: p.id === id })))
    } catch (err) {
      setErreur(messageErreurClient(err))
    }
  }

  const retirer = async (id: string) => {
    setErreur(null)
    try {
      await retirerPersonne(id)
      setPersonnes((liste) => liste.filter((p) => p.id !== id))
    } catch (err) {
      setErreur(messageErreurClient(err))
    }
  }

  return (
    <Section id="personnes" titre="Personnes" description={lectureSeule ? undefined : 'Chaque fiche de personne s’enregistre seule.'}>
      {erreur && <Alerte ton="erreur" className="mb-4">{erreur}</Alerte>}
      {personnes.length === 0 && !ajout && (
        <p className="cs-sub mb-4">Aucune personne enregistrée pour ce client.</p>
      )}
      <ul className="grid gap-3">
        {personnes.map((p) => (
          <li key={p.id}>
            <CartePersonne
              personne={p} lectureSeule={lectureSeule} inscrire={inscrire}
              onEnregistree={(colonnes) => majPersonne(p.id, colonnes)}
              onPrincipale={() => definirPrincipale(p.id)} onRetirer={() => retirer(p.id)}
            />
          </li>
        ))}
      </ul>
      {!lectureSeule && (
        ajout ? (
          <AjoutPersonne
            clientId={client.id} principale={!principale}
            onAjoutee={(p) => { setPersonnes((liste) => [...liste, p]); setAjout(false) }}
            onAnnuler={() => setAjout(false)}
          />
        ) : (
          <button type="button" onClick={() => setAjout(true)} className="cs-btn mt-3">
            <PlusIcon size={15} strokeWidth={2.2} aria-hidden="true" />
            Ajouter une personne
          </button>
        )
      )}
    </Section>
  )
}

function CartePersonne({ personne, lectureSeule, inscrire, onEnregistree, onPrincipale, onRetirer }: {
  personne: Personne
  lectureSeule: boolean
  inscrire: Inscrire
  /** Colonnes enregistrées, pour garder la liste à jour. */
  onEnregistree: (colonnes: Pick<Personne, 'prenom' | 'nom' | 'email' | 'telephone'>) => void
  onPrincipale: () => Promise<void>
  onRetirer: () => Promise<void>
}) {
  const [saisie, setSaisie] = useState<SaisiePersonne>(() => saisieDepuisPersonne(personne))
  const [confirmerRetrait, setConfirmerRetrait] = useState(false)
  const [action, setAction] = useState(false)
  const aCorriger = Object.keys(erreursPersonne(saisie)).length > 0
  // Valeurs normalisées : remettre un numéro en forme n'enregistre rien
  const payload = useMemo(() => (aCorriger ? null : personneVersColonnes(saisie)), [aCorriger, saisie])
  const enregistrer = useCallback(async (p: NonNullable<typeof payload>) => {
    // Numéro déjà au format international : le pays n'y change rien
    await modifierPersonne(personne.id, {
      prenom: p.prenom ?? '', nom: p.nom ?? '', telephone: p.telephone ?? '', pays: PAYS_PAR_DEFAUT, email: p.email ?? '',
    })
    onEnregistree(p)
  }, [personne.id, onEnregistree])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire)
  // Nom, appel, WhatsApp et mail : la saisie si elle est valide (elle part en base), sinon ce qui est enregistré
  const valide: Personne = payload ? { ...personne, ...payload } : personne
  const nom = nomPersonne(valide) || 'Personne sans nom'

  const lancer = async (f: () => Promise<void>) => {
    setAction(true)
    await f()
    setAction(false)
  }

  return (
    <div className="rounded-xl border border-[var(--cs-line-soft)] bg-[#FBFAF7] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-[14px] font-bold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{nom}</p>
          {personne.principale && (
            <span className="cs-pill" style={{ backgroundColor: 'var(--cs-gold-wash)', color: 'var(--cs-gold-deep)' }}>
              <StarIcon size={11} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
              Principale
            </span>
          )}
        </div>
        <EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={() => { void enregistrerMaintenant() }} />
      </div>

      <ActionsContact personne={valide} />

      {lectureSeule ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Lecture libelle="Téléphone">{valide.telephone ? afficherTelephone(valide.telephone) : <Vide />}</Lecture>
          <Lecture libelle="Mail">{valide.email ?? <Vide />}</Lecture>
        </div>
      ) : (
        <>
          <div className="mt-4">
            <ChampsPersonne id={`personne-${personne.id}`} valeur={saisie} onChange={setSaisie} />
          </div>
          <ErreurBloc statut={statut} erreur={erreur} />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {!personne.principale && (
              <button type="button" className="cs-btn" disabled={action} onClick={() => lancer(onPrincipale)}>
                <StarIcon size={14} strokeWidth={2} aria-hidden="true" />
                Définir comme principale
              </button>
            )}
            {confirmerRetrait ? (
              <span className="flex flex-wrap items-center gap-2" role="group" aria-label={`Retirer ${nom}`}>
                <span className="text-[13px] font-semibold" style={{ color: 'var(--cs-ink)' }}>Retirer {nom} ?</span>
                <button type="button" className="cs-btn cs-btn-danger-plein" disabled={action} onClick={() => lancer(onRetirer)}>
                  Oui, retirer
                </button>
                <button type="button" className="cs-btn" disabled={action} onClick={() => setConfirmerRetrait(false)}>Annuler</button>
              </span>
            ) : (
              <button type="button" className="cs-btn cs-btn-danger" onClick={() => setConfirmerRetrait(true)}>
                <Trash2Icon size={14} strokeWidth={2} aria-hidden="true" />
                Retirer
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function AjoutPersonne({ clientId, principale, onAjoutee, onAnnuler }: {
  clientId: string
  principale: boolean
  onAjoutee: (p: Personne) => void
  onAnnuler: () => void
}) {
  const [saisie, setSaisie] = useState<SaisiePersonne>(PERSONNE_VIDE)
  const [tentative, setTentative] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const ajouter = async () => {
    setTentative(true)
    if (Object.keys(erreursPersonne(saisie)).length > 0) return
    setEnvoi(true)
    setErreur(null)
    try {
      onAjoutee(await ajouterPersonne(clientId, saisie, principale))
    } catch (err) {
      setErreur(messageErreurClient(err))
      setEnvoi(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-[var(--cs-line)] p-4">
      <p className="cs-label mb-3">{principale ? 'Nouvelle personne (principale)' : 'Nouvelle personne'}</p>
      {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
      <ChampsPersonne id="personne-nouvelle" valeur={saisie} onChange={setSaisie} forcerErreurs={tentative} autoFocus />
      <div className="mt-4 flex gap-2">
        <button type="button" className="cs-btn cs-btn-gold" onClick={ajouter} disabled={envoi}>
          {envoi ? 'Ajout…' : 'Ajouter'}
        </button>
        <button type="button" className="cs-btn" onClick={onAnnuler} disabled={envoi}>Annuler</button>
      </div>
    </div>
  )
}

// ─── Dossier : nom, statut, type, date de signature ──────────────────────────

interface SaisieDossier { nom: string; statut: StatutClient; typeClient: TypeClient; dateSignature: string }

function BlocDossier({ client, lectureSeule, inscrire, onEnregistre }: {
  client: Client
  lectureSeule: boolean
  inscrire: Inscrire
  onEnregistre: (m: Partial<Client>) => void
}) {
  const [saisie, setSaisie] = useState<SaisieDossier>(() => ({
    nom: client.nom, statut: client.statut, typeClient: client.typeClient, dateSignature: client.dateSignature ?? '',
  }))
  const dateInitiale = client.dateSignature ?? ''
  const erreurs = useMemo(() => {
    const e: Partial<Record<'nom' | 'dateSignature', string>> = {}
    const nom = saisie.nom.trim()
    if (nom.length < LIMITES_CLIENT.nomMin || nom.length > LIMITES_CLIENT.nom) {
      e.nom = `De ${LIMITES_CLIENT.nomMin} à ${LIMITES_CLIENT.nom} caractères.`
    }
    // Contrôlée si elle change : un client repris de Notion peut ne pas en avoir
    if (saisie.dateSignature !== dateInitiale) {
      if (!saisie.dateSignature && saisie.typeClient !== 'interne') e.dateSignature = 'Obligatoire, sauf pour un client interne.'
      else if (saisie.dateSignature > aujourdhuiParis()) e.dateSignature = 'Pas dans le futur.'
    }
    return e
  }, [saisie, dateInitiale])
  const aCorriger = Object.keys(erreurs).length > 0
  const payload = useMemo(() => (aCorriger ? null : {
    nom: saisie.nom.trim(),
    statut: saisie.statut,
    typeClient: saisie.typeClient,
    dateSignature: saisie.dateSignature || null,
  }), [aCorriger, saisie])
  const enregistrer = useCallback(async (p: NonNullable<typeof payload>) => {
    await modifierClient(client.id, p)
    onEnregistre({ nom: p.nom, statut: p.statut, typeClient: p.typeClient, dateSignature: p.dateSignature })
  }, [client.id, onEnregistre])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire)

  return (
    <Section
      id="dossier" titre="Dossier"
      statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={() => { void enregistrerMaintenant() }} />}
    >
      {lectureSeule ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Lecture libelle="Nom affiché">{saisie.nom}</Lecture>
          <Lecture libelle="Statut"><PastilleStatut statut={saisie.statut} /></Lecture>
          <Lecture libelle="Type">{LIBELLES_TYPE_CLIENT[saisie.typeClient] ?? saisie.typeClient}</Lecture>
          <Lecture libelle="Date de signature">{saisie.dateSignature ? dateLongue(saisie.dateSignature) : <Vide />}</Lecture>
        </div>
      ) : (
        <div className="grid gap-5">
          <Champ id="dossier-nom" label="Nom affiché" erreur={erreurs.nom}>
            <input
              id="dossier-nom" value={saisie.nom} onChange={(e) => setSaisie({ ...saisie, nom: e.target.value })}
              maxLength={LIMITES_CLIENT.nom} autoComplete="off"
              aria-invalid={erreurs.nom ? true : undefined} aria-describedby={decritPar('dossier-nom', erreurs.nom)}
              style={styleErreur(erreurs.nom)} className="cs-input"
            />
          </Champ>
          <GroupePuces id="dossier-statut" legende="Statut" aide="Sous offre et Sous projet viendront des opérations en cours.">
            {STATUTS_CLIENT.map((s) => (
              <Puce key={s} actif={saisie.statut === s} onClick={() => setSaisie({ ...saisie, statut: s })}>
                {LIBELLES_STATUT_CLIENT[s]}
              </Puce>
            ))}
          </GroupePuces>
          <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
            <GroupePuces id="dossier-type" legende="Type" aide={saisie.typeClient === 'interne' ? 'Achats-reventes de Lucas, hors statistiques clients.' : null}>
              {TYPES_CLIENT.map((t) => (
                <Puce key={t} actif={saisie.typeClient === t} onClick={() => setSaisie({ ...saisie, typeClient: t })}>
                  {LIBELLES_TYPE_CLIENT[t]}
                </Puce>
              ))}
            </GroupePuces>
            <Champ id="dossier-date" label="Date de signature du contrat" erreur={erreurs.dateSignature}>
              <input
                id="dossier-date" type="date" value={saisie.dateSignature} max={aujourdhuiParis()}
                onChange={(e) => setSaisie({ ...saisie, dateSignature: e.target.value })}
                aria-invalid={erreurs.dateSignature ? true : undefined}
                aria-describedby={decritPar('dossier-date', erreurs.dateSignature)}
                style={styleErreur(erreurs.dateSignature)}
                className="cs-input text-left [&::-webkit-date-and-time-value]:text-left"
              />
            </Champ>
          </div>
        </div>
      )}
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

// ─── Chargé : M'attribuer, confier à un collègue ─────────────────────────────

function BlocCharge({ client, moi, comptes, peutReattribuer, toutEnregistrer, onReattribue }: {
  client: Client
  moi: Compte | null
  comptes: Compte[]
  peutReattribuer: boolean
  toutEnregistrer: () => Promise<boolean>
  onReattribue: (chargeId: string) => void
}) {
  const [choix, setChoix] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState<{ ton: 'succes' | 'erreur'; texte: string } | null>(null)
  const charge = comptes.find((c) => c.id === client.chargeId) ?? null
  const sansCharge = sansChargeActif(client.chargeId, comptes)
  const candidats = comptes.filter((c) => peutEtreCharge(c) && c.id !== client.chargeId)
  const choisi = comptes.find((c) => c.id === choix) ?? null
  const perdraLaMain = !!moi && !!choisi && !moi.admin && choisi.id !== moi.id

  const confier = async (compte: Compte) => {
    setEnvoi(true)
    setMessage(null)
    // Ce qui attend d'être enregistré part d'abord, tant que le droit de modifier est là
    if (!(await toutEnregistrer())) {
      setMessage({ ton: 'erreur', texte: 'Une modification n’a pas pu être enregistrée : réessayez-la avant de changer de chargé.' })
      setEnvoi(false)
      return
    }
    try {
      await modifierClient(client.id, { chargeId: compte.id })
      onReattribue(compte.id)
      setChoix('')
      setMessage({ ton: 'succes', texte: compte.id === moi?.id ? 'Ce client vous est attribué.' : `Client confié à ${compte.nom}.` })
    } catch (err) {
      setMessage({ ton: 'erreur', texte: messageErreurClient(err) })
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Section id="charge" titre="Chargé">
      <p className="text-[14px] font-medium" style={{ color: 'var(--cs-ink)' }}>
        {charge && !sansCharge
          ? <>{charge.nom}{charge.id === moi?.id ? ' (vous)' : ''}</>
          : charge
            ? <>Sans chargé actif : {charge.nom} n’a plus de compte actif. Le client est à attribuer.</>
            : <>Sans chargé : le client est à attribuer.</>}
      </p>

      {message && <Alerte ton={message.ton} className="mt-4">{message.texte}</Alerte>}

      {peutReattribuer && moi ? (
        <div className="mt-4 grid gap-4">
          {client.chargeId !== moi.id && (
            <button type="button" className="cs-btn cs-btn-primary w-fit" disabled={envoi} onClick={() => confier(moi)}>
              M’attribuer ce client
            </button>
          )}
          <div className="grid gap-1.5">
            <label htmlFor="charge-confier" className="cs-field-label">Confier à un collègue</label>
            <div className="flex flex-wrap gap-2">
              <div className="min-w-[200px] flex-[1_1_240px] sm:max-w-[340px]">
                <Selecteur
                  id="charge-confier" valeur={choix} onChange={setChoix}
                  aide={perdraLaMain ? 'aide' : null}
                >
                  <option value="">Choisir un collègue</option>
                  {candidats.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.id === moi.id ? ' (moi)' : ''}</option>)}
                </Selecteur>
              </div>
              <button type="button" className="cs-btn" disabled={!choisi || envoi} onClick={() => choisi && confier(choisi)}>
                {choisi ? `Confier à ${choisi.nom}` : 'Confier'}
              </button>
            </div>
            {perdraLaMain && (
              <p id="charge-confier-aide" className="cs-hint">Vous ne pourrez plus modifier ce client ensuite : seuls son chargé, les intervenants de ses opérations et les admins le peuvent.</p>
            )}
          </div>
        </div>
      ) : (
        <p className="cs-hint mt-2">
          {charge && !sansCharge
            ? `Seuls ${charge.nom} et les admins peuvent confier ce client à quelqu’un d’autre.`
            : 'Votre compte doit être actif pour attribuer ce client.'}
        </p>
      )}
    </Section>
  )
}

// ─── Critères ─────────────────────────────────────────────────────────────────

function BlocCriteres({ client, villes, lectureSeule, inscrire }: {
  client: Client
  villes: Ville[]
  lectureSeule: boolean
  inscrire: Inscrire
}) {
  const [saisie, setSaisie] = useState<SaisieCriteres>(() => criteresDepuisClient(client))
  // Villes du catalogue enregistrées : base du calcul des ajouts et retraits
  const villesEnregistrees = useRef(criteresDepuisClient(client).villeIds)
  const aCorriger = !!erreurBudget(saisie.budget)
  const payload = useMemo(
    () => (aCorriger ? null : { ...criteresVersModification(saisie), villeIds: saisie.villeIds }),
    [aCorriger, saisie],
  )
  const enregistrer = useCallback(async (p: NonNullable<typeof payload>) => {
    const { villeIds, ...colonnes } = p
    await modifierClient(client.id, colonnes)
    const avant = villesEnregistrees.current
    const retraits = avant.filter((v) => !villeIds.includes(v))
    const ajouts = villeIds.filter((v) => !avant.includes(v))
    await modifierVillesClient(client.id, ajouts, retraits)
    villesEnregistrees.current = villeIds
  }, [client.id])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire)

  const nomsVilles = villes.filter((v) => saisie.villeIds.includes(v.id)).map((v) => v.nom)

  return (
    <Section
      id="criteres" titre="Critères de recherche" description="Budget, exploitations et villes : ils servent à retrouver qui cherche un bien."
      statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={() => { void enregistrerMaintenant() }} />}
    >
      {lectureSeule ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Lecture libelle="Budget">{saisie.budget !== '' ? euros(saisie.budget) : <Vide />}</Lecture>
          <Lecture libelle="Exploitations">
            {saisie.exploitations.length
              ? saisie.exploitations.map((e) => `${LIBELLES_EXPLOITATION[e]} (${DESCRIPTIONS_EXPLOITATION[e]})`).join(', ')
              : <Vide />}
          </Lecture>
          <Lecture libelle="Villes">
            {[...nomsVilles, ...saisie.villesHorsCatalogue, ...(saisie.villeIndifferente ? ['peu importe'] : [])].join(', ') || <Vide />}
          </Lecture>
        </div>
      ) : (
        <CriteresClient id="criteres" valeur={saisie} onChange={setSaisie} villes={villes} />
      )}
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

// ─── Origine et apporteur ─────────────────────────────────────────────────────

function BlocOrigine({ client, lectureSeule, inscrire, partenaires, onPartenaireCree, parrains }: {
  client: Client
  lectureSeule: boolean
  inscrire: Inscrire
  partenaires: Partenaire[]
  onPartenaireCree: (p: Partenaire) => void
  parrains: { id: string; nom: string }[]
}) {
  const [saisie, setSaisie] = useState<SaisieOrigine>(() => origineDepuisClient(client))
  const aCorriger = Object.keys(erreursOrigine(saisie)).length > 0
  // « inconnue » (reprise de Notion) : rien ne part tant qu'une vraie origine n'est pas choisie
  const payload = useMemo(() => (aCorriger ? null : origineVersModification(saisie)), [aCorriger, saisie])
  const enregistrer = useCallback(async (p: NonNullable<typeof payload>) => {
    await modifierClient(client.id, p)
  }, [client.id])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire)

  const apporteur = saisie.origine === 'partenaire' ? partenaires.find((p) => p.id === saisie.apporteurPartenaireId) : undefined
  const parrain = saisie.origine === 'recommandation_client' ? parrains.find((p) => p.id === saisie.parrainClientId) : undefined

  return (
    <Section
      id="origine" titre="Origine"
      statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={() => { void enregistrerMaintenant() }} />}
    >
      {lectureSeule ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Lecture libelle="Origine">{saisie.origine ? LIBELLES_ORIGINE[saisie.origine] : <Vide />}</Lecture>
          {apporteur && <Lecture libelle="Partenaire apporteur">{apporteur.nom}</Lecture>}
          {parrain && (
            <Lecture libelle="Recommandé par">
              <Link href={`/clients/${parrain.id}`} className="cs-link">{parrain.nom}</Link>
            </Lecture>
          )}
          {saisie.originePrecision.trim() && <Lecture libelle="Précision">{saisie.originePrecision}</Lecture>}
        </div>
      ) : (
        <OrigineClient
          id="origine" valeur={saisie} onChange={setSaisie} forcerErreurs={aCorriger}
          partenaires={partenaires} onPartenaireCree={onPartenaireCree} parrains={parrains}
        />
      )}
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

// ─── Notes ────────────────────────────────────────────────────────────────────

function BlocNotes({ client, lectureSeule, inscrire }: { client: Client; lectureSeule: boolean; inscrire: Inscrire }) {
  const [notes, setNotes] = useState(client.notes ?? '')
  const payload = useMemo(() => ({ notes: notes.trim() || null }), [notes])
  const enregistrer = useCallback(async (p: { notes: string | null }) => {
    await modifierClient(client.id, p)
  }, [client.id])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire)

  return (
    <Section
      id="notes" titre="Notes" description={lectureSeule ? undefined : 'Visibles par toute l’équipe, jamais par le client.'}
      statut={<EtatBloc statut={statut} aCorriger={false} lectureSeule={lectureSeule} onReessayer={() => { void enregistrerMaintenant() }} />}
    >
      {lectureSeule ? (
        <p className="whitespace-pre-line text-[14px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: notes.trim() ? 'var(--cs-ink)' : 'var(--cs-mist)' }}>
          {notes.trim() || 'Aucune note.'}
        </p>
      ) : (
        <>
          <label htmlFor="notes-client" className="sr-only">Notes sur le client</label>
          <Textarea
            id="notes-client" value={notes} onChange={(e) => setNotes(e.target.value)}
            maxLength={LIMITES_CLIENT.notes} minRows={4}
            placeholder="Situation, projet, points d’attention…"
            aria-describedby="notes-client-compteur"
          />
          <p id="notes-client-compteur" className="cs-hint mt-1.5 text-right tabular-nums">
            {notes.length.toLocaleString('fr-FR')} / {LIMITES_CLIENT.notes.toLocaleString('fr-FR')}
          </p>
        </>
      )}
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

// ─── Client à compléter (reprise de Notion) ──────────────────────────────────

function BandeauACompleter({ client, lectureSeule, onComplete }: { client: Client; lectureSeule: boolean; onComplete: () => void }) {
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const marquer = async () => {
    setEnvoi(true)
    setErreur(null)
    try {
      await modifierClient(client.id, { aCompleter: false })
      onComplete()
    } catch (err) {
      setErreur(messageErreurClient(err))
      setEnvoi(false)
    }
  }
  return (
    <Alerte ton="attention">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>Dossier à compléter : repris de Notion sans fiche client. Vérifiez les personnes, l’origine et les critères.</span>
        {!lectureSeule && (
          <button type="button" className="cs-btn" disabled={envoi} onClick={marquer}>
            {envoi ? 'Enregistrement…' : 'Marquer comme complété'}
          </button>
        )}
      </div>
      {erreur && <p className="mt-2" style={{ color: 'var(--cs-neg)' }}>{erreur}</p>}
    </Alerte>
  )
}
