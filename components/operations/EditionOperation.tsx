'use client'

import { Fragment, createContext, useCallback, useContext, useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRightIcon, ClockIcon, ListChecksIcon, UserPlusIcon } from 'lucide-react'
import { BoutonsAvancement } from './BoutonsAvancement'
import { ChoixReferent } from './EquipeOperation'
import { PastilleEtape, PastilleStatutOperation } from './PastilleEtape'
import { Puce, Selecteur, decritPar, styleErreur } from '@/components/clients/champs'
import { ErreurBloc, useBloc } from '@/components/suivi/blocs'
import {
  ChampModifiable, EnteteEditeur, PanneauModification, SectionPanneau, TitreModifiable, useEdition, useFermetureApresChoix,
} from '@/components/suivi/edition'
import type { Colonne } from '@/components/ui/tableau'
import type { Compte } from '@/lib/supabase/charge'
import {
  LIBELLES_DATE, LIBELLES_ETAPE, LIBELLES_MOTIF_ABANDON, LIBELLES_STATUT_OPERATION, MOTIFS_ABANDON_SAISIS, etapeSuivante, rangEtape,
  type DateOperation, type Etape, type MotifAbandon,
} from '@/lib/data/suivi'
import { LIBELLES_TYPE_BIEN, TYPES_BIEN_OPERATION, libelleTypeBien } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import {
  LIMITES_OPERATION, dateDeLaLigne, erreurAdresseOperation, erreurVilleAutre, initiales, messageErreurOperation, mettreEnStandby,
  modifierOperation, peutChangerReferent, prochaineEcheance, reprendre, texteDerniereActivite, texteEcheance,
  type ColonnesOperation, type LigneTableau,
} from '@/lib/supabase/operations'
import { dateLongue } from '@/lib/utils/dates'

// Modification rapide des opérations (colonnes, cartes et liste ; docs/v2/modification-rapide) :
// adresse, ville, type de bien, référent, date de la prochaine échéance, « Projet supp. » et motif
// d'abandon se modifient sur place (components/suivi/edition.tsx), avec les écritures et les
// contrôles de la fiche. L'étape et le statut passent par les mêmes actions que la fiche
// (BoutonsAvancement) : le changement d'étape garde sa feuille et ses dates (spécification,
// principe 2). L'adresse ouvre la fiche ; le crayon à côté, le panneau de toutes les infos.

export type ChampOperation = 'adresse' | 'ville' | 'type' | 'projet_supp' | 'avancement' | 'referent' | 'echeance' | 'motif'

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
  ouvrirPanneau: (o: LigneTableau, champ: ChampOperation | null) => void
  /** Garde l'opération affichée pendant qu'on la modifie, même si elle ne répond plus aux filtres. */
  epingler: (id: string, oui: boolean) => void
}

export const ContexteListeOperations = createContext<ListeOperations | null>(null)

export function useListeOperations(): ListeOperations | null {
  return useContext(ContexteListeOperations)
}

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
      {erreurSaisie && <p id={`${id}-adresse-erreur`} className="mt-1.5 text-[11.5px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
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
          {erreurSaisie && <p id={`${id}-autre-erreur`} className="text-[11.5px] font-medium" style={{ color: 'var(--cs-neg)' }}>{erreurSaisie}</p>}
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

function EditeurDate({ o, cle }: { o: LigneTableau; cle: DateOperation }) {
  const id = useId()
  const { inscrire } = useEdition()
  const [date, setDate] = useState(dateDeLaLigne(o, cle) ?? '')
  const payload = useMemo(() => ({ [cle]: date || null }) as ColonnesOperation, [cle, date])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, useEnregistrer(o), inscrire, messageErreurOperation)
  return (
    <>
      <EnteteEditeur
        titre={LIBELLES_DATE[cle]} statut={statut} onReessayer={enregistrerMaintenant}
        aide={cle === 'date_limite_pret' ? 'C’est une date du compromis : la changer suppose un avenant signé par les parties.' : 'Prochaine échéance du dossier.'}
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

// ─── Panneau de toutes les infos (petit écran, crayon) ───────────────────────

export function PanneauOperation({ o, champ, onFermer }: { o: LigneTableau; champ: ChampOperation | null; onFermer: () => void }) {
  const liste = useListe()
  const [aEcheance] = useState(() => !!prochaineEcheance(o)?.cle)
  return (
    <PanneauModification
      ouvert onOuvert={(ouvert) => { if (!ouvert) onFermer() }}
      titre={o.adresse} description={`Client : ${o.clientNom} · chaque info s’enregistre seule`} lienFiche={`/operations/${o.id}`} champ={champ}
    >
      {!liste.peutModifier(o) ? (
        <p className="cs-sub pb-2">{raisonLecture(liste)}</p>
      ) : (
        <>
          <SectionPanneau champ="avancement"><EditeurAvancement o={o} /></SectionPanneau>
          <SectionPanneau champ="adresse"><EditeurAdresse o={o} /></SectionPanneau>
          <SectionPanneau champ="ville"><EditeurVille o={o} /></SectionPanneau>
          <SectionPanneau champ="type"><EditeurTypeBien o={o} /></SectionPanneau>
          <SectionPanneau champ="referent"><EditeurReferent o={o} /></SectionPanneau>
          {aEcheance && <SectionPanneau champ="echeance"><EditeurEcheance o={o} /></SectionPanneau>}
          <SectionPanneau champ="projet_supp"><EditeurProjetSupp o={o} /></SectionPanneau>
          {o.statut === 'abandonnee' && <SectionPanneau champ="motif"><EditeurMotif o={o} /></SectionPanneau>}
        </>
      )}
    </PanneauModification>
  )
}

// ─── Carte ────────────────────────────────────────────────────────────────────

/** Adresse (lien vers la fiche) et, à côté, le crayon du panneau ou le cadenas de la lecture seule. */
function TitreOperation({ o, as = 'h3' }: { o: LigneTableau; as?: 'h3' | 'span' }) {
  const liste = useListe()
  return (
    <TitreModifiable
      href={`/operations/${o.id}`} titre={o.adresse} balise={as} modifiable={liste.peutModifier(o)}
      libellePanneau={`Modifier les infos de ${o.adresse}`} onPanneau={() => liste.ouvrirPanneau(o, null)}
      raisonLecture={raisonLecture(liste)}
      actionLecture={liste.moi?.actif && (
        <button type="button" className="cs-btn" onClick={() => void liste.rejoindre(o)}>
          <UserPlusIcon size={15} strokeWidth={2} aria-hidden="true" />
          Rejoindre l’opération pour la modifier
        </button>
      )}
    />
  )
}

function Initiales({ nom }: { nom: string }) {
  return (
    <span
      className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold"
      style={{ backgroundColor: 'var(--cs-stone)', color: 'var(--cs-navy)' }}
      title={`Référent : ${nom}`}
    >
      {initiales(nom)}
    </span>
  )
}

/** Carte d'une opération dans la page des opérations : les mêmes infos que CarteOperation, modifiables sur place. */
export function CarteOperationModifiable({ o, avecEtape, avecClient }: { o: LigneTableau; avecEtape: boolean; avecClient: boolean }) {
  const liste = useListe()
  const lectureSeule = !liste.peutModifier(o)
  const panneau = (champ: ChampOperation) => () => liste.ouvrirPanneau(o, champ)
  const epingler = (ouvert: boolean) => liste.epingler(o.id, ouvert)
  const referent = liste.comptes.find((c) => c.id === o.chargeId) ?? null
  const echeance = prochaineEcheance(o)
  const activite = texteDerniereActivite(o.derniereActivite)
  const ouverte = o.statut === 'en_cours' || o.statut === 'standby'
  const suivante = etapeSuivante(o.etape)
  const type = libelleTypeBien(o.typeBien)
  const avancement = () => <EditeurAvancement o={o} />

  const morceaux = [
    o.villeNom && (
      <ChampModifiable
        key="ville" libelle="Ville" lectureSeule={lectureSeule} largeur={320} onOuvert={epingler} surPetitEcran={panneau('ville')}
        valeur={o.villeNom} contenu={() => <EditeurVille o={o} />}
      />
    ),
    avecClient && (
      <Link key="client" href={`/clients/${o.clientId}`} className="hover:underline underline-offset-2">{o.clientNom}</Link>
    ),
    type && (
      <ChampModifiable
        key="type" libelle="Type de bien" lectureSeule={lectureSeule} largeur={300} onOuvert={epingler} surPetitEcran={panneau('type')}
        valeur={type} contenu={() => <EditeurTypeBien o={o} />}
      />
    ),
  ].filter(Boolean)

  return (
    <article className="cs-card flex h-full flex-col gap-2 p-4" aria-label={o.adresse}>
      <div className="flex items-start justify-between gap-3">
        <TitreOperation o={o} />
        <ChampModifiable
          libelle="Référent" lectureSeule={lectureSeule} largeur={360} onOuvert={epingler} surPetitEcran={panneau('referent')}
          className="shrink-0"
          valeur={referent
            ? <><Initiales nom={referent.nom} /><span className="sr-only">{referent.nom}</span></>
            : <span className="cs-hint" style={{ color: 'var(--cs-gold-ink)' }}>Sans référent</span>}
          contenu={() => <EditeurReferent o={o} />}
        />
      </div>

      {morceaux.length > 0 && (
        <p className="cs-sub [overflow-wrap:anywhere]">
          {morceaux.map((m, i) => <Fragment key={i}>{i > 0 && ' · '}{m}</Fragment>)}
        </p>
      )}

      {(avecEtape || o.statut !== 'en_cours' || o.projetSupp) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(avecEtape || o.statut !== 'en_cours') && (
            <ChampModifiable
              libelle="Étape et statut" lectureSeule={lectureSeule} largeur={380} onOuvert={epingler} surPetitEcran={panneau('avancement')}
              valeur={(
                <span className="inline-flex flex-wrap gap-1.5">
                  {avecEtape && <PastilleEtape etape={o.etape} />}
                  <PastilleStatutOperation statut={o.statut} etape={avecEtape ? o.etape : undefined} />
                </span>
              )}
              contenu={avancement}
            />
          )}
          {o.projetSupp && (
            <ChampModifiable
              libelle="Projet supp." lectureSeule={lectureSeule} largeur={300} onOuvert={epingler} surPetitEcran={panneau('projet_supp')}
              valeur={<span className="cs-pill" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)', border: '1px solid var(--cs-line)' }}>Projet supp.</span>}
              contenu={() => <EditeurProjetSupp o={o} />}
            />
          )}
        </div>
      )}

      {o.statut === 'abandonnee' && o.motifAbandon && (
        <ChampModifiable
          libelle="Motif d’abandon" lectureSeule={lectureSeule} largeur={380} onOuvert={epingler} surPetitEcran={panneau('motif')}
          className="w-fit" valeur={<span className="cs-sub">Motif : {LIBELLES_MOTIF_ABANDON[o.motifAbandon]}</span>}
          contenu={() => <EditeurMotif o={o} />}
        />
      )}

      {(echeance || o.tachesOuvertes > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-semibold">
          {echeance && (
            <ChampModifiable
              libelle="Prochaine échéance" lectureSeule={lectureSeule || !echeance.cle} largeur={300} onOuvert={epingler} surPetitEcran={panneau('echeance')}
              valeur={(
                <span className="inline-flex items-center gap-1" style={{ color: echeance.alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
                  <ClockIcon size={13} strokeWidth={2.2} aria-hidden="true" />
                  {texteEcheance(echeance)}
                </span>
              )}
              contenu={() => <EditeurEcheance o={o} />}
            />
          )}
          {o.tachesOuvertes > 0 && (
            <span className="inline-flex items-center gap-1" style={{ color: o.tachesEnRetard > 0 ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>
              <ListChecksIcon size={13} strokeWidth={2.2} aria-hidden="true" />
              {o.tachesOuvertes} tâche{o.tachesOuvertes > 1 ? 's' : ''}
              {o.tachesEnRetard > 0 && `, ${o.tachesEnRetard} en retard`}
            </span>
          )}
        </div>
      )}

      {(activite || (!lectureSeule && ouverte && suivante)) && (
        <div className="mt-auto grid gap-2 pt-1">
          {activite && <p className="cs-hint">{activite}</p>}
          {!lectureSeule && ouverte && suivante && (
            <button
              type="button"
              onClick={() => liste.ouvrirEtape(o, suivante)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--cs-line-soft)] px-2.5 py-1.5 text-left text-[12px] font-semibold transition-colors hover:border-[var(--cs-line)] hover:bg-[var(--cs-ivory)] pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--cs-navy)]"
              style={{ color: 'var(--cs-navy)' }}
            >
              <span>Passer à : {LIBELLES_ETAPE[suivante]}</span>
              <ArrowRightIcon size={13} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </article>
  )
}

// ─── Liste (tableau) ──────────────────────────────────────────────────────────

type Onglet = 'en_cours' | 'terminees' | 'abandonnees'

/** Colonnes du tableau des opérations : les cellules se modifient sur place, l'adresse ouvre la fiche. */
export function colonnesOperations(liste: ListeOperations, onglet: Onglet, chargeCompte: (o: LigneTableau) => string): Colonne<LigneTableau>[] {
  const cellule = (o: LigneTableau, props: Omit<Parameters<typeof ChampModifiable>[0], 'lectureSeule' | 'onOuvert' | 'bloc'>, lectureSeule = false) => (
    <ChampModifiable {...props} bloc lectureSeule={lectureSeule || !liste.peutModifier(o)} onOuvert={(ouvert) => liste.epingler(o.id, ouvert)} />
  )
  const colonnes: Colonne<LigneTableau>[] = [
    {
      cle: 'adresse', libelle: 'Opération', tri: (o) => o.adresse,
      rendu: (o) => (
        <div className="min-w-0">
          <TitreOperation o={o} as="span" />
          {(o.villeNom || liste.peutModifier(o)) && (
            <div className="mt-0.5 text-[12px]" style={{ color: 'var(--cs-mist)' }}>
              {cellule(o, { libelle: 'Ville', largeur: 320, valeur: o.villeNom ?? 'Ville à renseigner', contenu: () => <EditeurVille o={o} /> })}
            </div>
          )}
        </div>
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
      rendu: (o) => cellule(o, { libelle: 'Référent', largeur: 360, valeur: chargeCompte(o), contenu: () => <EditeurReferent o={o} affiche={chargeCompte(o)} /> }),
    },
  ]
  if (onglet === 'en_cours') {
    colonnes.push(
      {
        cle: 'echeance', libelle: 'Échéance', tri: (o) => prochaineEcheance(o)?.jours ?? null,
        rendu: (o) => {
          const e = prochaineEcheance(o)
          if (!e) return <span style={{ color: 'var(--cs-mist)' }}>—</span>
          return cellule(o, {
            libelle: 'Prochaine échéance', largeur: 300,
            valeur: <span className="whitespace-nowrap font-semibold" style={{ color: e.alerte ? 'var(--cs-neg)' : 'var(--cs-ink)' }}>{texteEcheance(e)}</span>,
            contenu: () => <EditeurEcheance o={o} />,
          }, !e.cle)
        },
      },
      {
        cle: 'taches', libelle: 'Tâches', tri: (o) => o.tachesEnRetard * 1000 + o.tachesOuvertes, droite: true,
        rendu: (o) => (o.tachesOuvertes ? <span>{o.tachesOuvertes}{o.tachesEnRetard > 0 && <span className="font-semibold" style={{ color: 'var(--cs-neg)' }}> · {o.tachesEnRetard} en retard</span>}</span> : '—'),
      },
    )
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
