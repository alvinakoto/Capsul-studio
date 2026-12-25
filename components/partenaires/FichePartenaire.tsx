'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ExternalLinkIcon, LinkIcon, UsersRoundIcon } from 'lucide-react'
import { Alerte, Champ, Section } from '@/components/clients/champs'
import { Textarea } from '@/components/ui/textarea'
import { LienRetour } from '@/components/layout/retour'
import { MessageFlottant } from '@/components/ui/message'
import { BoutonRetirer } from '@/components/operations/EquipeOperation'
import { ChoixCategories } from '@/components/partenaires/AjoutPartenaire'
import { ApporteurClients, AssociationOperations } from '@/components/partenaires/AssociationEnLot'
import { EtatBloc, ErreurBloc, useBloc, useInscriptions, type Inscrire } from '@/components/suivi/blocs'
import {
  LIBELLES_CATEGORIE_PARTENAIRE, LIBELLES_ROLE_PARTENAIRE, LIBELLES_STATUT_OPERATION, type CategoriePartenaire,
} from '@/lib/data/suivi'
import {
  LIMITES_PARTENAIRE, apporteDesClients, erreurLienConvention, erreurNomPartenaire, erreurNotesPartenaire, recapitulatif,
  roleParDefaut, type LienOperation, type OperationRecap, type Recapitulatif, type Somme,
} from '@/lib/data/partenaires'
import type { Compte } from '@/lib/supabase/charge'
import { peutModifierClient, type Client } from '@/lib/supabase/clients'
import { messageErreurOperation, peutModifierOperation, retirerPartenaireOperation, type LigneTableau } from '@/lib/supabase/operations'
import {
  messageErreurPartenaire, modifierPartenaire, type ModificationPartenaire, type Partenaire,
} from '@/lib/supabase/partenaires'
import { euros } from '@/lib/utils/format'
import { Nom } from '@/components/ui/nom'

// Page d'un partenaire (docs/v2/partenaires/README.md) : infos enregistrées seules, récapitulatif (première
// brique du tableau de bord), opérations où il intervient, clients qu'il a apportés, association en lot.

export interface DonneesPartenaire {
  partenaire: Partenaire
  /** Tous les partenaires (nom de l'apporteur actuel d'un client). */
  partenaires: Partenaire[]
  /** Associations de ce partenaire. */
  liens: LienOperation[]
  /** Toutes les opérations visibles (vue operations_tableau). */
  operations: LigneTableau[]
  /** Statut et montants de chaque opération, pour le récapitulatif. */
  recapOperations: Map<string, OperationRecap>
  /** Apporteur de chaque client qui en a un. */
  apporteurs: Map<string, string | null>
  clients: Client[]
  moi: Compte | null
  comptes: Compte[]
  /** Clients sur l'une des opérations desquels j'interviens (option 2). */
  jinterviens: Set<string>
}

export default function FichePartenaire({ donnees, recharger }: { donnees: DonneesPartenaire; recharger: () => Promise<void> }) {
  const { moi, comptes, jinterviens } = donnees
  const [partenaire, setPartenaire] = useState(donnees.partenaire)
  const [association, setAssociation] = useState<'operations' | 'clients' | null>(null)
  const [message, setMessage] = useState<{ texte: string; erreur?: boolean } | null>(null)
  const { inscrire, toutEnregistrer } = useInscriptions()
  const lectureSeule = !moi?.actif

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(t)
  }, [message])

  const recap = useMemo(
    () => recapitulatif(partenaire.id, donnees.liens, donnees.recapOperations, donnees.apporteurs),
    [partenaire.id, donnees.liens, donnees.recapOperations, donnees.apporteurs],
  )
  const chargeDuClient = useMemo(() => new Map(donnees.clients.map((c) => [c.id, c.chargeId])), [donnees.clients])
  const peutModifierOp = useCallback(
    (o: LigneTableau) => peutModifierOperation(chargeDuClient.get(o.clientId) ?? null, moi, comptes, jinterviens.has(o.clientId)),
    [chargeDuClient, moi, comptes, jinterviens],
  )
  const peutModifierCl = useCallback(
    (c: Client) => peutModifierClient(c.chargeId, moi, comptes, jinterviens.has(c.id)),
    [moi, comptes, jinterviens],
  )

  // Stable : le bloc Infos s'en sert dans sa fonction d'enregistrement automatique
  const majPartenaire = useCallback((m: ModificationPartenaire) => setPartenaire((p) => ({
    ...p,
    ...(m.nom !== undefined ? { nom: m.nom } : {}),
    ...(m.categories !== undefined ? { categories: m.categories } : {}),
    ...(m.lienConvention !== undefined ? { lienConvention: m.lienConvention } : {}),
    ...(m.notes !== undefined ? { notes: m.notes } : {}),
  })), [])

  const ouvrirAssociation = async (quoi: 'operations' | 'clients') => {
    // Les infos en attente partent d'abord : les catégories choisissent le rôle proposé
    if (await toutEnregistrer()) setAssociation(quoi)
  }

  const basculerActif = async () => {
    if (!(await toutEnregistrer())) return
    try {
      await modifierPartenaire(partenaire.id, { actif: !partenaire.actif })
      setPartenaire((p) => ({ ...p, actif: !p.actif }))
      setMessage({ texte: partenaire.actif ? `${partenaire.nom} est désactivé.` : `${partenaire.nom} est réactivé.` })
    } catch (err) {
      setMessage({ texte: messageErreurPartenaire(err), erreur: true })
    }
  }

  return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 pt-8 pb-16">
      <LienRetour href="/partenaires" libelle="Partenaires" />

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="cs-h1 [overflow-wrap:anywhere]"><Nom>{partenaire.nom}</Nom></h1>
          {!partenaire.actif && (
            <span className="cs-pill" style={{ backgroundColor: 'var(--cs-stone)', color: 'var(--cs-mist)' }}>Désactivé</span>
          )}
        </div>
        <p className="mt-2 text-[13px]" style={{ color: 'var(--cs-mist)' }}>
          {partenaire.categories.length ? partenaire.categories.map((c) => LIBELLES_CATEGORIE_PARTENAIRE[c]).join(' · ') : 'Sans catégorie'}
        </p>
      </div>

      {lectureSeule && (
        <Alerte ton="attention" className="mt-5">Lecture seule : votre compte n’est pas activé.</Alerte>
      )}

      <div className="mt-6 space-y-5">
        <BlocInfos
          partenaire={partenaire} lectureSeule={lectureSeule} inscrire={inscrire}
          onEnregistre={majPartenaire}
          onBasculerActif={() => void basculerActif()}
        />

        <BlocRecapitulatif recap={recap} />

        <BlocOperations
          partenaire={partenaire} liens={donnees.liens} operations={donnees.operations}
          peutModifier={peutModifierOp} lectureSeule={lectureSeule}
          onAssocier={() => void ouvrirAssociation('operations')}
          onRetirer={async (l) => {
            try {
              await retirerPartenaireOperation(l.operationId, partenaire.id, l.role)
              await recharger()
              setMessage({ texte: 'Association retirée.' })
            } catch (err) {
              setMessage({ texte: messageErreurOperation(err), erreur: true })
            }
          }}
        />

        {(apporteDesClients(partenaire.categories) || recap.clientsApportes > 0) && (
          <BlocClients
            partenaire={partenaire} clients={donnees.clients} comptes={comptes} lectureSeule={lectureSeule}
            onIndiquer={() => void ouvrirAssociation('clients')}
          />
        )}
      </div>

      {!lectureSeule && (
        <>
          <AssociationOperations
            ouverte={association === 'operations'} onOuverte={(o) => setAssociation(o ? 'operations' : null)}
            partenaire={partenaire} roleInitial={roleParDefaut(partenaire.categories)}
            operations={donnees.operations} liens={donnees.liens} peutModifier={peutModifierOp} comptes={comptes}
            onFini={(n, role) => {
              void recharger()
              setMessage({
                texte: n === 0
                  ? 'Rien de nouveau : ces opérations étaient déjà associées.'
                  : `${n} opération${n > 1 ? 's' : ''} associée${n > 1 ? 's' : ''} (${LIBELLES_ROLE_PARTENAIRE[role]}).`,
              })
            }}
          />
          <ApporteurClients
            ouverte={association === 'clients'} onOuverte={(o) => setAssociation(o ? 'clients' : null)}
            partenaire={partenaire} clients={donnees.clients} partenaires={donnees.partenaires}
            peutModifier={peutModifierCl} comptes={comptes}
            onFini={(n, refuses) => {
              void recharger()
              setMessage({
                texte: refuses > 0
                  ? `${n} client${n > 1 ? 's' : ''} mis à jour, ${refuses} refusé${refuses > 1 ? 's' : ''} : vous ne pouvez pas les modifier.`
                  : `${partenaire.nom} est l’apporteur de ${n} client${n > 1 ? 's' : ''} de plus.`,
                erreur: refuses > 0 && n === 0,
              })
            }}
          />
        </>
      )}

      {message && <MessageFlottant texte={message.texte} erreur={message.erreur} />}
    </div>
  )
}

// ─── Infos ────────────────────────────────────────────────────────────────────

function BlocInfos({ partenaire, lectureSeule, inscrire, onEnregistre, onBasculerActif }: {
  partenaire: Partenaire
  lectureSeule: boolean
  inscrire: Inscrire
  onEnregistre: (m: ModificationPartenaire) => void
  onBasculerActif: () => void
}) {
  const [nom, setNom] = useState(partenaire.nom)
  const [categories, setCategories] = useState<CategoriePartenaire[]>(partenaire.categories)
  const [lien, setLien] = useState(partenaire.lienConvention ?? '')
  const [notes, setNotes] = useState(partenaire.notes ?? '')
  const erreurNom = erreurNomPartenaire(nom)
  const erreurLien = erreurLienConvention(lien)
  const erreurNotes = erreurNotesPartenaire(notes)
  const aCorriger = !!(erreurNom || erreurLien || erreurNotes)

  const payload = useMemo<ModificationPartenaire | null>(() => (aCorriger ? null : {
    nom: nom.trim(), categories, lienConvention: lien.trim() || null, notes: notes.trim() || null,
  }), [aCorriger, nom, categories, lien, notes])
  const enregistrer = useCallback(async (m: ModificationPartenaire) => {
    await modifierPartenaire(partenaire.id, m)
    onEnregistre(m)
  }, [partenaire.id, onEnregistre])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire, messageErreurPartenaire)
  const lienValide = !erreurLien && lien.trim() ? lien.trim() : null

  return (
    <Section
      id="infos" titre="Infos"
      description={lectureSeule ? undefined : 'Chaque modification s’enregistre seule.'}
      statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={() => { void enregistrerMaintenant() }} />}
    >
      <div className="grid gap-5">
        <Champ id="partenaire-nom" label="Nom" requis erreur={erreurNom}>
          <input
            id="partenaire-nom" value={nom} onChange={(e) => setNom(e.target.value)} disabled={lectureSeule}
            maxLength={LIMITES_PARTENAIRE.nom} autoComplete="off" className="cs-input"
          />
        </Champ>
        <ChoixCategories
          id="partenaire-categories" valeur={categories} onChange={setCategories} disabled={lectureSeule}
          aide="Courtier, assurance, travaux… : le rôle proposé pour l’associer à des opérations en découle. CGP et entreprise apporteuse : il apporte des clients."
        />
        <Champ id="partenaire-lien" label="Lien vers la convention" erreur={erreurLien} aide="Lien de partage Microsoft 365, jamais le fichier.">
          <div className="flex gap-2">
            <input
              id="partenaire-lien" type="url" inputMode="url" value={lien} onChange={(e) => setLien(e.target.value)} disabled={lectureSeule}
              placeholder="https://capsulfrance.sharepoint.com/…" autoComplete="off" className="cs-input min-w-0 flex-1"
            />
            {lienValide && (
              <a href={lienValide} target="_blank" rel="noopener noreferrer" className="cs-btn shrink-0" aria-label="Ouvrir la convention dans un nouvel onglet">
                <ExternalLinkIcon size={15} strokeWidth={2} aria-hidden="true" />
                Ouvrir
              </a>
            )}
          </div>
        </Champ>
        <div>
          <label htmlFor="partenaire-notes" className="cs-field-label">Notes</label>
          <Textarea
            id="partenaire-notes" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={lectureSeule}
            maxLength={LIMITES_PARTENAIRE.notes} minRows={3} className="mt-1.5"
            placeholder="Contact, conditions, commission convenue…" aria-describedby="partenaire-notes-compteur"
          />
          <p id="partenaire-notes-compteur" className="cs-hint mt-1.5 text-right tabular-nums">
            {notes.length.toLocaleString('fr-FR')} / {LIMITES_PARTENAIRE.notes.toLocaleString('fr-FR')}
          </p>
        </div>
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
      {!lectureSeule && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cs-line-soft)] pt-4">
          <p className="cs-hint max-w-[52ch]">
            {partenaire.actif
              ? 'Désactivé, il n’est plus proposé dans les listes. Il reste sur les clients et les opérations où il figure.'
              : 'Désactivé : il n’est plus proposé dans les listes.'}
          </p>
          <button type="button" className="cs-btn" onClick={onBasculerActif}>
            {partenaire.actif ? 'Désactiver' : 'Réactiver'}
          </button>
        </div>
      )}
    </Section>
  )
}

// ─── Récapitulatif ────────────────────────────────────────────────────────────

function Tuile({ libelle, valeur, detail }: { libelle: string; valeur: string; detail?: string | null }) {
  return (
    <div className="rounded-xl px-4 py-3.5" style={{ backgroundColor: 'var(--cs-ivory)' }}>
      <p className="cs-label">{libelle}</p>
      <p className="mt-1 text-[22px] font-bold tabular-nums leading-tight" style={{ color: 'var(--cs-navy)' }}>{valeur}</p>
      {detail && <p className="mt-0.5 text-[13px]" style={{ color: 'var(--cs-mist)' }}>{detail}</p>}
    </div>
  )
}

const renseigne = (s: Somme) => (s.renseignes === s.sur
  ? `Sur ${s.sur} opération${s.sur > 1 ? 's' : ''}`
  : `Renseigné sur ${s.renseignes} opération${s.renseignes > 1 ? 's' : ''} sur ${s.sur}`)

function BlocRecapitulatif({ recap: r }: { recap: Recapitulatif }) {
  const vide = r.operations === 0 && r.clientsApportes === 0
  const tuiles = [
    r.operations > 0 && (
      <Tuile
        key="operations" libelle="Opérations" valeur={String(r.operations)}
        detail={[r.enCours && `${r.enCours} en cours`, r.terminees && `${r.terminees} terminée${r.terminees > 1 ? 's' : ''}`,
          r.abandonnees && `${r.abandonnees} abandonnée${r.abandonnees > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || null}
      />
    ),
    r.clientsApportes > 0 && (
      <Tuile
        key="clients" libelle="Clients apportés" valeur={String(r.clientsApportes)}
        detail={r.operationsApportees ? `${r.operationsApportees} opération${r.operationsApportees > 1 ? 's' : ''}` : 'Aucune opération pour l’instant'}
      />
    ),
    r.commissionCourtier && <Tuile key="commission" libelle="Commissions reçues" valeur={euros(r.commissionCourtier.total)} detail={renseigne(r.commissionCourtier)} />,
    r.montantPrets && <Tuile key="prets" libelle="Montant des prêts" valeur={euros(r.montantPrets.total)} detail={renseigne(r.montantPrets)} />,
    r.retroCommissions && <Tuile key="retro" libelle="Rétro-commissions" valeur={euros(r.retroCommissions.total)} detail={renseigne(r.retroCommissions)} />,
  ].filter(Boolean)

  return (
    <Section id="recapitulatif" titre="Récapitulatif" description="Montants tels que saisis sur les opérations.">
      {vide ? (
        <p className="cs-hint">Aucune opération ni aucun client pour l’instant : associez-le en lot pour remplir ce récapitulatif.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">{tuiles}</div>
          {r.parRole.length > 1 && (
            <p className="mt-3 text-[13px]" style={{ color: 'var(--cs-mist)' }}>
              {r.parRole.map(({ role, n }) => `${LIBELLES_ROLE_PARTENAIRE[role]} ${n}`).join(' · ')}
            </p>
          )}
        </>
      )}
    </Section>
  )
}

// ─── Opérations ───────────────────────────────────────────────────────────────

const ORDRE_STATUT = { en_cours: 0, standby: 1, terminee: 2, abandonnee: 3 } as const

function BlocOperations({ partenaire, liens, operations, peutModifier, lectureSeule, onAssocier, onRetirer }: {
  partenaire: Partenaire
  liens: LienOperation[]
  operations: LigneTableau[]
  peutModifier: (o: LigneTableau) => boolean
  lectureSeule: boolean
  onAssocier: () => void
  onRetirer: (l: LienOperation) => Promise<void>
}) {
  const parId = useMemo(() => new Map(operations.map((o) => [o.id, o])), [operations])
  const lignes = liens
    .map((l) => ({ l, o: parId.get(l.operationId) }))
    .filter((x): x is { l: LienOperation; o: LigneTableau } => !!x.o)
    .sort((a, b) => ORDRE_STATUT[a.o.statut] - ORDRE_STATUT[b.o.statut]
      || (b.o.dateCloture ?? b.o.creeLe).localeCompare(a.o.dateCloture ?? a.o.creeLe))

  return (
    <Section
      id="operations" titre="Opérations" description={`Où ${partenaire.nom} intervient, terminées comprises.`}
      statut={!lectureSeule && (
        <button type="button" className="cs-btn" onClick={onAssocier}>
          <LinkIcon size={15} strokeWidth={2} aria-hidden="true" />
          Associer à des opérations
        </button>
      )}
    >
      {lignes.length === 0 ? (
        <p className="cs-hint">Aucune opération pour l’instant.</p>
      ) : (
        <ul className="divide-y divide-[var(--cs-line-soft)]">
          {lignes.map(({ l, o }) => (
            <li key={`${l.operationId}:${l.role}`} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <Link href={`/operations/${o.id}`} className="text-[14px] font-semibold hover:underline [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>
                  {[o.adresse, o.villeNom].filter(Boolean).join(', ')}
                </Link>
                <p className="text-[13px]" style={{ color: 'var(--cs-mist)' }}>
                  {[o.clientNom, LIBELLES_ROLE_PARTENAIRE[l.role], LIBELLES_STATUT_OPERATION[o.statut]].join(' · ')}
                </p>
              </div>
              {!lectureSeule && peutModifier(o) && (
                <BoutonRetirer libelle={`Retirer ${partenaire.nom} de ${o.adresse} (${LIBELLES_ROLE_PARTENAIRE[l.role]})`} onClick={() => void onRetirer(l)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

// ─── Clients apportés ─────────────────────────────────────────────────────────

function BlocClients({ partenaire, clients, comptes, lectureSeule, onIndiquer }: {
  partenaire: Partenaire
  clients: Client[]
  comptes: Compte[]
  lectureSeule: boolean
  onIndiquer: () => void
}) {
  const apportes = clients.filter((c) => c.origine === 'partenaire' && c.apporteurPartenaireId === partenaire.id)
  return (
    <Section
      id="clients" titre="Clients apportés" description="Clients dont l’origine est ce partenaire. Pour en retirer un, changez son origine sur sa fiche."
      statut={!lectureSeule && (
        <button type="button" className="cs-btn" onClick={onIndiquer}>
          <UsersRoundIcon size={15} strokeWidth={2} aria-hidden="true" />
          Indiquer comme apporteur
        </button>
      )}
    >
      {apportes.length === 0 ? (
        <p className="cs-hint">Aucun client pour l’instant.</p>
      ) : (
        <ul className="divide-y divide-[var(--cs-line-soft)]">
          {apportes.map((c) => (
            <li key={c.id} className="py-2.5">
              <Link href={`/clients/${c.id}`} className="text-[14px] font-semibold hover:underline [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}><Nom>{c.nom}</Nom></Link>
              <p className="text-[13px]" style={{ color: 'var(--cs-mist)' }}>{comptes.find((x) => x.id === c.chargeId)?.nom ?? 'Sans chargé'}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
