'use client'

import { useCallback, useId, useMemo, useState } from 'react'
import ActionsContact from './ActionsContact'
import ChampsPersonne from './ChampsPersonne'
import CriteresClient, { type PartieCriteres } from './CriteresClient'
import OrigineClient from './OrigineClient'
import { Puce, decritPar, styleErreur } from './champs'
import { AjoutPersonne, ChoixCharge, useCriteresEnregistres, usePersonneEnregistree } from './saisiesClient'
import { ErreurBloc, useBloc } from '@/components/suivi/blocs'
import { EnteteEditeur, OkDate, useEdition, useFermetureApresChoix } from '@/components/suivi/edition'
import { SaisieDate } from '@/components/ui/saisie-date'
import { Textarea } from '@/components/ui/textarea'
import type { Compte } from '@/lib/supabase/charge'
import {
  LIMITES_CLIENT, erreurDateSignature, erreurNomClient, erreursOrigine, messageErreurClient, modifierClient, origineDepuisClient,
  origineVersModification,
  type Client, type ModificationClient, type Personne, type SaisieOrigine,
} from '@/lib/supabase/clients'
import type { Partenaire } from '@/lib/supabase/partenaires'
import { LIBELLES_STATUT_CLIENT, LIBELLES_TYPE_CLIENT, STATUTS_CLIENT, TYPES_CLIENT, type StatutClient, type TypeClient } from '@/lib/data/suivi'
import type { Ville } from '@/lib/data/villes'
import { aujourdhuiParis } from '@/lib/utils/dates'

// Éditeurs des infos d'un client : la modification rapide de la liste (EditionClient.tsx) et la fiche
// (FicheClient.tsx) ouvrent les mêmes, dans une fenêtre ancrée, une feuille ou un panneau
// (components/suivi/edition.tsx). Chacun s'enregistre seul (useBloc) puis rend à la page ce qui est en base.
// Importer, ne jamais recopier.

/** Reporte à l'écran ce qui vient d'être enregistré. */
export type OnEnregistre = (m: Partial<Client>) => void

/** useBloc d'une info du client : écriture, puis report à l'écran. */
function useInfoClient<T extends ModificationClient & Partial<Client>>(client: Client, payload: T | null, onEnregistre: OnEnregistre, attendre = false) {
  const { inscrire } = useEdition()
  const enregistrer = useCallback(async (p: T) => {
    await modifierClient(client.id, p)
    onEnregistre(p)
  }, [client.id, onEnregistre])
  return useBloc(payload, enregistrer, inscrire, messageErreurClient, attendre)
}

export function EditeurNom({ client, onEnregistre }: { client: Client; onEnregistre: OnEnregistre }) {
  const id = useId()
  const [nom, setNom] = useState(client.nom)
  const erreurSaisie = erreurNomClient(nom)
  const payload = useMemo(() => (erreurSaisie ? null : { nom: nom.trim() }), [erreurSaisie, nom])
  const { statut, enregistrerMaintenant, erreur } = useInfoClient(client, payload, onEnregistre)
  return (
    <>
      <EnteteEditeur titre="Nom affiché" statut={statut} aCorriger={!!erreurSaisie} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-nom`} className="sr-only">Nom affiché du client</label>
      <input
        id={`${id}-nom`} value={nom} onChange={(e) => setNom(e.target.value)}
        maxLength={LIMITES_CLIENT.nom} autoComplete="off" className="cs-input"
        aria-invalid={erreurSaisie ? true : undefined} aria-describedby={decritPar(`${id}-nom`, erreurSaisie)} style={styleErreur(erreurSaisie)}
      />
      {erreurSaisie && <p id={`${id}-nom-erreur`} className="mt-1.5 text-[13px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

export function EditeurStatut({ client, statutAffiche, onEnregistre }: {
  client: Client
  /** Statut montré à l'écran : il diffère du statut saisi quand des opérations en cours le déduisent. */
  statutAffiche: string
  onEnregistre: OnEnregistre
}) {
  const [saisi, setSaisi] = useState<StatutClient>(client.statut)
  const [affiche] = useState(statutAffiche)
  const deduit = affiche !== client.statut
  const payload = useMemo(() => ({ statut: saisi }), [saisi])
  const { statut, enregistrerMaintenant, erreur } = useInfoClient(client, payload, onEnregistre)
  const fermerApresChoix = useFermetureApresChoix(saisi)
  return (
    <>
      <EnteteEditeur
        titre={deduit ? 'Statut saisi' : 'Statut'} statut={statut} onReessayer={enregistrerMaintenant}
        aide={deduit ? `Affiché : ${LIBELLES_STATUT_CLIENT[affiche as StatutClient] ?? affiche}, déduit de ses opérations. Le statut saisi reprend la main quand elles se terminent.` : undefined}
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Statut du client">
        {STATUTS_CLIENT.map((s) => (
          <Puce key={s} actif={saisi === s} onClick={() => { setSaisi(s); fermerApresChoix() }}>{LIBELLES_STATUT_CLIENT[s]}</Puce>
        ))}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

export function EditeurTypeClient({ client, onEnregistre }: { client: Client; onEnregistre: OnEnregistre }) {
  const [type, setType] = useState<TypeClient>(client.typeClient)
  const payload = useMemo(() => ({ typeClient: type }), [type])
  const { statut, enregistrerMaintenant, erreur } = useInfoClient(client, payload, onEnregistre)
  const fermerApresChoix = useFermetureApresChoix(type)
  return (
    <>
      <EnteteEditeur
        titre="Type de client" aide={type === 'interne' ? 'Interne : achats-reventes de Lucas, hors statistiques clients.' : undefined}
        statut={statut} onReessayer={enregistrerMaintenant}
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Type de client">
        {TYPES_CLIENT.map((t) => <Puce key={t} actif={type === t} onClick={() => { setType(t); fermerApresChoix() }}>{LIBELLES_TYPE_CLIENT[t]}</Puce>)}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

export function EditeurSignature({ client, onEnregistre }: { client: Client; onEnregistre: OnEnregistre }) {
  const id = useId()
  const [initiale] = useState(client.dateSignature ?? '')
  const [date, setDate] = useState(initiale)
  const [enCours, setEnCours] = useState(false)
  // Contrôlée si elle change : un client repris de Notion peut ne pas en avoir
  const erreurSaisie = erreurDateSignature(date, initiale, client.typeClient)
  const payload = useMemo(() => (erreurSaisie ? null : { dateSignature: date || null }), [erreurSaisie, date])
  const { statut, enregistrerMaintenant, erreur } = useInfoClient(client, payload, onEnregistre, enCours)
  return (
    <>
      <EnteteEditeur titre="Date de signature du contrat" statut={enCours ? 'idle' : statut} aCorriger={!!erreurSaisie} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-date`} className="sr-only">Date de signature du contrat</label>
      <OkDate><SaisieDate
        id={`${id}-date`} valeur={date} max={aujourdhuiParis()} onChange={setDate} onEnCours={setEnCours}
        aria-invalid={erreurSaisie ? true : undefined} aria-describedby={decritPar(`${id}-date`, erreurSaisie)} style={styleErreur(erreurSaisie)}
      /></OkDate>
      {erreurSaisie && <p id={`${id}-date-erreur`} className="mt-1.5 text-[13px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

// ─── Personnes ────────────────────────────────────────────────────────────────

const remplacer = (personnes: Personne[], id: string, colonnes: Partial<Personne>) => personnes.map((p) => (p.id === id ? { ...p, ...colonnes } : p))

/** Une personne du client ; `aide` : ce que la liste dit des autres. */
export function EditeurPersonne({ client, personne, aide, contact = true, onEnregistre }: {
  client: Client
  personne: Personne
  aide?: string
  /** Boutons d'appel et de mail sous la saisie (liste) ; la fiche les montre déjà. */
  contact?: boolean
  onEnregistre: OnEnregistre
}) {
  const { inscrire } = useEdition()
  const onEnregistree = useCallback((colonnes: Pick<Personne, 'prenom' | 'nom' | 'email' | 'telephone'>) =>
    onEnregistre({ personnes: remplacer(client.personnes, personne.id, colonnes) }), [client.personnes, personne.id, onEnregistre])
  const { saisie, setSaisie, aCorriger, valide, statut, enregistrerMaintenant, erreur } = usePersonneEnregistree(personne, inscrire, onEnregistree)
  return (
    <>
      <EnteteEditeur titre={personne.principale ? 'Personne principale' : 'Personne'} statut={statut} aCorriger={aCorriger} onReessayer={enregistrerMaintenant} aide={aide} />
      <ChampsPersonne id={`personne-rapide-${personne.id}`} valeur={saisie} onChange={setSaisie} />
      {contact && <div className="mt-3"><ActionsContact personne={valide} /></div>}
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

/** Ajout d'une personne : la fenêtre se ferme quand elle est créée. */
export function EditeurNouvellePersonne({ client, aide, onEnregistre }: { client: Client; aide?: string; onEnregistre: OnEnregistre }) {
  const { mode, fermer } = useEdition()
  const principale = !client.personnes.some((p) => p.principale)
  return (
    <>
      <EnteteEditeur titre={principale ? 'Personne principale' : 'Nouvelle personne'} aide={aide} />
      <AjoutPersonne
        clientId={client.id} principale={principale}
        onAjoutee={(p) => {
          onEnregistre({ personnes: principale ? [p, ...client.personnes] : [...client.personnes, p] })
          if (mode !== 'panneau') void fermer()
        }}
      />
    </>
  )
}

// ─── Chargé, critères, origine, notes ─────────────────────────────────────────

export function EditeurCharge({ client, moi, comptes, peutReattribuer, onEnregistre }: {
  client: Client
  moi: Compte | null
  comptes: Compte[]
  peutReattribuer: boolean
  onEnregistre: OnEnregistre
}) {
  const { toutEnregistrer } = useEdition()
  return (
    <>
      <EnteteEditeur titre="Chargé" />
      <ChoixCharge
        client={client} moi={moi} comptes={comptes} peutReattribuer={peutReattribuer}
        toutEnregistrer={toutEnregistrer} onReattribue={(chargeId) => onEnregistre({ chargeId })}
      />
    </>
  )
}

export function EditeurCriteres({ client, villes, parties, titre = parties ? 'Critères' : 'Critères de recherche', onEnregistre }: {
  client: Client
  villes: Ville[]
  parties?: PartieCriteres[]
  /** null : déjà donné par le panneau. */
  titre?: string | null
  onEnregistre: OnEnregistre
}) {
  const id = useId()
  const { inscrire } = useEdition()
  const { saisie, setSaisie, aCorriger, statut, enregistrerMaintenant, erreur } = useCriteresEnregistres(client, inscrire, onEnregistre)
  return (
    <>
      <EnteteEditeur titre={titre} statut={statut} aCorriger={aCorriger} onReessayer={enregistrerMaintenant} />
      <CriteresClient id={`criteres-${id}`} valeur={saisie} onChange={setSaisie} villes={villes} parties={parties} />
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

export function EditeurOrigine({ client, partenaires, onPartenaireCree, parrains, onEnregistre }: {
  client: Client
  partenaires: Partenaire[]
  onPartenaireCree: (p: Partenaire) => void
  /** Clients proposés comme parrain (tous sauf celui-ci). */
  parrains: { id: string; nom: string }[]
  onEnregistre: OnEnregistre
}) {
  const id = useId()
  const [saisie, setSaisie] = useState<SaisieOrigine>(() => origineDepuisClient(client))
  const aCorriger = Object.keys(erreursOrigine(saisie)).length > 0
  // « inconnue » (reprise de Notion) : rien ne part tant qu'une vraie origine n'est pas choisie
  const payload = useMemo(() => (aCorriger ? null : origineVersModification(saisie)), [aCorriger, saisie])
  const { statut, enregistrerMaintenant, erreur } = useInfoClient(client, payload, onEnregistre)
  return (
    <>
      <EnteteEditeur titre="Origine du client" statut={statut} aCorriger={aCorriger && saisie.origine !== 'inconnue'} onReessayer={enregistrerMaintenant} />
      <OrigineClient
        id={`origine-${id}`} valeur={saisie} onChange={setSaisie} forcerErreurs={aCorriger && saisie.origine !== 'inconnue'}
        partenaires={partenaires} onPartenaireCree={onPartenaireCree} parrains={parrains}
      />
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

export function EditeurNotes({ client, onEnregistre }: { client: Client; onEnregistre: OnEnregistre }) {
  const id = useId()
  const [notes, setNotes] = useState(client.notes ?? '')
  const payload = useMemo(() => ({ notes: notes.trim() || null }), [notes])
  const { statut, enregistrerMaintenant, erreur } = useInfoClient(client, payload, onEnregistre)
  return (
    <>
      <EnteteEditeur titre="Notes" aide="Visibles par toute l’équipe, jamais par le client." statut={statut} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-notes`} className="sr-only">Notes sur le client</label>
      <Textarea
        id={`${id}-notes`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={LIMITES_CLIENT.notes} minRows={5}
        placeholder="Situation, projet, points d’attention…" aria-describedby={`${id}-compteur`}
      />
      <p id={`${id}-compteur`} className="cs-hint mt-1.5 text-right tabular-nums">
        {notes.length.toLocaleString('fr-FR')} / {LIMITES_CLIENT.notes.toLocaleString('fr-FR')}
      </p>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}
