'use client'

import { createContext, useCallback, useContext, useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRightIcon, CalendarPlusIcon, ClockIcon, ListChecksIcon, UserPlusIcon } from 'lucide-react'
import { BoutonsAvancement } from './BoutonsAvancement'
import { ChoixReferent } from './EquipeOperation'
import { PastilleEtape, PastilleStatutOperation } from './PastilleEtape'
import { Puce, Selecteur, decritPar, styleErreur } from '@/components/clients/champs'
import { ErreurBloc, useBloc } from '@/components/suivi/blocs'
import {
  COIN_CARTE, ChampModifiable, CrayonOuCadenas, EnteteEditeur, LIEN_CARTE, PanneauModification, SectionPanneau, TitreModifiable, useEdition,
  useFenetres, useFermetureApresChoix, type PropsActionTitre,
} from '@/components/suivi/edition'
import { Initiales } from '@/components/ui/initiales'
import type { Colonne } from '@/components/ui/tableau'
import { AJOUTER_DATE, datesACompleter, texteEcheanceCourt } from '@/lib/data/listeOperations'
import type { Compte } from '@/lib/supabase/charge'
import {
  LIBELLES_DATE, LIBELLES_ETAPE, LIBELLES_MOTIF_ABANDON, LIBELLES_STATUT_OPERATION, MOTIFS_ABANDON_SAISIS, etapeSuivante, rangEtape,
  type DateOperation, type Etape, type MotifAbandon,
} from '@/lib/data/suivi'
import { LIBELLES_TYPE_BIEN, TYPES_BIEN_OPERATION } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import {
  LIMITES_OPERATION, dateDeLaLigne, erreurAdresseOperation, erreurVilleAutre, messageErreurOperation, mettreEnStandby,
  modifierOperation, peutChangerReferent, prochaineEcheance, reprendre, texteDerniereActivite, texteEcheance,
  type ColonnesOperation, type LigneTableau,
} from '@/lib/supabase/operations'
import { dateLongue } from '@/lib/utils/dates'

// Modification rapide des opérations (colonnes, cartes et liste ; docs/v2/modification-rapide) :
// adresse, ville, type de bien, référent, date de la prochaine échéance, dates à compléter, « Projet supp. » et motif
// d'abandon se modifient sur place (components/suivi/edition.tsx), avec les écritures et les
// contrôles de la fiche. L'étape et le statut passent par les mêmes actions que la fiche
// (BoutonsAvancement) : le changement d'étape garde sa feuille et ses dates (spécification,
// principe 2). L'adresse ouvre la fiche ; le crayon, le panneau de toutes les infos. Sur téléphone, toute
// la carte ouvre la fiche.

export const SANS_REFERENT = 'Sans référent'

/** Ce que la page des opérations prête aux cartes, aux lignes et au panneau. */
export interface ListeOperations {
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  /** Droits de la base (option 2) : chargé du client, intervenants de ses opérations, admins. */
  peutModifier: (o: LigneTableau) => boolean
  /** Écrit des colonnes de l'opération, les reporte dans la liste, puis relit la liste. */
  enregistrer: (id: string, colonnes: ColonnesOperation) => Promise<void>
  /** Feuille d'étape (opération complète chargée à la demande). */
  ouvrirEtape: (o: LigneTableau, cible: Etape | null) => void
  ouvrirAbandon: (o: LigneTableau) => void
  /** Action explicite (standby, référent…) : écriture, message, relecture. Vrai si tout a réussi. */
  agir: (o: LigneTableau, action: () => Promise<unknown>, texte: string) => Promise<boolean>
  /** « Rejoindre l'opération pour la modifier ». */
  rejoindre: (o: LigneTableau) => Promise<void>
  ouvrirPanneau: (o: LigneTableau) => void
  /** Garde l'opération affichée pendant qu'on la modifie, même si elle ne répond plus aux filtres. */
  epingler: (id: string, oui: boolean) => void
}

export const ContexteListeOperations = createContext<ListeOperations | null>(null)

function useListe(): ListeOperations {
  const l = useContext(ContexteListeOperations)
  if (!l) throw new Error('Carte ou ligne d’opération hors de la liste des opérations')
  return l
}

function raisonLecture(l: ListeOperations): string {
  return l.moi && !l.moi.actif
    ? 'Votre compte n’est pas activé.'
    : 'Seuls le chargé du client, ses intervenants et les admins modifient cette opération.'
}

// ─── Éditeurs ─────────────────────────────────────────────────────────────────

/** Enregistrement d'un éditeur : colonnes envoyées à la base par la page (écriture, report, relecture). */
function useEnregistrer(o: LigneTableau) {
  const { enregistrer } = useListe()
  return useCallback((colonnes: ColonnesOperation) => enregistrer(o.id, colonnes), [o.id, enregistrer])
}

function EditeurAdresse({ o }: { o: LigneTableau }) {
  const id = useId()
  const { inscrire } = useEdition()
  const [adresse, setAdresse] = useState(o.adresse)
  const erreurSaisie = erreurAdresseOperation(adresse)
  const payload = useMemo<ColonnesOperation | null>(() => (erreurSaisie ? null : { adresse: adresse.trim() }), [erreurSaisie, adresse])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, useEnregistrer(o), inscrire, messageErreurOperation)
  return (
    <>
      <EnteteEditeur titre="Adresse" statut={statut} aCorriger={!!erreurSaisie} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-adresse`} className="sr-only">Adresse du bien</label>
      <input
        id={`${id}-adresse`} value={adresse} onChange={(e) => setAdresse(e.target.value)} maxLength={LIMITES_OPERATION.adresse}
        autoComplete="off" className="cs-input"
        aria-invalid={erreurSaisie ? true : undefined} aria-describedby={decritPar(`${id}-adresse`, erreurSaisie)} style={styleErreur(erreurSaisie)}
      />
      {erreurSaisie && <p id={`${id}-adresse-erreur`} className="mt-1.5 text-[13px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

const AUTRE_VILLE = '__autre'

function EditeurVille({ o }: { o: LigneTableau }) {
  const id = useId()
  const { inscrire } = useEdition()
  const { villes } = useListe()
  // La vue donne le nom de la ville hors catalogue quand ville_id est vide
  const [autreInitiale] = useState(o.villeId ? '' : o.villeNom ?? '')
  const [choix, setChoix] = useState(o.villeId ?? (autreInitiale ? AUTRE_VILLE : ''))
  const [autre, setAutre] = useState(autreInitiale)
  const erreurSaisie = choix === AUTRE_VILLE ? erreurVilleAutre(autre) : null
  const payload = useMemo<ColonnesOperation | null>(() => (erreurSaisie ? null : {
    ville_id: choix && choix !== AUTRE_VILLE ? choix : null,
    ville_autre: choix === AUTRE_VILLE ? autre.trim() : null,
  }), [erreurSaisie, choix, autre])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, useEnregistrer(o), inscrire, messageErreurOperation)
  const fermerApresChoix = useFermetureApresChoix(choix)
  return (
    <>
      <EnteteEditeur titre="Ville" statut={statut} aCorriger={!!erreurSaisie} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-ville`} className="sr-only">Ville du bien</label>
      <Selecteur id={`${id}-ville`} valeur={choix} onChange={(v) => { setChoix(v); if (v !== AUTRE_VILLE) fermerApresChoix() }}>
        <option value="">Non renseignée</option>
        {villes.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
        <option value={AUTRE_VILLE}>Autre ville, hors catalogue</option>
      </Selecteur>
      {choix === AUTRE_VILLE && (
        <div className="mt-3 grid gap-1.5">
          <label htmlFor={`${id}-autre`} className="cs-field-label">Ville hors catalogue</label>
          <input
            id={`${id}-autre`} value={autre} onChange={(e) => setAutre(e.target.value)} maxLength={LIMITES_OPERATION.villeAutre}
            autoComplete="off" className="cs-input"
            aria-invalid={erreurSaisie ? true : undefined} aria-describedby={decritPar(`${id}-autre`, erreurSaisie)} style={styleErreur(erreurSaisie)}
          />
          {erreurSaisie && <p id={`${id}-autre-erreur`} className="text-[13px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
        </div>
      )}
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

function EditeurTypeBien({ o }: { o: LigneTableau }) {
  const id = useId()
  const { inscrire } = useEdition()
  const [type, setType] = useState(o.typeBien ?? '')
  const payload = useMemo<ColonnesOperation>(() => ({ type_bien: type || null }), [type])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, useEnregistrer(o), inscrire, messageErreurOperation)
  const fermerApresChoix = useFermetureApresChoix(type)
  return (
    <>
      <EnteteEditeur titre="Type de bien" statut={statut} onReessayer={enregistrerMaintenant} />
      <label htmlFor={`${id}-type`} className="sr-only">Type de bien</label>
      <Selecteur id={`${id}-type`} valeur={type} onChange={(v) => { setType(v); fermerApresChoix() }}>
        <option value="">Non renseigné</option>
        {TYPES_BIEN_OPERATION.map((t) => <option key={t} value={t}>{LIBELLES_TYPE_BIEN[t]}</option>)}
      </Selecteur>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

function EditeurProjetSupp({ o }: { o: LigneTableau }) {
  const { inscrire } = useEdition()
  const [oui, setOui] = useState(o.projetSupp)
  const payload = useMemo<ColonnesOperation>(() => ({ projet_supp: oui }), [oui])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, useEnregistrer(o), inscrire, messageErreurOperation)
  const fermerApresChoix = useFermetureApresChoix(oui)
  return (
    <>
      <EnteteEditeur titre="Projet supp." aide="Deuxième projet d’un client." statut={statut} onReessayer={enregistrerMaintenant} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Projet supp.">
        <Puce actif={oui} onClick={() => { setOui(true); fermerApresChoix() }}>Oui</Puce>
        <Puce actif={!oui} onClick={() => { setOui(false); fermerApresChoix() }}>Non</Puce>
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

/** La date qui porte la prochaine échéance (« Acte dans 12 j » : l'acte prévu), figée à l'ouverture. */
function EditeurEcheance({ o }: { o: LigneTableau }) {
  const [cle] = useState(() => prochaineEcheance(o)?.cle ?? null)
  if (!cle) return null
  return <EditeurDate o={o} cle={cle} />
}

/** Une date de l'opération : celle de la prochaine échéance, ou une date à compléter (« + Fin des travaux »). */
function EditeurDate({ o, cle }: { o: LigneTableau; cle: DateOperation }) {
  const id = useId()
  const { inscrire } = useEdition()
  const [date, setDate] = useState(dateDeLaLigne(o, cle) ?? '')
  const [renseignee] = useState(!!date)
  const payload = useMemo(() => ({ [cle]: date || null }) as ColonnesOperation, [cle, date])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, useEnregistrer(o), inscrire, messageErreurOperation)
  return (
    <>
      <EnteteEditeur
        titre={LIBELLES_DATE[cle]} statut={statut} onReessayer={enregistrerMaintenant}
        aide={cle !== 'date_limite_pret' ? undefined : renseignee
          ? 'C’est une date du compromis : la changer suppose un avenant signé par les parties.'
          : 'La date fixée par le compromis pour obtenir le prêt.'}
      />
      <label htmlFor={`${id}-date`} className="sr-only">{LIBELLES_DATE[cle]}</label>
      <input id={`${id}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="cs-input text-left [&::-webkit-date-and-time-value]:text-left" />
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

function EditeurMotif({ o }: { o: LigneTableau }) {
  const { inscrire } = useEdition()
  const [motif, setMotif] = useState<MotifAbandon | null>(o.motifAbandon)
  const payload = useMemo<ColonnesOperation | null>(() => (motif ? { motif_abandon: motif } : null), [motif])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, useEnregistrer(o), inscrire, messageErreurOperation)
  const fermerApresChoix = useFermetureApresChoix(motif)
  return (
    <>
      <EnteteEditeur
        titre="Motif d’abandon" statut={statut} onReessayer={enregistrerMaintenant}
        aide={o.motifAbandon === 'archive_notion' ? 'Repris de Notion (« Archivé dans Notion ») : un autre motif le remplace.' : undefined}
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Motif d’abandon">
        {MOTIFS_ABANDON_SAISIS.map((m) => (
          <Puce key={m} actif={motif === m} onClick={() => { setMotif(m); fermerApresChoix() }}>{LIBELLES_MOTIF_ABANDON[m]}</Puce>
        ))}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

/** Étape et statut : les actions de l'en-tête de la fiche. Chacune ferme d'abord la fenêtre ou le panneau. */
function EditeurAvancement({ o }: { o: LigneTableau }) {
  const { fermer } = useEdition()
  const liste = useListe()
  const puis = (action: () => void) => async () => { if (await fermer()) action() }
  return (
    <>
      <EnteteEditeur
        titre="Étape et statut"
        aide={`Étape : ${LIBELLES_ETAPE[o.etape]}${o.statut !== 'en_cours' && o.statut !== 'terminee' ? `, ${LIBELLES_STATUT_OPERATION[o.statut]}` : ''}.`}
      />
      <div className="flex flex-wrap gap-2">
        <BoutonsAvancement
          etape={o.etape} statut={o.statut}
          onEtape={(cible) => void puis(() => liste.ouvrirEtape(o, cible))()}
          onStandby={puis(() => { void liste.agir(o, () => mettreEnStandby(o.id), `Standby · ${o.adresse}`) })}
          onReprendre={puis(() => { void liste.agir(o, () => reprendre(o.id), `${o.statut === 'abandonnee' ? 'Rouverte' : 'Reprise'} · ${o.adresse}`) })}
          onAbandonner={puis(() => liste.ouvrirAbandon(o))}
        />
      </div>
    </>
  )
}

function EditeurReferent({ o, affiche }: { o: LigneTableau; affiche?: string }) {
  const { fermer } = useEdition()
  const liste = useListe()
  const referent = liste.comptes.find((c) => c.id === o.chargeId) ?? null
  const peutChanger = peutChangerReferent(o.chargeId, liste.moi, liste.comptes, liste.peutModifier(o))
  return (
    <>
      <EnteteEditeur titre="Référent" />
      <p className="text-[14px] font-medium" style={{ color: 'var(--cs-ink)' }}>
        {referent ? <>{referent.nom}{referent.id === liste.moi?.id ? ' (vous)' : ''}</> : affiche ?? 'Aucun référent'}
      </p>
      {peutChanger ? (
        <ChoixReferent
          className="mt-3" chargeId={o.chargeId} moi={liste.moi} comptes={liste.comptes}
          onConfier={async (chargeId) => {
            const nom = liste.comptes.find((c) => c.id === chargeId)?.nom ?? 'nouveau référent'
            const ok = await liste.agir(o, () => modifierOperation(o.id, { charge_id: chargeId }), `Référent : ${nom} · ${o.adresse}`)
            if (ok) void fermer()
            return ok
          }}
        />
      ) : (
        <p className="cs-hint mt-2">Seuls le référent en place et les admins confient cette opération à quelqu’un d’autre.</p>
      )}
    </>
  )
}

// ─── Panneau de toutes les infos (crayon) ─────────────────────────────────────

export function PanneauOperation({ o, onFermer }: { o: LigneTableau; onFermer: () => void }) {
  const liste = useListe()
  // Figées à l'ouverture : une date saisie dans le panneau y reste, même si elle change la prochaine échéance
  const [aEcheance] = useState(() => !!prochaineEcheance(o)?.cle)
  const [manquantes] = useState(() => datesACompleter(o))
  return (
    <PanneauModification
      ouvert onOuvert={(ouvert) => { if (!ouvert) onFermer() }}
      titre={o.adresse} description={`Client : ${o.clientNom} · chaque info s’enregistre seule`} lienFiche={`/operations/${o.id}`}
    >
      {!liste.peutModifier(o) ? (
        <p className="cs-sub pb-2">{raisonLecture(liste)}</p>
      ) : (
        <>
          <SectionPanneau><EditeurAvancement o={o} /></SectionPanneau>
          {aEcheance && <SectionPanneau><EditeurEcheance o={o} /></SectionPanneau>}
          {manquantes.map((cle) => <SectionPanneau key={cle}><EditeurDate o={o} cle={cle} /></SectionPanneau>)}
          <SectionPanneau><EditeurReferent o={o} /></SectionPanneau>
          <SectionPanneau><EditeurAdresse o={o} /></SectionPanneau>
          <SectionPanneau><EditeurVille o={o} /></SectionPanneau>
          <SectionPanneau><EditeurTypeBien o={o} /></SectionPanneau>
          <SectionPanneau><EditeurProjetSupp o={o} /></SectionPanneau>
          {o.statut === 'abandonnee' && <SectionPanneau><EditeurMotif o={o} /></SectionPanneau>}
        </>
      )}
    </PanneauModification>
  )
}

// ─── Carte ────────────────────────────────────────────────────────────────────

/** Ce que le crayon (ou le cadenas) d'une opération sait faire, le même sur une carte et sur une ligne. */
function useActionTitre(o: LigneTableau): Omit<PropsActionTitre, 'className'> {
  const liste = useListe()
  return {
    modifiable: liste.peutModifier(o),
    libellePanneau: `Modifier les infos de ${o.adresse}`,
    onPanneau: () => liste.ouvrirPanneau(o),
    raisonLecture: raisonLecture(liste),
    actionLecture: liste.moi?.actif && (
      <button type="button" className="cs-btn" onClick={() => void liste.rejoindre(o)}>
        <UserPlusIcon size={15} strokeWidth={2} aria-hidden="true" />
        Rejoindre l’opération pour la modifier
      </button>
    ),
  }
}

/** Référent en deux lettres ; « ? » en or quand personne ne l'est. */
function InitialesReferent({ nom }: { nom: string | null }) {
  return (
    <>
      <Initiales nom={nom} titre={nom ? `Référent : ${nom}` : SANS_REFERENT} />
      <span className="sr-only">{nom ?? 'aucun'}</span>
    </>
  )
}

/** « + Fin des travaux » : une date que l'étape demande, à saisir sur place ; en lecture et sur téléphone, un simple rappel. */
function DateACompleter({ o, cle, modifiable, onOuvert }: { o: LigneTableau; cle: DateOperation; modifiable: boolean; onOuvert: (ouvert: boolean) => void }) {
  const nom = AJOUTER_DATE[cle] ?? LIBELLES_DATE[cle]
  if (!modifiable) return <span style={{ color: 'var(--cs-gold-ink)' }}>{nom} à compléter</span>
  return (
    <ChampModifiable
      libelle={nom} largeur={300} onOuvert={onOuvert} contenu={() => <EditeurDate o={o} cle={cle} />}
      valeur={(
        <span className="inline-flex items-start gap-1 align-top" style={{ color: 'var(--cs-gold-ink)' }}>
          <CalendarPlusIcon size={14} strokeWidth={2.1} className="mt-[2.5px] shrink-0" aria-hidden="true" />
          {nom}
        </span>
      )}
    />
  )
}

/** Ce qui presse sur une opération : prochaine échéance, dates à compléter, tâches, à la suite dans la ligne qui les tient. */
function Echeances({ o, lectureSeule, epingler, carte = false, sansIcone = false }: {
  o: LigneTableau
  lectureSeule: boolean
  epingler: (ouvert: boolean) => void
  /** Dans une carte : texte court (« Fin, retard de 24 j »), l'étape est à côté. */
  carte?: boolean
  sansIcone?: boolean
}) {
  const fenetres = useFenetres()
  const echeance = prochaineEcheance(o)
  // Une date en cours de saisie garde sa fenêtre, même enregistrée (elle n'est alors plus « à compléter »)
  const [saisie, setSaisie] = useState<DateOperation | null>(null)
  const manquantes = datesACompleter(o)
  const dates = saisie && !manquantes.includes(saisie) ? [...manquantes, saisie] : manquantes
  return (
    <>
      {echeance && (
        <ChampModifiable
          carte={carte} libelle="Prochaine échéance" lectureSeule={lectureSeule || !echeance.cle} largeur={300} onOuvert={epingler}
          valeur={(
            <span className={`inline-flex items-start gap-1 align-top ${carte ? '' : 'whitespace-nowrap'}`} style={{ color: echeance.alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
              {!sansIcone && <ClockIcon size={14} strokeWidth={2.2} className="mt-[2.5px] shrink-0" aria-hidden="true" />}
              {carte ? texteEcheanceCourt(echeance) : texteEcheance(echeance)}
            </span>
          )}
          contenu={() => <EditeurEcheance o={o} />}
        />
      )}
      {dates.map((cle) => (
        <DateACompleter
          key={cle} o={o} cle={cle} modifiable={!lectureSeule && (!carte || fenetres)}
          onOuvert={(ouvert) => { setSaisie(ouvert ? cle : null); epingler(ouvert) }}
        />
      ))}
      {o.tachesOuvertes > 0 && (
        <span className="inline-flex items-center gap-1" style={{ color: o.tachesEnRetard > 0 ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
          <ListChecksIcon size={14} strokeWidth={2.2} aria-hidden="true" />
          {o.tachesOuvertes} tâche{o.tachesOuvertes > 1 ? 's' : ''}
          {o.tachesEnRetard > 0 && `, ${o.tachesEnRetard} en retard`}
        </span>
      )}
    </>
  )
}

const LIGNE_ECHEANCES = 'flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] font-semibold leading-snug '

/**
 * Crayon et passage à l'étape suivante. À la souris : une petite barre à cheval sur le bord haut de la carte, au survol et
 * au clavier ; elle ne couvre jamais une info de la carte, qui se modifie elle-même d'un clic. Au doigt (qui n'a pas de
 * survol) : toujours visible, en bas à droite, dans une place réservée. Sur téléphone, le crayon seul, dans le coin.
 */
const BARRE_CARTE =
  'flex items-center gap-0.5 sm:absolute sm:right-2 sm:-top-5 sm:z-10 sm:h-[30px] sm:rounded-lg sm:border sm:border-[var(--cs-line)] sm:bg-white sm:px-0.5 ' +
  'sm:shadow-[0_4px_12px_-4px_rgba(14,34,64,.25)] sm:opacity-0 sm:group-hover/carte:opacity-100 sm:group-focus-within/carte:opacity-100 ' +
  'sm:pointer-coarse:bottom-1.5 sm:pointer-coarse:top-auto sm:pointer-coarse:border-0 sm:pointer-coarse:opacity-100 sm:pointer-coarse:shadow-none '

/**
 * Carte d'une opération dans la page des opérations : où, pour qui, et ce qui presse. Ses infos se modifient sur
 * place à partir de 640 px ; sur téléphone, toute la carte ouvre la fiche. `compacte` : colonne étroite (étapes).
 */
export function CarteOperationModifiable({ o, avecEtape, avecClient, compacte = false, titre: Titre = 'h3' }: {
  o: LigneTableau
  avecEtape: boolean
  avecClient: boolean
  compacte?: boolean
  titre?: 'h2' | 'h3'
}) {
  const liste = useListe()
  const fenetres = useFenetres()
  const action = useActionTitre(o)
  const lectureSeule = !action.modifiable
  const epingler = (ouvert: boolean) => liste.epingler(o.id, ouvert)
  const referent = liste.comptes.find((c) => c.id === o.chargeId) ?? null
  const ouverte = o.statut === 'en_cours' || o.statut === 'standby'
  const suivante = etapeSuivante(o.etape)

  return (
    <article
      className={`cs-card group/carte relative flex h-full flex-col gap-1 transition-colors max-sm:has-[a:active]:bg-[var(--cs-ivory)] sm:pointer-coarse:pb-10 ${compacte ? 'p-2.5' : 'p-3.5'}`}
      aria-label={o.adresse}
    >
      <div className="flex items-start gap-2">
        <Titre className="cs-h3 min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
          <Link href={`/operations/${o.id}`} className={LIEN_CARTE} style={{ color: 'var(--cs-navy)' }}>{o.adresse}</Link>
        </Titre>
        <ChampModifiable
          carte libelle="Référent" lectureSeule={lectureSeule} largeur={360} onOuvert={epingler} className="shrink-0 -mb-1.5"
          valeur={<InitialesReferent nom={referent?.nom ?? null} />}
          contenu={() => <EditeurReferent o={o} />}
        />
      </div>

      <p className="cs-sub leading-snug [overflow-wrap:anywhere]">
        {avecClient && (fenetres
          ? <Link href={`/clients/${o.clientId}`} className="hover:underline underline-offset-2">{o.clientNom}</Link>
          : o.clientNom)}
        {avecClient && o.villeNom && ' · '}
        {o.villeNom && (
          <ChampModifiable
            carte libelle="Ville" lectureSeule={lectureSeule} largeur={320} onOuvert={epingler}
            valeur={o.villeNom} contenu={() => <EditeurVille o={o} />}
          />
        )}
      </p>

      {/* Étape, statut et ce qui presse, sur une même ligne quand la place suffit ; le coin est au crayon */}
      <div className={`${LIGNE_ECHEANCES} mt-auto pt-0.5 empty:hidden max-sm:pr-9`}>
        {(avecEtape || o.statut !== 'en_cours') && (
          <ChampModifiable
            carte libelle="Étape et statut" lectureSeule={lectureSeule} largeur={380} onOuvert={epingler}
            valeur={(
              // Onglet Terminées : la date dit plus que la pastille, la même sur toutes les cartes
              !avecEtape && o.statut === 'terminee' && o.dateCloture
                ? <span style={{ color: 'var(--cs-pos)' }}>Terminée le {dateLongue(o.dateCloture)}</span>
                : (
                  <span className="inline-flex flex-wrap gap-1.5 align-top">
                    {avecEtape && <PastilleEtape etape={o.etape} />}
                    <PastilleStatutOperation statut={o.statut} etape={avecEtape ? o.etape : undefined} />
                  </span>
                )
            )}
            contenu={() => <EditeurAvancement o={o} />}
          />
        )}
        {o.projetSupp && (
          <ChampModifiable
            carte libelle="Projet supp." lectureSeule={lectureSeule} largeur={300} onOuvert={epingler}
            valeur={<span className="cs-pill" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)', border: '1px solid var(--cs-line)' }}>Projet supp.</span>}
            contenu={() => <EditeurProjetSupp o={o} />}
          />
        )}
        {o.statut === 'abandonnee' && o.motifAbandon && (
          <ChampModifiable
            carte libelle="Motif d’abandon" lectureSeule={lectureSeule} largeur={380} onOuvert={epingler}
            valeur={<span className="cs-sub font-medium">{LIBELLES_MOTIF_ABANDON[o.motifAbandon]}</span>}
            contenu={() => <EditeurMotif o={o} />}
          />
        )}
        <Echeances o={o} lectureSeule={lectureSeule} carte sansIcone={compacte} epingler={epingler} />
      </div>

      <div className={BARRE_CARTE}>
        <CrayonOuCadenas {...action} className={COIN_CARTE} />
        {!lectureSeule && ouverte && suivante && (
          <button
            type="button"
            onClick={() => liste.ouvrirEtape(o, suivante)}
            aria-label={`Passer à : ${LIBELLES_ETAPE[suivante]}`}
            title={`Passer à : ${LIBELLES_ETAPE[suivante]}`}
            className="cs-cible hidden h-7 w-7 items-center justify-center rounded-md text-[var(--cs-navy)] transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--cs-navy)] sm:inline-flex"
          >
            <ArrowRightIcon size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  )
}

// ─── Liste (tableau) ──────────────────────────────────────────────────────────

type Onglet = 'en_cours' | 'terminees' | 'abandonnees'

/** Première cellule d'une ligne : l'adresse (lien vers la fiche), le crayon, et la ville. */
function CelluleOperation({ o, ville }: { o: LigneTableau; ville: React.ReactNode }) {
  const action = useActionTitre(o)
  return (
    <div className="min-w-0">
      <TitreModifiable href={`/operations/${o.id}`} titre={o.adresse} balise="span" {...action} />
      {(o.villeNom || action.modifiable) && <div className="text-[13px]" style={{ color: 'var(--cs-mist)' }}>{ville}</div>}
    </div>
  )
}

/** Colonnes du tableau des opérations : les cellules se modifient sur place, l'adresse ouvre la fiche. */
export function colonnesOperations(liste: ListeOperations, onglet: Onglet, chargeCompte: (o: LigneTableau) => string): Colonne<LigneTableau>[] {
  const cellule = (o: LigneTableau, props: Omit<Parameters<typeof ChampModifiable>[0], 'lectureSeule' | 'onOuvert' | 'bloc'>, lectureSeule = false) => (
    <ChampModifiable {...props} bloc lectureSeule={lectureSeule || !liste.peutModifier(o)} onOuvert={(ouvert) => liste.epingler(o.id, ouvert)} />
  )
  const colonnes: Colonne<LigneTableau>[] = [
    {
      cle: 'adresse', libelle: 'Opération', tri: (o) => o.adresse,
      rendu: (o) => (
        <CelluleOperation
          o={o}
          ville={cellule(o, { libelle: 'Ville', largeur: 320, valeur: o.villeNom ?? 'Ville à renseigner', contenu: () => <EditeurVille o={o} /> })}
        />
      ),
    },
    {
      cle: 'client', libelle: 'Client', tri: (o) => o.clientNom,
      rendu: (o) => <Link href={`/clients/${o.clientId}`} className="hover:underline underline-offset-2" style={{ color: 'var(--cs-ink)' }}>{o.clientNom}</Link>,
    },
    {
      cle: 'etape', libelle: 'Étape', tri: (o) => rangEtape(o.etape),
      rendu: (o) => cellule(o, {
        libelle: 'Étape et statut', largeur: 380,
        valeur: <span className="inline-flex flex-wrap gap-1.5"><PastilleEtape etape={o.etape} /><PastilleStatutOperation statut={o.statut} etape={o.etape} /></span>,
        contenu: () => <EditeurAvancement o={o} />,
      }),
    },
    {
      cle: 'referent', libelle: 'Référent', tri: (o) => (chargeCompte(o) === SANS_REFERENT ? null : chargeCompte(o)),
      rendu: (o) => cellule(o, { libelle: 'Référent', largeur: 360, className: 'whitespace-nowrap', valeur: chargeCompte(o), contenu: () => <EditeurReferent o={o} affiche={chargeCompte(o)} /> }),
    },
  ]
  if (onglet === 'en_cours') {
    colonnes.push({
      cle: 'echeance', libelle: 'Échéance', tri: (o) => prochaineEcheance(o)?.jours ?? null,
      rendu: (o) => (
        <div className={LIGNE_ECHEANCES}>
          <Echeances o={o} lectureSeule={!liste.peutModifier(o)} epingler={(ouvert) => liste.epingler(o.id, ouvert)} />
        </div>
      ),
    })
  }
  if (onglet === 'terminees') colonnes.push({ cle: 'cloture', libelle: 'Terminée le', tri: (o) => o.dateCloture ?? o.dateActe, rendu: (o) => (o.dateCloture ? dateLongue(o.dateCloture) : '—'), droite: true })
  if (onglet === 'abandonnees') {
    colonnes.push(
      {
        cle: 'motif', libelle: 'Motif', tri: (o) => (o.motifAbandon ? LIBELLES_MOTIF_ABANDON[o.motifAbandon] : null),
        rendu: (o) => cellule(o, { libelle: 'Motif d’abandon', largeur: 380, valeur: o.motifAbandon ? LIBELLES_MOTIF_ABANDON[o.motifAbandon] : '—', contenu: () => <EditeurMotif o={o} /> }),
      },
      { cle: 'cloture', libelle: 'Abandonnée le', tri: (o) => o.dateCloture, rendu: (o) => (o.dateCloture ? dateLongue(o.dateCloture) : '—'), droite: true },
    )
  }
  colonnes.push({
    cle: 'activite', libelle: 'Dernière activité', tri: (o) => o.derniereActivite, droite: true,
    rendu: (o) => <span style={{ color: 'var(--cs-mist)' }}>{(texteDerniereActivite(o.derniereActivite) ?? '—').replace('Dernière activité ', '')}</span>,
  })
  return colonnes
}
