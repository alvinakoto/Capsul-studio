'use client'

import { useState } from 'react'
import Link from 'next/link'
import { UserPlusIcon, XIcon } from 'lucide-react'
import { Champ, Section, Selecteur } from '@/components/clients/champs'
import { Vide } from '@/components/suivi/blocs'
import { peutEtreCharge, type Compte } from '@/lib/supabase/charge'
import type { Partenaire } from '@/lib/supabase/partenaires'
import type { FicheResume, Intervenant, Operation, PartenaireOperation } from '@/lib/supabase/operations'
import {
  LIBELLES_ROLE_INTERVENANT, LIBELLES_ROLE_PARTENAIRE, ROLES_INTERVENANT, ROLES_INTERVENANT_SAISIS, ROLES_PARTENAIRE_OPERATION,
  type RoleIntervenant, type RolePartenaireOperation,
} from '@/lib/data/suivi'
import { euros } from '@/lib/utils/format'

// Équipe d'une opération : référent, intervenants (« Rejoindre », « Ajouter »),
// partenaires et fiche retenue. Ce sont des actions explicites : la page vide
// d'abord les blocs en attente, écrit, puis relit l'opération et le fil (`agir`).

type Agir = (action: () => Promise<unknown>) => Promise<boolean>

/** Petit bouton de retrait, à côté d'une ligne. */
function BoutonRetirer({ libelle, onClick }: { libelle: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={libelle}
      className="cs-cible flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--cs-ivory)]"
      style={{ color: 'var(--cs-mist)' }}
    >
      <XIcon size={15} strokeWidth={2} aria-hidden="true" />
    </button>
  )
}

// ─── Référent et intervenants ─────────────────────────────────────────────────

export function BlocEquipe({ operation, intervenants, moi, comptes, peutModifier, peutChangerReferent, agir, onChangerReferent, onRejoindre, onAjouter, onRetirer }: {
  operation: Operation
  intervenants: Intervenant[]
  moi: Compte | null
  comptes: Compte[]
  peutModifier: boolean
  peutChangerReferent: boolean
  agir: Agir
  onChangerReferent: (chargeId: string) => Promise<unknown>
  onRejoindre: () => Promise<unknown>
  onAjouter: (userId: string, role: Exclude<RoleIntervenant, 'charge'>) => Promise<unknown>
  onRetirer: (userId: string) => Promise<unknown>
}) {
  const [nouveauReferent, setNouveauReferent] = useState('')
  const [ajoutCompte, setAjoutCompte] = useState('')
  const [ajoutRole, setAjoutRole] = useState<Exclude<RoleIntervenant, 'charge'>>('suivi')
  const nom = (id: string) => comptes.find((c) => c.id === id)?.nom ?? 'Un ancien compte'
  const tries = [...intervenants].sort((a, b) =>
    ROLES_INTERVENANT.indexOf(a.role) - ROLES_INTERVENANT.indexOf(b.role) || nom(a.userId).localeCompare(nom(b.userId), 'fr'))
  const moiIntervenant = !!moi && intervenants.some((i) => i.userId === moi.id)
  const candidatsReferent = comptes.filter((c) => peutEtreCharge(c) && c.id !== operation.chargeId)
  const candidatsAjout = comptes.filter((c) => c.actif && !intervenants.some((i) => i.userId === c.id))

  return (
    <Section titre="Équipe" id="bloc-equipe" description="Le référent est toujours intervenant ; la déco rejoint d’office une opération locative ou RP.">
      <ul className="divide-y" style={{ borderColor: 'var(--cs-line-soft)' }}>
        {tries.map((i) => {
          const estMoi = i.userId === moi?.id
          const retirable = i.role !== 'charge' && (estMoi || peutModifier)
          return (
            <li key={i.userId} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>
                  {nom(i.userId)}{estMoi ? ' (vous)' : ''}
                </p>
                <p className="cs-hint">{LIBELLES_ROLE_INTERVENANT[i.role]}</p>
              </div>
              {retirable && (
                <BoutonRetirer
                  libelle={estMoi ? 'Quitter l’opération' : `Retirer ${nom(i.userId)} de l’opération`}
                  onClick={() => void agir(() => onRetirer(i.userId))}
                />
              )}
            </li>
          )
        })}
        {operation.intervenantsHistoriques.length > 0 && (
          <li className="py-2.5">
            <p className="cs-hint">Anciens collaborateurs (Notion) : {operation.intervenantsHistoriques.join(', ')}</p>
          </li>
        )}
      </ul>

      {moi?.actif && !moiIntervenant && (
        <button type="button" className="cs-btn mt-3" onClick={() => void agir(onRejoindre)}>
          <UserPlusIcon size={15} strokeWidth={2} aria-hidden="true" />
          Rejoindre l’opération
        </button>
      )}

      {peutChangerReferent && candidatsReferent.length > 0 && (
        <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Champ id="op-referent" label={operation.chargeId ? 'Confier à un autre référent' : 'Désigner le référent'}>
            <Selecteur id="op-referent" valeur={nouveauReferent} onChange={setNouveauReferent}>
              <option value="">Choisir…</option>
              {candidatsReferent.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.id === moi?.id ? ' (vous)' : ''}</option>)}
            </Selecteur>
          </Champ>
          <button
            type="button" className="cs-btn" disabled={!nouveauReferent}
            onClick={async () => { if (await agir(() => onChangerReferent(nouveauReferent))) setNouveauReferent('') }}
          >
            {operation.chargeId ? 'Confier' : 'Désigner'}
          </button>
        </div>
      )}

      {peutModifier && candidatsAjout.length > 0 && (
        <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-end">
          <Champ id="op-ajout-compte" label="Ajouter un intervenant">
            <Selecteur id="op-ajout-compte" valeur={ajoutCompte} onChange={setAjoutCompte}>
              <option value="">Choisir…</option>
              {candidatsAjout.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </Selecteur>
          </Champ>
          <Champ id="op-ajout-role" label="Rôle">
            <Selecteur id="op-ajout-role" valeur={ajoutRole} onChange={(v) => setAjoutRole(v as Exclude<RoleIntervenant, 'charge'>)}>
              {ROLES_INTERVENANT_SAISIS.map((r) => <option key={r} value={r}>{LIBELLES_ROLE_INTERVENANT[r]}</option>)}
            </Selecteur>
          </Champ>
          <button
            type="button" className="cs-btn" disabled={!ajoutCompte}
            onClick={async () => { if (await agir(() => onAjouter(ajoutCompte, ajoutRole))) setAjoutCompte('') }}
          >
            Ajouter
          </button>
        </div>
      )}
    </Section>
  )
}

// ─── Partenaires ──────────────────────────────────────────────────────────────

export function BlocPartenaires({ partenairesOperation, partenaires, peutModifier, agir, onAjouter, onRetirer }: {
  partenairesOperation: PartenaireOperation[]
  partenaires: Partenaire[]
  peutModifier: boolean
  agir: Agir
  onAjouter: (partenaireId: string, role: RolePartenaireOperation) => Promise<unknown>
  onRetirer: (partenaireId: string, role: RolePartenaireOperation) => Promise<unknown>
}) {
  const [ajout, setAjout] = useState('')
  const [role, setRole] = useState<RolePartenaireOperation>('courtier')
  const nom = (id: string) => partenaires.find((p) => p.id === id)?.nom ?? 'Un partenaire'
  const actifs = partenaires.filter((p) => p.actif)

  return (
    <Section titre="Partenaires" id="bloc-partenaires" description="Courtier, assurance emprunteur, entreprise de travaux…">
      {partenairesOperation.length === 0 ? (
        <p className="cs-hint">Aucun partenaire sur cette opération.</p>
      ) : (
        <ul className="divide-y" style={{ borderColor: 'var(--cs-line-soft)' }}>
          {partenairesOperation.map((p) => (
            <li key={`${p.partenaireId}:${p.role}`} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{nom(p.partenaireId)}</p>
                <p className="cs-hint">{LIBELLES_ROLE_PARTENAIRE[p.role]}</p>
              </div>
              {peutModifier && (
                <BoutonRetirer libelle={`Retirer ${nom(p.partenaireId)} (${LIBELLES_ROLE_PARTENAIRE[p.role]})`} onClick={() => void agir(() => onRetirer(p.partenaireId, p.role))} />
              )}
            </li>
          ))}
        </ul>
      )}
      {peutModifier && actifs.length > 0 && (
        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_190px_auto] sm:items-end">
          <Champ id="op-partenaire" label="Ajouter un partenaire">
            <Selecteur id="op-partenaire" valeur={ajout} onChange={setAjout}>
              <option value="">Choisir…</option>
              {actifs.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
            </Selecteur>
          </Champ>
          <Champ id="op-partenaire-role" label="Rôle">
            <Selecteur id="op-partenaire-role" valeur={role} onChange={(v) => setRole(v as RolePartenaireOperation)}>
              {ROLES_PARTENAIRE_OPERATION.map((r) => <option key={r} value={r}>{LIBELLES_ROLE_PARTENAIRE[r]}</option>)}
            </Selecteur>
          </Champ>
          <button type="button" className="cs-btn" disabled={!ajout} onClick={async () => { if (await agir(() => onAjouter(ajout, role))) setAjout('') }}>
            Ajouter
          </button>
        </div>
      )}
      {peutModifier && actifs.length === 0 && <p className="cs-hint mt-3">Aucun partenaire enregistré : ils se créent depuis la fiche d’un client (origine).</p>}
    </Section>
  )
}

// ─── Fiche retenue ────────────────────────────────────────────────────────────

export function BlocFiche({ operation, fichesClient, comptes, peutModifier, agir, onRetenir }: {
  operation: Operation
  fichesClient: FicheResume[]
  comptes: Compte[]
  peutModifier: boolean
  agir: Agir
  onRetenir: (ficheId: string | null) => Promise<unknown>
}) {
  const [choix, setChoix] = useState('')
  const retenue = fichesClient.find((f) => f.id === operation.ficheId) ?? null
  const autres = fichesClient.filter((f) => f.id !== operation.ficheId)
  const auteur = (f: FicheResume) => comptes.find((c) => c.id === f.chargeId)?.nom ?? null

  return (
    <Section titre="Fiche retenue" id="bloc-fiche" description="La fiche d’analyse rattachée au client qui a mené à cette opération.">
      {operation.ficheId ? (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/projets/${operation.ficheId}`} className="cs-link text-[14px]">{retenue?.nom ?? 'Ouvrir la fiche'}</Link>
            {retenue && (
              <p className="cs-hint mt-0.5">
                {[retenue.ville, retenue.prixAchat !== null ? euros(retenue.prixAchat) : null, auteur(retenue) ? `fiche de ${auteur(retenue)}` : null].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {peutModifier && <button type="button" className="cs-btn shrink-0" onClick={() => void agir(() => onRetenir(null))}>Ne plus retenir</button>}
        </div>
      ) : (
        <p><Vide>Aucune fiche retenue.</Vide></p>
      )}
      {peutModifier && autres.length > 0 && (
        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Champ id="op-fiche" label={operation.ficheId ? 'Retenir une autre fiche du client' : 'Retenir une fiche du client'}>
            <Selecteur id="op-fiche" valeur={choix} onChange={setChoix}>
              <option value="">Choisir…</option>
              {autres.map((f) => <option key={f.id} value={f.id}>{f.nom}{auteur(f) ? ` (${auteur(f)})` : ''}</option>)}
            </Selecteur>
          </Champ>
          <button type="button" className="cs-btn" disabled={!choix} onClick={async () => { if (await agir(() => onRetenir(choix))) setChoix('') }}>
            Retenir
          </button>
        </div>
      )}
      {peutModifier && fichesClient.length === 0 && (
        <p className="cs-hint mt-3">Aucune fiche n’est rattachée à ce client : liez-en une depuis la fiche du client.</p>
      )}
    </Section>
  )
}
