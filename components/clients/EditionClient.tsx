'use client'

import { createContext, useCallback, useContext, useId, useMemo, useState } from 'react'
import ActionsContact from './ActionsContact'
import ChampsPersonne from './ChampsPersonne'
import CriteresClient, { type PartieCriteres } from './CriteresClient'
import PastilleStatut from './PastilleStatut'
import { Alerte, Puce, decritPar, styleErreur } from './champs'
import { AjoutPersonne, BandeauACompleter, ChoixCharge, useCriteresEnregistres, usePersonneEnregistree } from './saisiesClient'
import { ErreurBloc, useBloc } from '@/components/suivi/blocs'
import {
  ChampModifiable, EnteteEditeur, PanneauModification, SectionPanneau, TitreModifiable, useEdition, useFermetureApresChoix,
} from '@/components/suivi/edition'
import type { Colonne } from '@/components/ui/tableau'
import type { Compte } from '@/lib/supabase/charge'
import {
  LIMITES_CLIENT, erreurDateSignature, erreurNomClient, messageErreurClient, modifierClient, nomPersonne, peutModifierClient,
  peutReattribuerClient, sansChargeActif,
  type Client, type Personne,
} from '@/lib/supabase/clients'
import { LIBELLES_EXPLOITATION, LIBELLES_STATUT_CLIENT, STATUTS_CLIENT, type StatutClient } from '@/lib/data/suivi'
import type { Ville } from '@/lib/data/villes'
import { aujourdhuiParis, dateLongue } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'
import { afficherTelephone } from '@/lib/utils/telephone'

// Modification rapide de la liste des clients (cartes et tableau ; docs/v2/modification-rapide) :
// chaque info d'une carte ou d'une ligne se modifie sur place (components/suivi/edition.tsx),
// avec les écritures et les contrôles de la fiche (saisiesClient.tsx, lib/supabase/clients.ts).
// Le nom ouvre la fiche ; le crayon à côté ouvre le panneau de toutes les infos.

export type ChampClient = 'nom' | 'statut' | 'personne' | 'charge' | 'criteres' | 'signature' | 'a_completer'

/** Ce que la page des clients prête aux cartes, aux lignes et au panneau. */
export interface ListeClients {
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  /** Statut affiché (vue clients_liste) : déduit des opérations, sinon le statut saisi. */
  statutDe: (c: Client) => string
  /** Je suis intervenant de l'une de ses opérations (clientsOuJInterviens). */
  intervient: (c: Client) => boolean
  /** Fusionne ce qui vient d'être enregistré dans la liste affichée. */
  majClient: (id: string, m: Partial<Client> | ((c: Client) => Partial<Client>)) => void
  /** Après un changement de statut saisi : relit les statuts affichés. */
  relireStatuts: () => void
  /** Ouvre le panneau du client, sur un champ (petit écran, crayon). */
  ouvrirPanneau: (c: Client, champ: ChampClient | null) => void
  /** Garde le client affiché pendant qu'on le modifie, même s'il ne répond plus aux filtres. */
  epingler: (id: string, oui: boolean) => void
}

export const ContexteListeClients = createContext<ListeClients | null>(null)

function useListe(): ListeClients {
  const l = useContext(ContexteListeClients)
  if (!l) throw new Error('Carte ou ligne de client hors de la liste des clients')
  return l
}

function droits(c: Client, l: ListeClients) {
  return {
    peutModifier: peutModifierClient(c.chargeId, l.moi, l.comptes, l.intervient(c)),
    peutReattribuer: peutReattribuerClient(c.chargeId, l.moi, l.comptes),
  }
}

function raisonLecture(c: Client, l: ListeClients): string {
  if (l.moi && !l.moi.actif) return 'Votre compte n’est pas activé.'
  const charge = l.comptes.find((x) => x.id === c.chargeId)
  return `Seuls ${charge ? `son chargé (${charge.nom})` : 'son chargé'}, les intervenants de ses opérations et les admins modifient ce client.`
}

function nomsVilles(c: Client, villes: Ville[]): string[] {
  return [...villes.filter((v) => c.villeIds.includes(v.id)).map((v) => v.nom), ...c.villesHorsCatalogue]
}

/** « 180 000 € · LLD, LCD · Reims, Troyes », comme la carte l'a toujours affiché. */
function texteCriteres(c: Client, villes: Ville[]): string | null {
  const v = nomsVilles(c, villes)
  const morceaux = [
    c.budget !== null ? euros(c.budget) : null,
    c.exploitations.length ? c.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') : null,
    c.villeIndifferente ? ['Ville : peu importe', ...v].join(', ') : v.length ? v.join(', ') : null,
  ].filter(Boolean)
  return morceaux.length ? morceaux.join(' · ') : null
}

// ─── Éditeurs ─────────────────────────────────────────────────────────────────
// Chacun s'enregistre seul (useBloc), dans une fenêtre ou dans le panneau (useEdition).

function EditeurNom({ client }: { client: Client }) {
  const id = useId()
  const { inscrire } = useEdition()
  const { majClient } = useListe()
  const [nom, setNom] = useState(client.nom)
  const erreurSaisie = erreurNomClient(nom)
  const payload = useMemo(() => (erreurSaisie ? null : { nom: nom.trim() }), [erreurSaisie, nom])
  const enregistrer = useCallback(async (p: { nom: string }) => {
    await modifierClient(client.id, p)
    majClient(client.id, p)
  }, [client.id, majClient])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire, messageErreurClient)
  return (
    <>
      <EnteteEditeur titre="Nom affiché" statut={statut} aCorriger={!!erreurSaisie} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-nom`} className="sr-only">Nom affiché du client</label>
      <input
        id={`${id}-nom`} value={nom} onChange={(e) => setNom(e.target.value)}
        maxLength={LIMITES_CLIENT.nom} autoComplete="off" className="cs-input"
        aria-invalid={erreurSaisie ? true : undefined} aria-describedby={decritPar(`${id}-nom`, erreurSaisie)} style={styleErreur(erreurSaisie)}
      />
      {erreurSaisie && <p id={`${id}-nom-erreur`} className="mt-1.5 text-[11.5px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

function EditeurStatut({ client }: { client: Client }) {
  const { inscrire } = useEdition()
  const { majClient, relireStatuts, statutDe } = useListe()
  const [saisi, setSaisi] = useState<StatutClient>(client.statut)
  // Statut affiché à l'ouverture : il diffère du statut saisi quand des opérations en cours le déduisent
  const [affiche] = useState(() => statutDe(client))
  const deduit = affiche !== client.statut
  const payload = useMemo(() => ({ statut: saisi }), [saisi])
  const enregistrer = useCallback(async (p: { statut: StatutClient }) => {
    await modifierClient(client.id, p)
    majClient(client.id, p)
    relireStatuts()
  }, [client.id, majClient, relireStatuts])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire, messageErreurClient)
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

function EditeurPersonne({ client }: { client: Client }) {
  const { majClient } = useListe()
  const principale = client.personnes[0] ?? null
  if (!principale) {
    return (
      <>
        <EnteteEditeur titre="Personne principale" aide="Aucune personne enregistrée pour ce client." />
        <AjoutPersonne
          clientId={client.id} principale
          onAjoutee={(p) => majClient(client.id, (c) => ({ personnes: [p, ...c.personnes] }))}
        />
      </>
    )
  }
  return <EditeurPersonneExistante key={principale.id} client={client} personne={principale} />
}

function EditeurPersonneExistante({ client, personne }: { client: Client; personne: Personne }) {
  const { inscrire } = useEdition()
  const { majClient } = useListe()
  const autres = client.personnes.length - 1
  const onEnregistree = useCallback((colonnes: Pick<Personne, 'prenom' | 'nom' | 'email' | 'telephone'>) =>
    majClient(client.id, (c) => ({ personnes: c.personnes.map((p) => (p.id === personne.id ? { ...p, ...colonnes } : p)) })),
  [client.id, personne.id, majClient])
  const { saisie, setSaisie, aCorriger, valide, statut, enregistrerMaintenant, erreur } = usePersonneEnregistree(personne, inscrire, onEnregistree)
  return (
    <>
      <EnteteEditeur
        titre={personne.principale ? 'Personne principale' : 'Personne'} statut={statut} aCorriger={aCorriger} onReessayer={enregistrerMaintenant}
        aide={autres > 0 ? `${autres} autre${autres > 1 ? 's' : ''} personne${autres > 1 ? 's' : ''} : sur la fiche du client.` : undefined}
      />
      <ChampsPersonne id={`personne-rapide-${personne.id}`} valeur={saisie} onChange={setSaisie} />
      <div className="mt-3"><ActionsContact personne={valide} /></div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

function EditeurCharge({ client }: { client: Client }) {
  const { toutEnregistrer } = useEdition()
  const liste = useListe()
  return (
    <>
      <EnteteEditeur titre="Chargé" />
      <ChoixCharge
        client={client} moi={liste.moi} comptes={liste.comptes} peutReattribuer={droits(client, liste).peutReattribuer}
        toutEnregistrer={toutEnregistrer} onReattribue={(chargeId) => liste.majClient(client.id, { chargeId })}
      />
    </>
  )
}

function EditeurCriteres({ client, parties }: { client: Client; parties?: PartieCriteres[] }) {
  const id = useId()
  const { inscrire } = useEdition()
  const { villes, majClient } = useListe()
  const onEnregistre = useCallback((m: Partial<Client>) => majClient(client.id, m), [client.id, majClient])
  const { saisie, setSaisie, aCorriger, statut, enregistrerMaintenant, erreur } = useCriteresEnregistres(client, inscrire, onEnregistre)
  return (
    <>
      <EnteteEditeur titre={parties ? 'Critères' : 'Critères de recherche'} statut={statut} aCorriger={aCorriger} onReessayer={enregistrerMaintenant} />
      <CriteresClient id={`criteres-${id}`} valeur={saisie} onChange={setSaisie} villes={villes} parties={parties} />
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

function EditeurSignature({ client }: { client: Client }) {
  const id = useId()
  const { inscrire } = useEdition()
  const { majClient } = useListe()
  const [initiale] = useState(client.dateSignature ?? '')
  const [date, setDate] = useState(initiale)
  const erreurSaisie = erreurDateSignature(date, initiale, client.typeClient)
  const payload = useMemo(() => (erreurSaisie ? null : { dateSignature: date || null }), [erreurSaisie, date])
  const enregistrer = useCallback(async (p: { dateSignature: string | null }) => {
    await modifierClient(client.id, p)
    majClient(client.id, p)
  }, [client.id, majClient])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire, messageErreurClient)
  return (
    <>
      <EnteteEditeur titre="Date de signature du contrat" statut={statut} aCorriger={!!erreurSaisie} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-date`} className="sr-only">Date de signature du contrat</label>
      <input
        id={`${id}-date`} type="date" value={date} max={aujourdhuiParis()} onChange={(e) => setDate(e.target.value)}
        aria-invalid={erreurSaisie ? true : undefined} aria-describedby={decritPar(`${id}-date`, erreurSaisie)} style={styleErreur(erreurSaisie)}
        className="cs-input text-left [&::-webkit-date-and-time-value]:text-left"
      />
      {erreurSaisie && <p id={`${id}-date-erreur`} className="mt-1.5 text-[11.5px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

function EditeurACompleter({ client }: { client: Client }) {
  const { fermer } = useEdition()
  const { majClient } = useListe()
  return (
    <>
      <EnteteEditeur titre="À compléter" />
      <BandeauACompleter client={client} lectureSeule={false} onComplete={() => { majClient(client.id, { aCompleter: false }); void fermer() }} />
    </>
  )
}

// ─── Panneau de toutes les infos (petit écran, crayon) ───────────────────────

export function PanneauClient({ client, champ, onFermer }: { client: Client; champ: ChampClient | null; onFermer: () => void }) {
  const liste = useListe()
  const { peutModifier } = droits(client, liste)
  return (
    <PanneauModification
      ouvert onOuvert={(o) => { if (!o) onFermer() }}
      titre={client.nom} description="Chaque info s’enregistre seule." lienFiche={`/clients/${client.id}`} champ={champ}
    >
      {!peutModifier ? (
        <Alerte ton="attention">Lecture seule : {raisonLecture(client, liste).replace(/^S/, 's')}</Alerte>
      ) : (
        <>
          <SectionPanneau champ="nom"><EditeurNom client={client} /></SectionPanneau>
          <SectionPanneau champ="statut"><EditeurStatut client={client} /></SectionPanneau>
          <SectionPanneau champ="personne"><EditeurPersonne client={client} /></SectionPanneau>
          <SectionPanneau champ="charge"><EditeurCharge client={client} /></SectionPanneau>
          <SectionPanneau champ="criteres"><EditeurCriteres client={client} /></SectionPanneau>
          <SectionPanneau champ="signature"><EditeurSignature client={client} /></SectionPanneau>
          {client.aCompleter && <SectionPanneau champ="a_completer"><EditeurACompleter client={client} /></SectionPanneau>}
        </>
      )}
    </PanneauModification>
  )
}

// ─── Carte ────────────────────────────────────────────────────────────────────

/** Nom du client (lien vers sa fiche) et, à côté, le crayon du panneau ou le cadenas de la lecture seule. */
function TitreClient({ client, as = 'h2' }: { client: Client; as?: 'h2' | 'span' }) {
  const liste = useListe()
  return (
    <TitreModifiable
      href={`/clients/${client.id}`} titre={client.nom} balise={as} modifiable={droits(client, liste).peutModifier}
      libellePanneau={`Modifier les infos de ${client.nom}`} onPanneau={() => liste.ouvrirPanneau(client, null)}
      raisonLecture={raisonLecture(client, liste)}
    />
  )
}

function TextePersonne({ client }: { client: Client }) {
  const principale = client.personnes[0]
  const autres = client.personnes.length - 1
  if (!principale) return <span className="cs-hint">Aucune personne enregistrée</span>
  return (
    <span className="text-[13px] leading-snug" style={{ color: 'var(--cs-ink)' }}>
      {nomPersonne(principale) || 'Personne sans nom'}
      {principale.telephone && <span className="tabular-nums" style={{ color: 'var(--cs-mist)' }}> · <span className="whitespace-nowrap">{afficherTelephone(principale.telephone)}</span></span>}
      {autres > 0 && <span style={{ color: 'var(--cs-mist)' }}> · +{autres} personne{autres > 1 ? 's' : ''}</span>}
    </span>
  )
}

function TexteCharge({ client, liste }: { client: Client; liste: ListeClients }) {
  const charge = liste.comptes.find((c) => c.id === client.chargeId)
  if (sansChargeActif(client.chargeId, liste.comptes)) {
    return (
      <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>
        Sans chargé{charge ? ` (${charge.nom}, compte inactif)` : ''}
      </span>
    )
  }
  return <span className="font-semibold" style={{ color: 'var(--cs-ink)' }}>{charge?.nom}{charge?.id === liste.moi?.id ? ' (vous)' : ''}</span>
}

export function CarteClient({ client }: { client: Client }) {
  const liste = useListe()
  const { peutModifier } = droits(client, liste)
  const lectureSeule = !peutModifier
  const panneau = (champ: ChampClient) => () => liste.ouvrirPanneau(client, champ)
  const epingler = (o: boolean) => liste.epingler(client.id, o)
  const criteres = texteCriteres(client, liste.villes)

  return (
    <article className="cs-card flex h-full flex-col gap-2.5 p-[18px]" aria-label={client.nom}>
      <div className="flex items-start justify-between gap-3">
        <TitreClient client={client} />
        <ChampModifiable
          libelle="Statut" lectureSeule={lectureSeule} largeur={320} onOuvert={epingler} surPetitEcran={panneau('statut')}
          valeur={<PastilleStatut statut={liste.statutDe(client)} />}
          contenu={() => <EditeurStatut client={client} />}
          className="shrink-0"
        />
      </div>

      <ChampModifiable
        bloc libelle="Personne principale" lectureSeule={lectureSeule} largeur={440} onOuvert={epingler} surPetitEcran={panneau('personne')}
        valeur={<TextePersonne client={client} />}
        contenu={() => <EditeurPersonne client={client} />}
      />

      <ChampModifiable
        bloc libelle="Chargé" lectureSeule={lectureSeule} largeur={400} onOuvert={epingler} surPetitEcran={panneau('charge')}
        valeur={<span className="text-[12.5px]" style={{ color: 'var(--cs-mist)' }}>Chargé : <TexteCharge client={client} liste={liste} /></span>}
        contenu={() => <EditeurCharge client={client} />}
      />

      <ChampModifiable
        bloc libelle="Critères de recherche" lectureSeule={lectureSeule} largeur={480} onOuvert={epingler} surPetitEcran={panneau('criteres')}
        className="mt-auto"
        valeur={<span className="text-[12.5px] leading-snug" style={{ color: criteres ? 'var(--cs-ink)' : 'var(--cs-mist)' }}>{criteres ?? 'Critères à renseigner'}</span>}
        contenu={() => <EditeurCriteres client={client} />}
      />

      {client.aCompleter && (
        <div>
          <ChampModifiable
            libelle="À compléter" lectureSeule={lectureSeule} largeur={360} onOuvert={epingler} surPetitEcran={panneau('a_completer')}
            valeur={(
              <span className="cs-pill w-fit" style={{ backgroundColor: 'var(--cs-gold-wash)', color: 'var(--cs-gold-deep)' }}>
                <i aria-hidden="true" />
                À compléter
              </span>
            )}
            contenu={() => <EditeurACompleter client={client} />}
          />
        </div>
      )}
    </article>
  )
}

// ─── Tableau ──────────────────────────────────────────────────────────────────

/** Colonnes du tableau des clients : chaque cellule se modifie sur place, le nom ouvre la fiche. */
export function colonnesClients(liste: ListeClients): Colonne<Client>[] {
  const nomCharge = (c: Client) => (sansChargeActif(c.chargeId, liste.comptes) ? null : liste.comptes.find((x) => x.id === c.chargeId)?.nom ?? null)
  const villesDe = (c: Client) => nomsVilles(c, liste.villes).join(', ')
  const cellule = (c: Client, props: Omit<Parameters<typeof ChampModifiable>[0], 'lectureSeule' | 'onOuvert' | 'bloc'>) => (
    <ChampModifiable {...props} bloc lectureSeule={!droits(c, liste).peutModifier} onOuvert={(o) => liste.epingler(c.id, o)} />
  )
  const vide = <span style={{ color: 'var(--cs-mist)' }}>—</span>
  return [
    { cle: 'nom', libelle: 'Client', tri: (c) => c.nom, rendu: (c) => <TitreClient client={c} as="span" /> },
    {
      cle: 'statut', libelle: 'Statut', largeur: 'w-[150px]',
      tri: (c) => LIBELLES_STATUT_CLIENT[liste.statutDe(c) as StatutClient] ?? liste.statutDe(c),
      rendu: (c) => cellule(c, { libelle: 'Statut', largeur: 320, valeur: <PastilleStatut statut={liste.statutDe(c)} />, contenu: () => <EditeurStatut client={c} /> }),
    },
    {
      cle: 'personne', libelle: 'Personne', tri: (c) => (c.personnes[0] ? nomPersonne(c.personnes[0]) || null : null),
      rendu: (c) => cellule(c, {
        libelle: 'Personne principale', largeur: 440,
        valeur: c.personnes[0] ? (
          <span>
            {nomPersonne(c.personnes[0]) || 'Sans nom'}
            {c.personnes[0].telephone && <span className="block whitespace-nowrap text-[12px] tabular-nums" style={{ color: 'var(--cs-mist)' }}>{afficherTelephone(c.personnes[0].telephone)}</span>}
          </span>
        ) : <span style={{ color: 'var(--cs-mist)' }}>Aucune</span>,
        contenu: () => <EditeurPersonne client={c} />,
      }),
    },
    {
      cle: 'charge', libelle: 'Chargé', tri: (c) => nomCharge(c) || null,
      rendu: (c) => cellule(c, {
        libelle: 'Chargé', largeur: 400,
        valeur: nomCharge(c)
          ? <span>{nomCharge(c)}{c.chargeId === liste.moi?.id ? ' (vous)' : ''}</span>
          : <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>Sans chargé</span>,
        contenu: () => <EditeurCharge client={c} />,
      }),
    },
    {
      cle: 'budget', libelle: 'Budget', tri: (c) => c.budget, droite: true,
      rendu: (c) => cellule(c, { libelle: 'Budget', largeur: 320, className: 'justify-end', valeur: c.budget !== null ? euros(c.budget) : vide, contenu: () => <EditeurCriteres client={c} parties={['budget']} /> }),
    },
    {
      cle: 'exploitation', libelle: 'Exploitation', tri: (c) => c.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') || null,
      rendu: (c) => cellule(c, {
        libelle: 'Exploitations recherchées', largeur: 360,
        valeur: c.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') || vide,
        contenu: () => <EditeurCriteres client={c} parties={['exploitations']} />,
      }),
    },
    {
      cle: 'villes', libelle: 'Villes', tri: (c) => (c.villeIndifferente ? 'Peu importe' : villesDe(c) || null),
      rendu: (c) => cellule(c, {
        libelle: 'Villes recherchées', largeur: 480,
        valeur: c.villeIndifferente ? 'Peu importe' : villesDe(c) || vide,
        contenu: () => <EditeurCriteres client={c} parties={['villes']} />,
      }),
    },
    {
      cle: 'signature', libelle: 'Signature', tri: (c) => c.dateSignature, droite: true,
      rendu: (c) => cellule(c, {
        libelle: 'Date de signature', largeur: 300, className: 'justify-end whitespace-nowrap',
        valeur: c.dateSignature ? dateLongue(c.dateSignature) : vide,
        contenu: () => <EditeurSignature client={c} />,
      }),
    },
  ]
}
