'use client'

import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRightIcon, BanknoteIcon, CirclePauseIcon, CircleXIcon, PlayIcon, RotateCcwIcon, UserPlusIcon } from 'lucide-react'
import ActionsRapides from './ActionsRapides'
import FilActivite from './FilActivite'
import { BlocBien, BlocDates, BlocFinancement, BlocLiens, BlocPrix, type Bareme } from './BlocsOperation'
import { BlocEquipe, BlocFiche, BlocPartenaires } from './EquipeOperation'
import { FeuilleAbandon, FeuilleEtape, FeuilleFinancement, FeuilleFinDossier, FeuilleRattachement } from './FeuillesOperation'
import { PastilleEtape, PastilleStatutOperation } from './PastilleEtape'
import { Alerte, Section } from '@/components/clients/champs'
import { useInscriptions } from '@/components/suivi/blocs'
import type { ContexteFil } from '@/lib/data/activites'
import { LIBELLES_ETAPE, LIBELLES_MOTIF_ABANDON, etapeSuivante, type Etape } from '@/lib/data/suivi'
import { libelleTypeBien } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import type { Compte } from '@/lib/supabase/charge'
import { listerNomsClients, modifierClient, type Client } from '@/lib/supabase/clients'
import type { Partenaire } from '@/lib/supabase/partenaires'
import {
  abandonner, ajouterIntervenant, ajouterPartenaireOperation, changerEtape, chargerOperation, financementObtenu,
  listerOperationsClient, messageErreurOperation, mettreEnStandby, modifierOperation, peutChangerReferent, peutModifierOperation,
  rejoindre, reprendre, retirerIntervenant, retirerPartenaireOperation, villeOperation,
  type ColonnesOperation, type Evenement, type FicheResume, type Operation, type OperationComplete,
} from '@/lib/supabase/operations'
import { LienRetour } from '@/components/layout/retour'
import { parmi, useEtatGarde } from '@/lib/hooks/etatGarde'

// Fiche d'une opération (spécification v2, section 9, écran 3) : en-tête avec
// l'étape, « Passer à : … », Standby et Abandonner ; boutons à un appui ;
// onglets Infos et Fil sur téléphone, deux colonnes à partir de 1 024 px.
// Les blocs d'informations s'enregistrent seuls ; les actions (étape, statut,
// équipe, fiche retenue) vident d'abord les blocs en attente, écrivent, puis
// relisent l'opération et le fil. Sans droit de modification : tout est en
// lecture, avec « Rejoindre l'opération pour la modifier ».

interface Props {
  initiale: OperationComplete
  client: Client
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  intervientSurLeClient: boolean
  fichesClient: FicheResume[]
  filInitial: Evenement[]
  bareme: Bareme | null
  /** Arrivée depuis « Nouvelle opération ». */
  creee: boolean
}

type FeuilleOuverte = 'etape' | 'financement' | 'abandon' | 'fin' | 'rattacher' | null

// Onglet Infos | Fil (téléphone), gardé pour l'onglet du navigateur (lib/hooks/etatGarde.ts)
const validerOngletMobile = parmi<'infos' | 'fil'>(['infos', 'fil'])

export default function FicheOperation({
  initiale, client: clientInitial, moi, comptes, villes, partenaires, intervientSurLeClient, fichesClient, filInitial, bareme, creee,
}: Props) {
  const [operation, setOperation] = useState<Operation>(initiale.operation)
  const [intervenants, setIntervenants] = useState(initiale.intervenants)
  const [partenairesOp, setPartenairesOp] = useState(initiale.partenaires)
  const [client, setClient] = useState(clientInitial)
  const [version, setVersion] = useState(0)
  const [versionFil, setVersionFil] = useState(0)
  const [erreur, setErreur] = useState<string | null>(null)
  const [feuille, setFeuille] = useState<FeuilleOuverte>(null)
  const [cible, setCible] = useState<Etape | null>(null)
  const [ongletMobile, setOngletMobile] = useEtatGarde<'infos' | 'fil'>('capsul.operation.onglet-mobile', 'infos', { portee: 'onglet', valider: validerOngletMobile })
  const [clientsRattachement, setClientsRattachement] = useState<{ id: string; nom: string }[] | null>(null)
  const { inscrire, toutEnregistrer } = useInscriptions()

  const moiIntervenant = !!moi && intervenants.some((i) => i.userId === moi.id)
  const peutModifier = peutModifierOperation(client.chargeId, moi, comptes, intervientSurLeClient || moiIntervenant)
  const lectureSeule = !peutModifier
  const referentModifiable = peutChangerReferent(operation.chargeId, moi, comptes, peutModifier)
  const ouverte = operation.statut === 'en_cours' || operation.statut === 'standby'
  const suivante = etapeSuivante(operation.etape)
  const ville = villeOperation(operation, villes)
  const referent = comptes.find((c) => c.id === operation.chargeId) ?? null

  const ctx = useMemo<ContexteFil>(() => ({
    nomCompte: (id) => comptes.find((c) => c.id === id)?.nom ?? null,
    nomPartenaire: (id) => partenaires.find((p) => p.id === id)?.nom ?? null,
    nomVille: (id) => villes.find((v) => v.id === id)?.nom ?? null,
    nomFiche: (id) => fichesClient.find((f) => f.id === id)?.nom ?? null,
    nomClient: (id) => (id === client.id ? client.nom : null),
  }), [comptes, partenaires, villes, fichesClient, client.id, client.nom])

  const onEnregistre = useCallback((m: Partial<Operation>) => {
    setOperation((o) => ({ ...o, ...m }))
    setVersionFil((v) => v + 1)
  }, [])

  const recharger = useCallback(async () => {
    const frais = await chargerOperation(operation.id)
    if (frais) {
      setOperation(frais.operation)
      setIntervenants(frais.intervenants)
      setPartenairesOp(frais.partenaires)
    }
    setVersion((v) => v + 1)
    setVersionFil((v) => v + 1)
  }, [operation.id])

  /** Action explicite : blocs vidés, écriture, relecture. Rend vrai si tout a réussi. */
  const agir = useCallback(async (action: () => Promise<unknown>): Promise<boolean> => {
    setErreur(null)
    if (!(await toutEnregistrer())) {
      setErreur('Une modification en attente n’a pas pu être enregistrée : corrigez-la ou réessayez avant cette action.')
      return false
    }
    try {
      await action()
      await recharger()
      return true
    } catch (err) {
      setErreur(messageErreurOperation(err))
      await recharger().catch(() => undefined)
      return false
    }
  }, [toutEnregistrer, recharger])

  /** Changement d'étape ; au passage en Terminée, la question de fin du dernier dossier du client. */
  const passerEtape = async (etape: Etape, complement: ColonnesOperation) => {
    const ok = await agir(() => changerEtape(operation.id, etape, complement))
    if (!ok) return false
    setFeuille(null)
    if (etape === 'terminee') {
      const autres = await listerOperationsClient(client.id).catch(() => [])
      if (!autres.some((o) => o.id !== operation.id && (o.statut === 'en_cours' || o.statut === 'standby'))) setFeuille('fin')
    }
    return true
  }

  const ouvrirEtape = (e: Etape | null) => { setCible(e); setFeuille('etape') }

  return (
    <div className="max-w-[1180px] mx-auto px-4 md:px-10 pt-8 pb-16">
      <LienRetour href="/operations" libelle="Opérations" />

      {/* En-tête */}
      <div className="min-w-0">
        <h1 className="cs-h1 [overflow-wrap:anywhere]">{operation.adresse}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]" style={{ color: 'var(--cs-mist)' }}>
          <PastilleEtape etape={operation.etape} />
          <PastilleStatutOperation statut={operation.statut} etape={operation.etape} />
          {operation.projetSupp && <span className="cs-pill" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)', border: '1px solid var(--cs-line)' }}>Projet supp.</span>}
          <Link href={`/clients/${client.id}`} className="font-semibold hover:underline" style={{ color: 'var(--cs-navy)' }}>{client.nom}</Link>
          {[ville, libelleTypeBien(operation.typeBien)].filter(Boolean).map((t) => <span key={t}>{t}</span>)}
          <span>
            Référent : {referent
              ? <span className="font-semibold" style={{ color: 'var(--cs-ink)' }}>{referent.nom}{referent.id === moi?.id ? ' (vous)' : ''}</span>
              : <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>aucun</span>}
          </span>
        </div>
        {operation.statut === 'abandonnee' && operation.motifAbandon && (
          <p className="cs-sub mt-1">Motif : {LIBELLES_MOTIF_ABANDON[operation.motifAbandon]}{operation.dateCloture ? `, le ${operation.dateCloture.split('-').reverse().join('/')}` : ''}</p>
        )}
      </div>

      {/* Actions d'étape et de statut */}
      {!lectureSeule && (
        <div className="mt-5 flex flex-wrap gap-2">
          {ouverte && suivante && (
            <button type="button" className="cs-btn cs-btn-primary" onClick={() => ouvrirEtape(suivante)}>
              Passer à : {LIBELLES_ETAPE[suivante]}
              <ArrowRightIcon size={15} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
          {ouverte && operation.etape === 'compromis' && !operation.dates.date_accord_pret && operation.financementMode !== 'comptant' && (
            <button type="button" className="cs-btn cs-btn-gold" onClick={() => setFeuille('financement')}>
              <BanknoteIcon size={15} strokeWidth={2} aria-hidden="true" />
              Financement obtenu
            </button>
          )}
          {ouverte && <button type="button" className="cs-btn" onClick={() => ouvrirEtape(null)}>Autre étape</button>}
          {operation.statut === 'en_cours' && (
            <button type="button" className="cs-btn" onClick={() => void agir(() => mettreEnStandby(operation.id))}>
              <CirclePauseIcon size={15} strokeWidth={2} aria-hidden="true" />
              Standby
            </button>
          )}
          {operation.statut === 'standby' && (
            <button type="button" className="cs-btn" onClick={() => void agir(() => reprendre(operation.id))}>
              <PlayIcon size={15} strokeWidth={2} aria-hidden="true" />
              Reprendre
            </button>
          )}
          {ouverte && (
            <button type="button" className="cs-btn" onClick={() => setFeuille('abandon')}>
              <CircleXIcon size={15} strokeWidth={2} aria-hidden="true" />
              Abandonner
            </button>
          )}
          {operation.statut === 'abandonnee' && (
            <button type="button" className="cs-btn" onClick={() => void agir(() => reprendre(operation.id))}>
              <RotateCcwIcon size={15} strokeWidth={2} aria-hidden="true" />
              Rouvrir
            </button>
          )}
          {operation.statut === 'terminee' && (
            <button type="button" className="cs-btn" onClick={() => ouvrirEtape(null)}>
              <RotateCcwIcon size={15} strokeWidth={2} aria-hidden="true" />
              Revenir à une étape
            </button>
          )}
          {moi?.admin && (
            <button
              type="button" className="cs-btn"
              onClick={() => {
                setFeuille('rattacher')
                if (!clientsRattachement) listerNomsClients().then(setClientsRattachement).catch((err) => setErreur(messageErreurOperation(err)))
              }}
            >
              Rattacher à un autre client
            </button>
          )}
        </div>
      )}

      <div className="mt-4">
        <ActionsRapides
          personnes={client.personnes}
          objet={[operation.adresse, ville].filter(Boolean).join(', ')}
          lienWhatsapp={operation.lienWhatsapp}
          lienCanva={operation.lienCanva}
          lien3d={operation.lien3d}
          ficheId={operation.ficheId}
        />
      </div>

      <div className="mt-5 space-y-3 empty:hidden">
        {creee && <Alerte ton="succes">Opération créée. Dates, montants et équipe se complètent ici : chaque bloc s’enregistre au fil de la saisie.</Alerte>}
        {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
        {lectureSeule && (
          <Alerte ton="attention">
            {moi && !moi.actif ? (
              'Lecture seule : votre compte n’est pas activé.'
            ) : (
              <span className="flex flex-wrap items-center gap-3">
                Lecture seule : le chargé du client, ses intervenants et les admins modifient cette opération.
                {moi && !moiIntervenant && (
                  <button type="button" className="cs-btn" onClick={() => void agir(() => rejoindre(operation.id, moi.id))}>
                    <UserPlusIcon size={15} strokeWidth={2} aria-hidden="true" />
                    Rejoindre l’opération pour la modifier
                  </button>
                )}
              </span>
            )}
          </Alerte>
        )}
        {operation.repriseNotion && <Alerte ton="attention">Opération reprise de Notion : son historique vient de l’ancienne base.</Alerte>}
      </div>

      {/* Onglets sur téléphone et tablette */}
      <div className="lg:hidden mt-6 flex gap-0.5 p-1 rounded-[11px] bg-white w-fit" style={{ border: '1px solid var(--cs-line)' }} role="tablist" aria-label="Contenu de l’opération">
        {(['infos', 'fil'] as const).map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            aria-selected={ongletMobile === o}
            onClick={() => setOngletMobile(o)}
            className="cs-cible rounded-lg px-4 py-1.5 text-[13px] font-semibold"
            style={{ backgroundColor: ongletMobile === o ? 'var(--cs-navy)' : 'transparent', color: ongletMobile === o ? '#fff' : 'var(--cs-mist)' }}
          >
            {o === 'infos' ? 'Infos' : 'Fil'}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className={`space-y-5 ${ongletMobile === 'infos' ? '' : 'hidden lg:block'}`} key={version}>
          <BlocBien operation={operation} lectureSeule={lectureSeule} inscrire={inscrire} onEnregistre={onEnregistre} villes={villes} />
          <BlocEquipe
            operation={operation} intervenants={intervenants} moi={moi} comptes={comptes} peutModifier={peutModifier}
            peutChangerReferent={referentModifiable} agir={agir}
            onChangerReferent={(chargeId) => modifierOperation(operation.id, { charge_id: chargeId })}
            onRejoindre={() => (moi ? rejoindre(operation.id, moi.id) : Promise.resolve())}
            onAjouter={(userId, role) => ajouterIntervenant(operation.id, userId, role)}
            onRetirer={(userId) => retirerIntervenant(operation.id, userId)}
          />
          <BlocDates operation={operation} lectureSeule={lectureSeule} inscrire={inscrire} onEnregistre={onEnregistre} />
          <BlocPrix operation={operation} lectureSeule={lectureSeule} inscrire={inscrire} onEnregistre={onEnregistre} />
          <BlocFinancement operation={operation} lectureSeule={lectureSeule} inscrire={inscrire} onEnregistre={onEnregistre} bareme={bareme} />
          <BlocPartenaires
            partenairesOperation={partenairesOp} partenaires={partenaires} peutModifier={peutModifier} agir={agir}
            onAjouter={(partenaireId, role) => ajouterPartenaireOperation(operation.id, partenaireId, role)}
            onRetirer={(partenaireId, role) => retirerPartenaireOperation(operation.id, partenaireId, role)}
          />
          <BlocFiche
            operation={operation} fichesClient={fichesClient} comptes={comptes} peutModifier={peutModifier} agir={agir}
            onRetenir={(ficheId) => modifierOperation(operation.id, { fiche_id: ficheId })}
          />
          <BlocLiens operation={operation} lectureSeule={lectureSeule} inscrire={inscrire} onEnregistre={onEnregistre} />
        </div>

        <div className={ongletMobile === 'fil' ? '' : 'hidden lg:block'}>
          <Section titre="Fil d’activité" id="bloc-fil">
            <FilActivite filtre={{ operationId: operation.id }} initial={filInitial} version={versionFil} ctx={ctx} />
          </Section>
        </div>
      </div>

      <FeuilleEtape
        ouverte={feuille === 'etape'} onOuverte={(o) => setFeuille(o ? 'etape' : null)} operation={operation} cibleInitiale={cible}
        onValider={passerEtape}
      />
      <FeuilleFinancement
        key={`financement-${version}`}
        ouverte={feuille === 'financement'} onOuverte={(o) => setFeuille(o ? 'financement' : null)} operation={operation}
        onValider={async (date, montant) => {
          const ok = await agir(() => financementObtenu(operation.id, date, montant))
          if (ok) setFeuille(null)
          return ok
        }}
      />
      <FeuilleAbandon
        key={`abandon-${version}`}
        ouverte={feuille === 'abandon'} onOuverte={(o) => setFeuille(o ? 'abandon' : null)}
        onValider={async (motif) => {
          const ok = await agir(() => abandonner(operation.id, motif))
          if (ok) setFeuille(null)
          return ok
        }}
      />
      <FeuilleRattachement
        key={`rattacher-${version}`}
        ouverte={feuille === 'rattacher'} onOuverte={(o) => setFeuille(o ? 'rattacher' : null)}
        clients={clientsRattachement} clientActuel={client.id} ficheRetenue={!!operation.ficheId}
        onValider={async (clientId) => {
          const ok = await agir(async () => {
            if (operation.ficheId) await modifierOperation(operation.id, { fiche_id: null })
            await modifierOperation(operation.id, { client_id: clientId })
          })
          // Client, fiches et droits changent avec lui : la page se relit entièrement
          if (ok) window.location.assign(`/operations/${operation.id}`)
          return ok
        }}
      />
      <FeuilleFinDossier
        ouverte={feuille === 'fin'} onOuverte={(o) => setFeuille(o ? 'fin' : null)} nomClient={client.nom}
        onChoisir={async (statut) => {
          try {
            await modifierClient(client.id, { statut })
            setClient((c) => ({ ...c, statut }))
            setFeuille(null)
            setVersionFil((v) => v + 1)
            return true
          } catch (err) {
            setErreur(messageErreurOperation(err))
            setFeuille(null)
            return false
          }
        }}
      />
    </div>
  )
}
