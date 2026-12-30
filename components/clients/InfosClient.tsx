'use client'

import { useCallback, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { CheckIcon, MessageCircleIcon, StarIcon, Trash2Icon } from 'lucide-react'
import ActionsContact from './ActionsContact'
import ChampsPersonne from './ChampsPersonne'
import PastilleStatut from './PastilleStatut'
import { Alerte, Champ, Selecteur } from './champs'
import {
  EditeurCharge, EditeurCriteres, EditeurNom, EditeurNotes, EditeurNouvellePersonne, EditeurOrigine, EditeurPersonne, EditeurSignature,
  EditeurStatut, EditeurTypeClient, type OnEnregistre,
} from './editeurs'
import { usePersonneEnregistree } from './saisiesClient'
import { EtatBloc, ErreurBloc } from '@/components/suivi/blocs'
import { ChampModifiable, EnteteEditeur, SectionPanneau, useEdition } from '@/components/suivi/edition'
import { Ajouter, BoutonSection, CarteInfos, LienAjout, LigneInfo, PanneauxInfos, SectionInfos, TexteAjout, type DefinitionPanneau } from '@/components/suivi/fiche'
import { resumeFiche } from '@/components/operations/EquipeOperation'
import { phraseEnvoi } from '@/lib/data/documents'
import { rechercheClient } from '@/lib/data/ficheClient'
import { LIBELLES_ORIGINE, LIBELLES_TYPE_CLIENT } from '@/lib/data/suivi'
import type { Ville } from '@/lib/data/villes'
import type { Compte } from '@/lib/supabase/charge'
import { changerPersonnePrincipale, messageErreurClient, nomPersonne, retirerPersonne, sansChargeActif, type Client, type Personne } from '@/lib/supabase/clients'
import type { FicheResume } from '@/lib/supabase/operations'
import type { Partenaire } from '@/lib/supabase/partenaires'
import { dateLongue } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'
import { afficherTelephone, lienTel, lienWhatsApp } from '@/lib/utils/telephone'

// Colonne des infos d'un client (fiche, lot 2 de la reprise de l'interface) : personnes, notes et fiches d'analyse, en
// lecture. Un clic sur une info la modifie sur place, un numéro s'appelle directement. Les critères, l'origine et le
// dossier (statut, chargé, signature) n'y sont répétés que sur téléphone, où le bandeau ne s'affiche pas.

export interface PropsInfosClient {
  client: Client
  statutAffiche: string
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  onPartenaireCree: (p: Partenaire) => void
  /** Clients proposés comme parrain (tous sauf celui-ci). */
  parrains: { id: string; nom: string }[]
  fiches: FicheResume[]
  /** Mes fiches sans client, à lier. */
  mesFiches: FicheResume[]
  /** Fiches retenues par une opération. */
  retenues: Set<string>
  lectureSeule: boolean
  peutReattribuer: boolean
  onEnregistre: OnEnregistre
  onLierFiche: (ficheId: string) => Promise<boolean>
  onDelierFiche: (ficheId: string) => Promise<boolean>
  /** Première fiche liée à un client Libre : proposer « Sous proposition ». */
  proposition?: ReactNode
  /** Dernier envoi de chaque fiche au client, par mail. */
  envois: Map<string, string>
  /** « Envoyer » une fiche ; absent : les mails partent d'Outlook, ou le client ne m'est pas modifiable. */
  onEnvoyerFiche?: (ficheId: string) => void
}

/** Sections qui s'ouvrent en entier dans un panneau. */
export type PanneauClient = 'personnes' | 'criteres' | 'dossier'
type PropsSection = PropsInfosClient & { ouvrir: (p: PanneauClient) => void }

/** Colonne des infos ; le panneau ouvert est tenu par la fiche, dont le menu ouvre aussi le dossier. */
export default function InfosClient({ panneau, ouvrir, ...props }: PropsInfosClient & { panneau: PanneauClient | null; ouvrir: (p: PanneauClient | null) => void }) {
  const section: PropsSection = { ...props, ouvrir }
  const { client, statutAffiche, villes, onEnregistre } = props
  const panneaux: Record<PanneauClient, DefinitionPanneau> = {
    personnes: { titre: 'Personnes', description: 'Chaque personne s’enregistre seule.', contenu: () => <GestionPersonnes client={client} onEnregistre={onEnregistre} /> },
    criteres: { titre: 'Critères de recherche', contenu: () => <EditeurCriteres client={client} villes={villes} titre={null} onEnregistre={onEnregistre} /> },
    dossier: { titre: 'Dossier', description: client.nom, contenu: () => <PanneauDossier client={client} statutAffiche={statutAffiche} onEnregistre={onEnregistre} /> },
  }
  return (
    <>
      <CarteInfos>
        <SectionPersonnes {...section} />
        <SectionCriteres {...section} />
        <SectionDossier {...section} />
        <SectionNotes {...section} />
        <SectionFiches {...section} />
      </CarteInfos>
      <PanneauxInfos ouvert={panneau} onFermer={() => ouvrir(null)} panneaux={panneaux} />
    </>
  )
}

// ─── Personnes ────────────────────────────────────────────────────────────────

const LIEN_CONTACT = 'text-[13.5px] hover:underline underline-offset-2 [overflow-wrap:anywhere] pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'

function SectionPersonnes({ client, lectureSeule, onEnregistre, ouvrir }: PropsSection) {
  return (
    <SectionInfos
      id="personnes" titre="Personnes"
      action={!lectureSeule && client.personnes.length > 0 && <BoutonSection titre="Personnes" onClick={() => ouvrir('personnes')} />}
    >
      {client.personnes.length === 0 && <p className="cs-hint py-[5px]">Aucune personne enregistrée.</p>}
      {client.personnes.map((p) => (
        <div key={p.id} className="py-1.5">
          <ChampModifiable
            fiche bloc libelleVisible libelle={p.principale ? 'Personne principale' : 'Personne'} largeur={440} lectureSeule={lectureSeule} className="pointer-coarse:min-h-11"
            valeur={<span className="text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{nomPersonne(p) || 'Personne sans nom'}</span>}
            contenu={() => <EditeurPersonne client={client} personne={p} contact={false} onEnregistre={onEnregistre} />}
          />
          <div className="mt-0.5" style={{ color: 'var(--cs-mist)' }}>
            {p.telephone && (
              <div className="flex items-center gap-2">
                <a href={lienTel(p.telephone)} className={`${LIEN_CONTACT} tabular-nums`} aria-label={`Appeler ${nomPersonne(p) || 'cette personne'} au ${afficherTelephone(p.telephone)}`}>{afficherTelephone(p.telephone)}</a>
                <a
                  href={lienWhatsApp(p.telephone)} target="_blank" rel="noopener noreferrer" title="WhatsApp"
                  aria-label={`Écrire à ${nomPersonne(p) || 'cette personne'} sur WhatsApp (nouvel onglet)`}
                  className="cs-cible flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)]"
                >
                  <MessageCircleIcon size={15} strokeWidth={2} aria-hidden="true" />
                </a>
              </div>
            )}
            {p.email && <a href={`mailto:${p.email}`} className={LIEN_CONTACT}>{p.email}</a>}
          </div>
        </div>
      ))}
      {!lectureSeule && (
        <Ajouter
          libelle="Nouvelle personne" texte={client.personnes.length ? 'Autre personne' : 'Personne'} largeur={460}
          contenu={() => <EditeurNouvellePersonne client={client} onEnregistre={onEnregistre} />}
        />
      )}
    </SectionInfos>
  )
}

/** Toutes les personnes du client : saisie, personne principale, retrait. */
function GestionPersonnes({ client, onEnregistre }: { client: Client; onEnregistre: OnEnregistre }) {
  const [erreur, setErreur] = useState<string | null>(null)
  const { personnes } = client
  const principale = personnes.find((p) => p.principale) ?? null

  const definirPrincipale = async (id: string) => {
    setErreur(null)
    try {
      await changerPersonnePrincipale(id, principale?.id ?? null)
      onEnregistre({ personnes: personnes.map((p) => ({ ...p, principale: p.id === id })).sort((a, b) => Number(b.principale) - Number(a.principale)) })
    } catch (err) {
      setErreur(messageErreurClient(err))
    }
  }

  const retirer = async (id: string) => {
    setErreur(null)
    try {
      await retirerPersonne(id)
      onEnregistre({ personnes: personnes.filter((p) => p.id !== id) })
    } catch (err) {
      setErreur(messageErreurClient(err))
    }
  }

  return (
    <div className="pb-2">
      {erreur && <Alerte ton="erreur" className="mb-4">{erreur}</Alerte>}
      {personnes.length === 0 && <p className="cs-sub">Aucune personne enregistrée pour ce client.</p>}
      <ul className="grid gap-3">
        {personnes.map((p) => (
          <li key={p.id}>
            <CartePersonne client={client} personne={p} onEnregistre={onEnregistre} onPrincipale={() => definirPrincipale(p.id)} onRetirer={() => retirer(p.id)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function CartePersonne({ client, personne, onEnregistre, onPrincipale, onRetirer }: {
  client: Client
  personne: Personne
  onEnregistre: OnEnregistre
  onPrincipale: () => Promise<void>
  onRetirer: () => Promise<void>
}) {
  const { inscrire } = useEdition()
  const [confirmerRetrait, setConfirmerRetrait] = useState(false)
  const [action, setAction] = useState(false)
  const onEnregistree = useCallback((colonnes: Pick<Personne, 'prenom' | 'nom' | 'email' | 'telephone'>) =>
    onEnregistre({ personnes: client.personnes.map((p) => (p.id === personne.id ? { ...p, ...colonnes } : p)) }), [client.personnes, personne.id, onEnregistre])
  // Nom, appel, WhatsApp et mail : la saisie si elle est valide (elle part en base), sinon ce qui est enregistré
  const { saisie, setSaisie, aCorriger, valide, statut, enregistrerMaintenant, erreur } = usePersonneEnregistree(personne, inscrire, onEnregistree)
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
        <EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={false} onReessayer={() => { void enregistrerMaintenant() }} />
      </div>

      <ActionsContact personne={valide} />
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
            <button type="button" className="cs-btn cs-btn-danger-plein" disabled={action} onClick={() => lancer(onRetirer)}>Oui, retirer</button>
            <button type="button" className="cs-btn" disabled={action} onClick={() => setConfirmerRetrait(false)}>Annuler</button>
          </span>
        ) : (
          <button type="button" className="cs-btn cs-btn-danger" onClick={() => setConfirmerRetrait(true)}>
            <Trash2Icon size={14} strokeWidth={2} aria-hidden="true" />
            Retirer
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Critères et dossier (téléphone : le bandeau et l'en-tête les disent sur grand écran) ─

function SectionCriteres({ client, villes, lectureSeule, onEnregistre, ouvrir }: PropsSection) {
  const cherche = rechercheClient(client, villes)
  const lignes = [
    { partie: 'budget', libelle: 'Budget', valeur: client.budget !== null ? euros(client.budget) : null },
    { partie: 'exploitations', libelle: 'Exploitation', valeur: cherche.exploitations },
    { partie: 'villes', libelle: 'Villes', valeur: cherche.villes },
  ] as const
  if (lectureSeule && lignes.every((l) => l.valeur === null)) return null
  return (
    <SectionInfos id="criteres" titre="Critères de recherche" className="sm:hidden" action={!lectureSeule && <BoutonSection titre="Critères de recherche" onClick={() => ouvrir('criteres')} />}>
      {lignes.map(({ partie, libelle, valeur }) => (
        <LigneInfo
          key={partie} libelle={libelle} valeur={valeur} lectureSeule={lectureSeule}
          contenu={() => <EditeurCriteres client={client} villes={villes} parties={[partie]} onEnregistre={onEnregistre} />}
        />
      ))}
    </SectionInfos>
  )
}

/** Qui a amené le client : le partenaire apporteur, ou le client qui l'a recommandé. */
export function apporteurDuClient(client: Client, partenaires: Partenaire[], parrains: { id: string; nom: string }[]): { nom: string; href: string } | null {
  if (client.origine === 'partenaire') {
    const p = partenaires.find((x) => x.id === client.apporteurPartenaireId)
    return p ? { nom: p.nom, href: `/partenaires/${p.id}` } : null
  }
  const c = client.origine === 'recommandation_client' ? parrains.find((x) => x.id === client.parrainClientId) : undefined
  return c ? { nom: c.nom, href: `/clients/${c.id}` } : null
}

/** Nom, statut, type et signature, depuis le menu de la fiche et depuis l'onglet Infos. */
function PanneauDossier({ client, statutAffiche, onEnregistre }: Pick<PropsInfosClient, 'client' | 'statutAffiche' | 'onEnregistre'>) {
  return (
    <>
      <SectionPanneau><EditeurNom client={client} onEnregistre={onEnregistre} /></SectionPanneau>
      <SectionPanneau><EditeurStatut client={client} statutAffiche={statutAffiche} onEnregistre={onEnregistre} /></SectionPanneau>
      <SectionPanneau><EditeurTypeClient client={client} onEnregistre={onEnregistre} /></SectionPanneau>
      <SectionPanneau><EditeurSignature client={client} onEnregistre={onEnregistre} /></SectionPanneau>
    </>
  )
}

function SectionDossier({ client, statutAffiche, moi, comptes, partenaires, onPartenaireCree, parrains, lectureSeule, peutReattribuer, onEnregistre, ouvrir }: PropsSection) {
  const charge = comptes.find((c) => c.id === client.chargeId)
  const origine = () => <EditeurOrigine client={client} partenaires={partenaires} onPartenaireCree={onPartenaireCree} parrains={parrains} onEnregistre={onEnregistre} />
  const connue = client.origine !== 'inconnue'
  return (
    <SectionInfos
      id="dossier" titre="Dossier" className="sm:hidden"
      action={!lectureSeule && <BoutonSection titre="Dossier" onClick={() => ouvrir('dossier')} />}
    >
      <LigneInfo libelle="Statut" valeur={<PastilleStatut statut={statutAffiche} />} lectureSeule={lectureSeule} contenu={() => <EditeurStatut client={client} statutAffiche={statutAffiche} onEnregistre={onEnregistre} />} />
      <LigneInfo
        libelle="Chargé" valeur={sansChargeActif(client.chargeId, comptes) ? <span style={{ color: 'var(--cs-gold-ink)' }}>À attribuer</span> : `${charge?.nom}${charge?.id === moi?.id ? ' (vous)' : ''}`}
        lectureSeule={!peutReattribuer} contenu={() => <EditeurCharge client={client} moi={moi} comptes={comptes} peutReattribuer={peutReattribuer} onEnregistre={onEnregistre} />}
      />
      <LigneInfo
        libelle="Origine" lectureSeule={lectureSeule} contenu={origine}
        valeur={connue ? [LIBELLES_ORIGINE[client.origine], apporteurDuClient(client, partenaires, parrains)?.nom, client.originePrecision?.trim()].filter(Boolean).join(' · ') : null}
      />
      {client.typeClient !== 'particulier' && <LigneInfo libelle="Type" valeur={LIBELLES_TYPE_CLIENT[client.typeClient]} lectureSeule={lectureSeule} contenu={() => <EditeurTypeClient client={client} onEnregistre={onEnregistre} />} />}
      {client.dateSignature && <LigneInfo libelle="Client depuis" nom="Date de signature" valeur={dateLongue(client.dateSignature)} lectureSeule={lectureSeule} contenu={() => <EditeurSignature client={client} onEnregistre={onEnregistre} />} />}
    </SectionInfos>
  )
}

// ─── Notes ────────────────────────────────────────────────────────────────────

function SectionNotes({ client, lectureSeule, onEnregistre }: PropsSection) {
  if (!client.notes && lectureSeule) return null
  return (
    <SectionInfos id="notes" titre="Notes">
      {/* Le même élément avec ou sans note : elle s'enregistre pendant qu'on l'écrit, la fenêtre reste ouverte */}
      <ChampModifiable
        fiche bloc={!!client.notes} libelleVisible libelle="Notes" largeur={480} lectureSeule={lectureSeule}
        apparence={client.notes ? undefined : 'cs-ajout'} className={client.notes ? '!my-0 py-[5px] pointer-coarse:min-h-11' : ''}
        contenu={() => <EditeurNotes client={client} onEnregistre={onEnregistre} />}
        valeur={client.notes
          ? <span className="block whitespace-pre-line text-[13.5px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{client.notes}</span>
          : <TexteAjout>Ajouter une note</TexteAjout>}
      />
    </SectionInfos>
  )
}

// ─── Fiches d'analyse ─────────────────────────────────────────────────────────

function SectionFiches({ client, moi, comptes, fiches, mesFiches, retenues, lectureSeule, onLierFiche, onDelierFiche, proposition, envois, onEnvoyerFiche }: PropsSection) {
  return (
    <SectionInfos id="fiches" titre="Fiches d’analyse">
      {proposition}
      {fiches.map((f) => {
        const retenue = retenues.has(f.id)
        const mienne = f.chargeId === moi?.id
        const libre = !retenue && (!lectureSeule || mienne)
        // Sans loyer, son PDF aurait des montants vides : on finit d'abord la simulation
        const envoyer = onEnvoyerFiche && f.simulee ? (envois.has(f.id) ? 'Renvoyer' : 'Envoyer') : null
        return (
          <div key={f.id} className="border-b border-[var(--cs-line-soft)] py-2 last-of-type:border-b-0">
            <Link href={`/projets/${f.id}`} className="text-[13.5px] font-semibold hover:underline underline-offset-2 [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{f.nom}</Link>
            <p className="cs-hint">{resumeFiche(f, comptes)}{retenue && ' · retenue par une opération'}</p>
            {envois.has(f.id) && (
              <p className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: 'var(--cs-pos)' }}>
                <CheckIcon size={13} strokeWidth={2.8} aria-hidden="true" />{phraseEnvoi(envois.get(f.id)!)}
              </p>
            )}
            {(envoyer || libre) && (
              <div className="flex flex-wrap gap-x-5">
                {envoyer && <button type="button" aria-haspopup="dialog" className="cs-ajout" aria-label={`${envoyer} la fiche ${f.nom}`} onClick={() => onEnvoyerFiche?.(f.id)}>{envoyer}</button>}
                {libre && !lectureSeule && <Link href={`/operations/nouvelle?fiche=${f.id}`} className="cs-ajout">Créer l’opération</Link>}
                {libre && mienne && (
                  <button type="button" className="cs-ajout !text-[var(--cs-mist)] hover:!bg-[var(--cs-ivory)] hover:!text-[var(--cs-navy)]" aria-label={`Délier la fiche ${f.nom}`} onClick={() => void onDelierFiche(f.id)}>Délier</button>
                )}
              </div>
            )}
          </div>
        )
      })}
      {fiches.length === 0 && !moi?.actif && <p className="cs-hint py-[5px]">Aucune fiche liée à ce client.</p>}
      {moi?.actif && (
        <div className="flex flex-wrap gap-x-5">
          <LienAjout href={`/projets/nouveau?client=${client.id}`}>Nouvelle fiche</LienAjout>
          {mesFiches.length > 0 && <Ajouter libelle="Lier une de mes fiches" texte="Lier une fiche" contenu={() => <EditeurLien mesFiches={mesFiches} onLier={onLierFiche} />} />}
        </div>
      )}
    </SectionInfos>
  )
}

/** Lier une de mes fiches : une action explicite, la fenêtre se ferme quand elle a réussi. */
function EditeurLien({ mesFiches, onLier }: { mesFiches: FicheResume[]; onLier: (ficheId: string) => Promise<boolean> }) {
  const { fermer } = useEdition()
  const [choix, setChoix] = useState('')
  const [envoi, setEnvoi] = useState(false)
  return (
    <>
      <EnteteEditeur titre="Lier une de mes fiches" aide="Vos fiches qui n’ont pas encore de client." />
      <div className="grid gap-3">
        <Champ id="lier-fiche" label="Fiche">
          <Selecteur id="lier-fiche" valeur={choix} onChange={setChoix}>
            <option value="">Choisir…</option>
            {mesFiches.map((f) => <option key={f.id} value={f.id}>{f.nom}{f.ville ? `, ${f.ville}` : ''}</option>)}
          </Selecteur>
        </Champ>
        <button
          type="button" className="cs-btn cs-btn-primary w-fit" disabled={!choix || envoi}
          onClick={async () => {
            setEnvoi(true)
            if (await onLier(choix)) void fermer()
            else setEnvoi(false)
          }}
        >
          {envoi ? 'Enregistrement…' : 'Lier la fiche'}
        </button>
      </div>
    </>
  )
}
