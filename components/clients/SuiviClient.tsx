'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FilePlusIcon, HousePlusIcon } from 'lucide-react'
import { Alerte, Champ, Section, Selecteur } from './champs'
import CarteOperation from '@/components/operations/CarteOperation'
import FilActivite from '@/components/operations/FilActivite'
import type { ContexteFil } from '@/lib/data/activites'
import type { StatutClient } from '@/lib/data/suivi'
import type { Ville } from '@/lib/data/villes'
import type { Compte } from '@/lib/supabase/charge'
import { modifierClient, type Client } from '@/lib/supabase/clients'
import type { Partenaire } from '@/lib/supabase/partenaires'
import {
  delierFiche, fichesRetenues, lierFiche, listerFichesClient, listerFil, listerMesFichesLibres, listerOperationsClient, messageErreurOperation,
  type Evenement, type FicheResume, type LigneTableau,
} from '@/lib/supabase/operations'
import { euros } from '@/lib/utils/format'

// Suivi d'un client (spécification v2, section 9, écran 5), au sprint 2 : ses
// opérations (« Nouvelle opération »), ses fiches (« Lier une de mes fiches »,
// « Nouvelle fiche pour ce client ») et son fil d'activité, qui montre tout
// (client_id est sur chaque ligne). Rattacher une première fiche à un client
// Libre propose, en un appui, de le passer en Sous proposition (section 3).

interface Donnees {
  operations: LigneTableau[]
  fiches: FicheResume[]
  mesFiches: FicheResume[]
  retenues: Set<string>
  fil: Evenement[]
}

export default function SuiviClient({ client, moi, comptes, villes, partenaires, peutModifier, onStatut, activiteCiblee = null }: {
  client: Client
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  peutModifier: boolean
  onStatut: (statut: StatutClient) => void
  /** Commentaire à montrer à l'arrivée (lien d'une notification). */
  activiteCiblee?: number | null
}) {
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [choix, setChoix] = useState('')
  const [versionFil, setVersionFil] = useState(0)
  const [proposerSousProposition, setProposerSousProposition] = useState(false)

  /** Lecture des opérations, fiches et fil du client (sans toucher à l'état). */
  const lire = useCallback(async (): Promise<Donnees> => {
    const [operations, fiches, mesFiches, retenues, fil] = await Promise.all([
      listerOperationsClient(client.id),
      listerFichesClient(client.id),
      moi?.actif ? listerMesFichesLibres(moi.id) : Promise.resolve([]),
      fichesRetenues(client.id),
      listerFil({ clientId: client.id }),
    ])
    return { operations, fiches, mesFiches, retenues, fil }
  }, [client.id, moi])

  useEffect(() => {
    let annule = false
    lire()
      .then((d) => { if (!annule) setDonnees(d) })
      .catch((err) => { if (!annule) setErreur(messageErreurOperation(err)) })
    return () => { annule = true }
  }, [lire])

  const ctx = useMemo<ContexteFil>(() => ({
    nomCompte: (id) => comptes.find((c) => c.id === id)?.nom ?? null,
    nomPartenaire: (id) => partenaires.find((p) => p.id === id)?.nom ?? null,
    nomVille: (id) => villes.find((v) => v.id === id)?.nom ?? null,
    nomFiche: (id) => donnees?.fiches.find((f) => f.id === id)?.nom ?? null,
    nomClient: (id) => (id === client.id ? client.nom : null),
  }), [comptes, partenaires, villes, donnees?.fiches, client.id, client.nom])
  const nomOperation = useCallback((id: string) => donnees?.operations.find((o) => o.id === id)?.adresse ?? null, [donnees?.operations])

  const agir = async (action: () => Promise<unknown>) => {
    setErreur(null)
    try {
      await action()
      setDonnees(await lire())
      setVersionFil((v) => v + 1)
      return true
    } catch (err) {
      setErreur(messageErreurOperation(err))
      return false
    }
  }

  const lier = async () => {
    const premiere = (donnees?.fiches.length ?? 0) === 0
    if (await agir(() => lierFiche(choix, client.id))) {
      setChoix('')
      if (premiere && client.statut === 'libre' && peutModifier) setProposerSousProposition(true)
    }
  }

  const auteur = (f: FicheResume) => comptes.find((c) => c.id === f.chargeId)?.nom ?? null

  return (
    <>
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

      <Section titre="Opérations" id="bloc-operations" description="Les biens achetés ou visés pour ce client.">
        {!donnees ? (
          <p className="cs-hint">Chargement…</p>
        ) : donnees.operations.length === 0 ? (
          <p className="cs-hint">Aucune opération pour l’instant.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {donnees.operations.map((o) => (
              <li key={o.id}><CarteOperation operation={o} comptes={comptes} avecEtape avecClient={false} /></li>
            ))}
          </ul>
        )}
        {peutModifier && (
          <Link href={`/operations/nouvelle?client=${client.id}`} className="cs-btn cs-btn-primary mt-4">
            <HousePlusIcon size={15} strokeWidth={2} aria-hidden="true" />
            Nouvelle opération
          </Link>
        )}
      </Section>

      <Section titre="Fiches" id="bloc-fiches" description="Les fiches d’analyse proposées à ce client, lisibles par toute l’équipe.">
        {proposerSousProposition && (
          <Alerte ton="succes" className="mb-4">
            <span className="flex flex-wrap items-center gap-3">
              Première fiche liée : passer le client en Sous proposition ?
              <button
                type="button" className="cs-btn"
                onClick={async () => {
                  if (await agir(() => modifierClient(client.id, { statut: 'sous_proposition' }))) {
                    onStatut('sous_proposition')
                    setProposerSousProposition(false)
                  }
                }}
              >
                Passer en Sous proposition
              </button>
              <button type="button" className="cs-link text-[12px]" onClick={() => setProposerSousProposition(false)}>Non merci</button>
            </span>
          </Alerte>
        )}
        {!donnees ? (
          <p className="cs-hint">Chargement…</p>
        ) : donnees.fiches.length === 0 ? (
          <p className="cs-hint">Aucune fiche liée à ce client.</p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--cs-line-soft)' }}>
            {donnees.fiches.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link href={`/projets/${f.id}`} className="cs-link text-[14px]">{f.nom}</Link>
                  <p className="cs-hint mt-0.5">
                    {[f.ville, f.prixAchat !== null ? euros(f.prixAchat) : null, auteur(f) ? `fiche de ${auteur(f)}${f.chargeId === moi?.id ? ' (vous)' : ''}` : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {donnees.retenues.has(f.id) ? (
                    <span className="cs-hint self-center">Retenue par une opération</span>
                  ) : peutModifier && (
                    <Link href={`/operations/nouvelle?fiche=${f.id}`} className="cs-btn">Créer l’opération</Link>
                  )}
                  {f.chargeId === moi?.id && !donnees.retenues.has(f.id) && (
                    <button type="button" className="cs-btn" onClick={() => void agir(() => delierFiche(f.id))}>Délier</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {donnees && donnees.mesFiches.length > 0 && (
          <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <Champ id="lier-fiche" label="Lier une de mes fiches">
              <Selecteur id="lier-fiche" valeur={choix} onChange={setChoix}>
                <option value="">Choisir…</option>
                {donnees.mesFiches.map((f) => <option key={f.id} value={f.id}>{f.nom}{f.ville ? `, ${f.ville}` : ''}</option>)}
              </Selecteur>
            </Champ>
            <button type="button" className="cs-btn" disabled={!choix} onClick={lier}>Lier</button>
          </div>
        )}
        {moi?.actif && (
          <Link href={`/projets/nouveau?client=${client.id}`} className="cs-btn mt-4">
            <FilePlusIcon size={15} strokeWidth={2} aria-hidden="true" />
            Nouvelle fiche pour ce client
          </Link>
        )}
      </Section>

      <Section titre="Fil d’activité" id="bloc-fil-client" description="Commentaires et notes d’appel, et tout ce qui s’est passé sur le client et ses opérations.">
        {donnees ? (
          <FilActivite
            filtre={{ clientId: client.id }} clientId={client.id} initial={donnees.fil} version={versionFil} ctx={ctx}
            nomOperation={nomOperation} comptes={comptes} moi={moi} activiteCiblee={activiteCiblee}
          />
        ) : (
          <p className="cs-hint">Chargement…</p>
        )}
      </Section>
    </>
  )
}
