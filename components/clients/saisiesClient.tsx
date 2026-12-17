'use client'

import { useCallback, useId, useMemo, useRef, useState } from 'react'
import ChampsPersonne from './ChampsPersonne'
import { Alerte, Selecteur } from './champs'
import { useBloc, type Inscrire } from '@/components/suivi/blocs'
import { peutEtreCharge, type Compte } from '@/lib/supabase/charge'
import {
  PERSONNE_VIDE, ajouterPersonne, criteresDepuisClient, criteresVersModification, erreurBudget, erreursPersonne,
  messageErreurClient, modifierClient, modifierPersonne, modifierVillesClient, personneVersColonnes, sansChargeActif,
  saisieDepuisPersonne,
  type Client, type Personne, type SaisieCriteres, type SaisiePersonne,
} from '@/lib/supabase/clients'
import { PAYS_PAR_DEFAUT } from '@/lib/utils/telephone'

// Saisies d'un client partagées par sa fiche (FicheClient.tsx) et la modification
// rapide des listes (EditionClient.tsx) : mêmes écritures, mêmes contrôles, mêmes
// messages. Importer, ne jamais recopier.

// ─── Personne ─────────────────────────────────────────────────────────────────

/**
 * Saisie d'une personne enregistrée seule (useBloc) : la saisie, son état, et la
 * personne « valide » (la saisie si elle part en base, sinon ce qui est enregistré),
 * qui sert aux liens d'appel, de WhatsApp et de mail.
 */
export function usePersonneEnregistree(
  personne: Personne,
  inscrire: Inscrire,
  onEnregistree: (colonnes: Pick<Personne, 'prenom' | 'nom' | 'email' | 'telephone'>) => void,
) {
  const [saisie, setSaisie] = useState<SaisiePersonne>(() => saisieDepuisPersonne(personne))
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
  const bloc = useBloc(payload, enregistrer, inscrire, messageErreurClient)
  const valide: Personne = payload ? { ...personne, ...payload } : personne
  return { saisie, setSaisie, aCorriger, valide, ...bloc }
}

/** Ajout d'une personne (bouton « Ajouter » : une écriture, puis la personne rendue par la base). */
export function AjoutPersonne({ clientId, principale, onAjoutee, onAnnuler }: {
  clientId: string
  principale: boolean
  onAjoutee: (p: Personne) => void
  /** Sans lui, pas de bouton « Annuler » (modification rapide : la fenêtre se ferme d'elle-même). */
  onAnnuler?: () => void
}) {
  const id = useId()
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
    <div className="rounded-xl border border-[var(--cs-line)] p-4">
      <p className="cs-label mb-3">{principale ? 'Nouvelle personne (principale)' : 'Nouvelle personne'}</p>
      {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
      <ChampsPersonne id={`personne-nouvelle-${id}`} valeur={saisie} onChange={setSaisie} forcerErreurs={tentative} autoFocus />
      <div className="mt-4 flex gap-2">
        <button type="button" className="cs-btn cs-btn-gold" onClick={ajouter} disabled={envoi}>
          {envoi ? 'Ajout…' : 'Ajouter'}
        </button>
        {onAnnuler && <button type="button" className="cs-btn" onClick={onAnnuler} disabled={envoi}>Annuler</button>}
      </div>
    </div>
  )
}

// ─── Critères ─────────────────────────────────────────────────────────────────

/**
 * Critères de recherche enregistrés seuls : colonnes du client, puis villes du
 * catalogue retirées et ajoutées (client_villes). `onEnregistre` reçoit ce qui
 * vient de partir en base.
 */
export function useCriteresEnregistres(
  client: Client,
  inscrire: Inscrire,
  onEnregistre?: (m: Pick<Client, 'budget' | 'exploitations' | 'villeIndifferente' | 'villesHorsCatalogue' | 'villeIds'>) => void,
) {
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
    onEnregistre?.({
      budget: colonnes.budget ?? null,
      exploitations: colonnes.exploitations ?? [],
      villeIndifferente: !!colonnes.villeIndifferente,
      villesHorsCatalogue: colonnes.villesHorsCatalogue ?? [],
      villeIds,
    })
  }, [client.id, onEnregistre])
  const bloc = useBloc(payload, enregistrer, inscrire, messageErreurClient)
  return { saisie, setSaisie, aCorriger, ...bloc }
}

// ─── Chargé : M'attribuer, confier à un collègue ─────────────────────────────

/**
 * Chargé du client et réattribution. C'est une action explicite : ce qui attend
 * d'être enregistré part d'abord (`toutEnregistrer`), tant que le droit de
 * modifier est là.
 */
export function ChoixCharge({ client, moi, comptes, peutReattribuer, toutEnregistrer, onReattribue }: {
  client: Pick<Client, 'id' | 'chargeId'>
  moi: Compte | null
  comptes: Compte[]
  peutReattribuer: boolean
  toutEnregistrer: () => Promise<boolean>
  onReattribue: (chargeId: string) => void
}) {
  const id = useId()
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
    <>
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
            <label htmlFor={`${id}-confier`} className="cs-field-label">Confier à un collègue</label>
            <div className="flex flex-wrap gap-2">
              <div className="min-w-[200px] flex-[1_1_240px] sm:max-w-[340px]">
                <Selecteur
                  id={`${id}-confier`} valeur={choix} onChange={setChoix}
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
              <p id={`${id}-confier-aide`} className="cs-hint">Vous ne pourrez plus modifier ce client ensuite : seuls son chargé, les intervenants de ses opérations et les admins le peuvent.</p>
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
    </>
  )
}

// ─── Client à compléter (reprise de Notion) ──────────────────────────────────

export function BandeauACompleter({ client, lectureSeule, onComplete }: {
  client: Pick<Client, 'id'>
  lectureSeule: boolean
  onComplete: () => void
}) {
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
