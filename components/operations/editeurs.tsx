'use client'

import { useCallback, useId, useMemo, useState } from 'react'
import { Champ, GroupePuces, Puce, SaisieMontant, Selecteur, decritPar, styleErreur } from '@/components/clients/champs'
import { SaisieDate } from '@/components/ui/saisie-date'
import { ErreurBloc, useBloc } from '@/components/suivi/blocs'
import { EnteteEditeur, OkDate, useEdition, useFermetureApresChoix } from '@/components/suivi/edition'
import { GROUPES_DATES } from '@/lib/data/ficheOperation'
import {
  EXPLOITATIONS_OPERATION, LIBELLES_DATE, LIBELLES_EXPLOITATION, LIBELLES_MODE_FINANCEMENT, LIBELLES_MONTANT, LIBELLES_MOTIF_ABANDON,
  LIBELLES_NATURE, MODES_FINANCEMENT, MOTIFS_ABANDON_SAISIS, NATURES_OPERATION,
  type DateOperation, type ModeFinancement, type MontantOperation, type MotifAbandon, type NatureOperation,
} from '@/lib/data/suivi'
import { LIBELLES_TYPE_BIEN, TYPES_BIEN_OPERATION } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import {
  LIMITES_OPERATION, erreurAdresseOperation, erreurVilleAutre, messageErreurOperation,
  type ColonnesOperation, type Dates, type ExploitationOperation, type Montants,
} from '@/lib/supabase/operations'

// Éditeurs des infos d'une opération : la modification rapide des listes (EditionOperation.tsx) et la fiche
// (InfosOperation.tsx, AvancementOperation.tsx) ouvrent les mêmes, dans une fenêtre ancrée, une feuille ou un panneau
// (components/suivi/edition.tsx). Chacun s'enregistre seul (useBloc), n'écrit que ses colonnes, et reçoit de la page
// l'écriture à faire. Importer, ne jamais recopier.

/** Écrit des colonnes de l'opération et les reporte à l'écran (prêté par la page). */
export type EnregistrerColonnes = (colonnes: ColonnesOperation) => Promise<void>

/** useBloc d'un éditeur : écriture de la page, registre de la fenêtre, messages des opérations. */
function useColonnes(payload: ColonnesOperation | null, enregistrer: EnregistrerColonnes, attendre = false) {
  const { inscrire } = useEdition()
  return useBloc(payload, enregistrer, inscrire, messageErreurOperation, attendre)
}

// ─── Bien ─────────────────────────────────────────────────────────────────────

export function EditeurAdresse({ adresse: initiale, enregistrer }: { adresse: string; enregistrer: EnregistrerColonnes }) {
  const id = useId()
  const [adresse, setAdresse] = useState(initiale)
  const erreurSaisie = erreurAdresseOperation(adresse)
  const payload = useMemo<ColonnesOperation | null>(() => (erreurSaisie ? null : { adresse: adresse.trim() }), [erreurSaisie, adresse])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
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

export function EditeurVille({ villeId, villeAutre, villes, enregistrer }: {
  villeId: string | null
  /** Ville hors catalogue (jamais avec `villeId`). */
  villeAutre: string | null
  villes: Ville[]
  enregistrer: EnregistrerColonnes
}) {
  const id = useId()
  const [choix, setChoix] = useState(villeId ?? (villeAutre ? AUTRE_VILLE : ''))
  const [autre, setAutre] = useState(villeId ? '' : villeAutre ?? '')
  const erreurSaisie = choix === AUTRE_VILLE ? erreurVilleAutre(autre) : null
  const payload = useMemo<ColonnesOperation | null>(() => (erreurSaisie ? null : {
    ville_id: choix && choix !== AUTRE_VILLE ? choix : null,
    ville_autre: choix === AUTRE_VILLE ? autre.trim() : null,
  }), [erreurSaisie, choix, autre])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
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

export function EditeurTypeBien({ typeBien, enregistrer }: { typeBien: string | null; enregistrer: EnregistrerColonnes }) {
  const id = useId()
  const [type, setType] = useState(typeBien ?? '')
  const payload = useMemo<ColonnesOperation>(() => ({ type_bien: type || null }), [type])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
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

/**
 * Nature du projet et, pour un locatif, son exploitation : l'une commande l'autre (seul un locatif a une
 * exploitation), elles partent dans la même écriture.
 */
export function EditeurNature({ nature: initiale, exploitations: initiales, revente, enregistrer }: {
  nature: NatureOperation
  exploitations: ExploitationOperation[]
  /** Date ou prix de revente saisis : la nature ne peut plus quitter l'achat-revente. */
  revente: boolean
  enregistrer: EnregistrerColonnes
}) {
  const id = useId()
  const [nature, setNature] = useState<NatureOperation>(initiale)
  const [exploitations, setExploitations] = useState<ExploitationOperation[]>(initiales)
  const erreurNature = nature !== 'marchand' && revente
    ? 'Videz d’abord la date et le prix de revente : ils ne concernent que les achats-reventes.' : null
  const payload = useMemo<ColonnesOperation | null>(
    () => (erreurNature ? null : { nature, exploitations: nature === 'locatif' ? exploitations : [] }),
    [erreurNature, nature, exploitations],
  )
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
  return (
    <>
      <EnteteEditeur titre="Projet" statut={statut} aCorriger={!!erreurNature} onReessayer={enregistrerMaintenant} />
      <div className="space-y-4">
        <GroupePuces id={`${id}-nature`} legende="Nature" erreur={erreurNature}>
          {NATURES_OPERATION.map((n) => <Puce key={n} actif={nature === n} onClick={() => setNature(n)}>{LIBELLES_NATURE[n]}</Puce>)}
        </GroupePuces>
        {nature === 'locatif' && (
          <GroupePuces id={`${id}-exploitation`} legende="Exploitation">
            {EXPLOITATIONS_OPERATION.map((e) => (
              <Puce
                key={e} actif={exploitations.includes(e)}
                onClick={() => setExploitations(exploitations.includes(e) ? exploitations.filter((x) => x !== e) : [...exploitations, e])}
              >
                {LIBELLES_EXPLOITATION[e]}
              </Puce>
            ))}
          </GroupePuces>
        )}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

export function EditeurProjetSupp({ projetSupp, enregistrer }: { projetSupp: boolean; enregistrer: EnregistrerColonnes }) {
  const [oui, setOui] = useState(projetSupp)
  const payload = useMemo<ColonnesOperation>(() => ({ projet_supp: oui }), [oui])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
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

// ─── Dates ────────────────────────────────────────────────────────────────────

/** Une date de l'opération : la prochaine échéance, une étape de la frise, ou une date à compléter. */
export function EditeurDate({ cle, valeur, enregistrer }: { cle: DateOperation; valeur: string | null; enregistrer: EnregistrerColonnes }) {
  const id = useId()
  const [date, setDate] = useState(valeur ?? '')
  const [renseignee] = useState(!!valeur)
  const [enCours, setEnCours] = useState(false)
  const payload = useMemo(() => ({ [cle]: date || null }) as ColonnesOperation, [cle, date])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer, enCours)
  return (
    <>
      <EnteteEditeur
        titre={LIBELLES_DATE[cle]} statut={enCours ? 'idle' : statut} onReessayer={enregistrerMaintenant}
        aide={cle !== 'date_limite_pret' ? undefined : renseignee
          ? 'C’est une date du compromis : la changer suppose un avenant signé par les parties.'
          : 'La date fixée par le compromis pour obtenir le prêt.'}
      />
      <label htmlFor={`${id}-date`} className="sr-only">{LIBELLES_DATE[cle]}</label>
      <OkDate><SaisieDate id={`${id}-date`} valeur={date} onChange={setDate} onEnCours={setEnCours} /></OkDate>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

/** Toutes les dates du dossier (« Tout modifier ») : une seule écriture, donc une seule ligne dans le fil. */
export function EditeurToutesDates({ dates: initiales, nature, enregistrer }: { dates: Dates; nature: NatureOperation; enregistrer: EnregistrerColonnes }) {
  const id = useId()
  const [groupes] = useState(() => GROUPES_DATES.filter((g) => g.titre !== 'Revente' || nature === 'marchand'))
  const [dates, setDates] = useState<Dates>(initiales)
  const [enCours, setEnCours] = useState(false)
  const payload = useMemo(
    () => Object.fromEntries(groupes.flatMap((g) => g.dates).map((d) => [d, dates[d] || null])) as ColonnesOperation,
    [groupes, dates],
  )
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer, enCours)
  return (
    <>
      <EnteteEditeur titre={null} aide="Les étapes franchies, et ce qui est prévu." statut={enCours ? 'idle' : statut} onReessayer={enregistrerMaintenant} />
      <div className="space-y-5">
        {groupes.map((g) => (
          <fieldset key={g.titre} className="min-w-0 border-0 p-0">
            <legend className="cs-label mb-2">{g.titre}</legend>
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              {g.dates.map((d) => (
                <Champ key={d} id={`${id}-${d}`} label={LIBELLES_DATE[d]}>
                  <SaisieDate id={`${id}-${d}`} valeur={dates[d] ?? ''} onChange={(v) => setDates({ ...dates, [d]: v || null })} onEnCours={setEnCours} />
                </Champ>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

// ─── Montants et financement ──────────────────────────────────────────────────

const AIDES_MONTANT: Partial<Record<MontantOperation, string>> = {
  prix_achat: 'Le prix obtenu, celui de l’acte.',
  retro_commission_travaux: 'Versée par l’entreprise de rénovation.',
  commission_courtier: 'À réception du versement de VANETYS.',
}

/** Un ou plusieurs montants, vides tant qu'ils ne sont pas connus (0 : rien n'a été facturé). */
export function EditeurMontants({ titre, aide, champs, montants, enregistrer }: {
  titre: string | null
  aide?: string
  champs: MontantOperation[]
  montants: Montants
  enregistrer: EnregistrerColonnes
}) {
  const id = useId()
  const [cles] = useState(champs)
  const [valeurs, setValeurs] = useState<Partial<Record<MontantOperation, number | ''>>>(() => Object.fromEntries(champs.map((m) => [m, montants[m] ?? ''])))
  const invalide = useCallback((m: MontantOperation) => {
    const v = valeurs[m]
    return v !== '' && v !== undefined && (Number.isNaN(v) || v < 0 || v > LIMITES_OPERATION.montantMax)
  }, [valeurs])
  const aCorriger = cles.some(invalide)
  const payload = useMemo(
    () => (aCorriger ? null : Object.fromEntries(cles.map((m) => [m, valeurs[m] === '' || valeurs[m] === undefined ? null : valeurs[m]])) as ColonnesOperation),
    [aCorriger, cles, valeurs],
  )
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
  return (
    <>
      <EnteteEditeur titre={titre} aide={aide} statut={statut} aCorriger={aCorriger} onReessayer={enregistrerMaintenant} />
      <div className={`grid gap-x-4 gap-y-3 ${cles.length > 1 ? 'sm:grid-cols-2' : ''}`}>
        {cles.map((m) => (
          <Champ key={m} id={`${id}-${m}`} label={LIBELLES_MONTANT[m]} erreur={invalide(m) ? 'Montant invalide.' : null} aide={AIDES_MONTANT[m] ?? null}>
            <SaisieMontant
              id={`${id}-${m}`} valeur={valeurs[m] ?? ''} onChange={(v) => setValeurs({ ...valeurs, [m]: v })}
              erreur={invalide(m) ? 'Montant invalide.' : null} aide={AIDES_MONTANT[m] ?? null}
            />
          </Champ>
        ))}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

export function EditeurModeFinancement({ mode: initial, enregistrer }: { mode: ModeFinancement | null; enregistrer: EnregistrerColonnes }) {
  const [mode, setMode] = useState<ModeFinancement | null>(initial)
  const payload = useMemo<ColonnesOperation>(() => ({ financement_mode: mode }), [mode])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
  const fermerApresChoix = useFermetureApresChoix(mode)
  return (
    <>
      <EnteteEditeur titre="Mode de financement" statut={statut} onReessayer={enregistrerMaintenant} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Mode de financement">
        {MODES_FINANCEMENT.map((m) => (
          <Puce key={m} actif={mode === m} onClick={() => { setMode(mode === m ? null : m); fermerApresChoix() }}>{LIBELLES_MODE_FINANCEMENT[m]}</Puce>
        ))}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}

// ─── Abandon ──────────────────────────────────────────────────────────────────

export function EditeurMotif({ motif: initial, enregistrer }: { motif: MotifAbandon | null; enregistrer: EnregistrerColonnes }) {
  const [motif, setMotif] = useState<MotifAbandon | null>(initial)
  const payload = useMemo<ColonnesOperation | null>(() => (motif ? { motif_abandon: motif } : null), [motif])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
  const fermerApresChoix = useFermetureApresChoix(motif)
  return (
    <>
      <EnteteEditeur
        titre="Motif d’abandon" statut={statut} onReessayer={enregistrerMaintenant}
        aide={initial === 'archive_notion' ? 'Repris de Notion (« Archivé dans Notion ») : un autre motif le remplace.' : undefined}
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

// ─── Liens ────────────────────────────────────────────────────────────────────

export const LIENS_OPERATION = [
  { cle: 'lien_whatsapp', champ: 'lienWhatsapp', libelle: 'Groupe WhatsApp', debut: 'https://chat.whatsapp.com/', exemple: 'https://chat.whatsapp.com/…' },
  { cle: 'lien_canva', champ: 'lienCanva', libelle: 'Canva', debut: 'https://', exemple: 'https://www.canva.com/…' },
  { cle: 'lien_3d', champ: 'lien3d', libelle: 'Visite 3D', debut: 'https://', exemple: 'https://…' },
] as const

type CleLien = (typeof LIENS_OPERATION)[number]['cle']

export function EditeurLiens({ liens: initiaux, enregistrer }: { liens: Record<CleLien, string | null>; enregistrer: EnregistrerColonnes }) {
  const id = useId()
  const [liens, setLiens] = useState<Record<CleLien, string>>(() => ({
    lien_whatsapp: initiaux.lien_whatsapp ?? '', lien_canva: initiaux.lien_canva ?? '', lien_3d: initiaux.lien_3d ?? '',
  }))
  const erreurDe = (l: (typeof LIENS_OPERATION)[number]) => {
    const v = liens[l.cle].trim()
    return v && !v.startsWith(l.debut) ? `Lien invalide : il commence par ${l.debut}` : null
  }
  const aCorriger = LIENS_OPERATION.some(erreurDe)
  const payload = useMemo<ColonnesOperation | null>(() => (aCorriger ? null : {
    lien_whatsapp: liens.lien_whatsapp.trim() || null, lien_canva: liens.lien_canva.trim() || null, lien_3d: liens.lien_3d.trim() || null,
  }), [aCorriger, liens])
  const { statut, enregistrerMaintenant, erreur } = useColonnes(payload, enregistrer)
  return (
    <>
      <EnteteEditeur titre={null} aide="Collez l’adresse : elle s’ouvre ensuite en un appui." statut={statut} aCorriger={aCorriger} onReessayer={enregistrerMaintenant} />
      <div className="grid gap-3">
        {LIENS_OPERATION.map((l) => (
          <Champ key={l.cle} id={`${id}-${l.cle}`} label={l.libelle} erreur={erreurDe(l)}>
            <input
              id={`${id}-${l.cle}`} type="url" inputMode="url" autoComplete="off" value={liens[l.cle]} placeholder={l.exemple}
              aria-invalid={erreurDe(l) ? true : undefined} aria-describedby={decritPar(`${id}-${l.cle}`, erreurDe(l))} style={styleErreur(erreurDe(l))}
              onChange={(e) => setLiens({ ...liens, [l.cle]: e.target.value })} className="cs-input"
            />
          </Champ>
        ))}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </>
  )
}
