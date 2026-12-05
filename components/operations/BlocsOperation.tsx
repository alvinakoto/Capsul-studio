'use client'

import { useCallback, useMemo, useState } from 'react'
import { Champ, GroupePuces, Puce, SaisieMontant, Section, Selecteur } from '@/components/clients/champs'
import { EtatBloc, ErreurBloc, Lecture, Vide, useBloc, type Inscrire } from '@/components/suivi/blocs'
import {
  DATES_OPERATION, EXPLOITATIONS_OPERATION, LIBELLES_DATE, LIBELLES_EXPLOITATION, LIBELLES_MODE_FINANCEMENT, LIBELLES_MONTANT,
  LIBELLES_NATURE, MODES_FINANCEMENT, NATURES_OPERATION,
  type DateOperation, type ModeFinancement, type MontantOperation, type NatureOperation,
} from '@/lib/data/suivi'
import { LIBELLES_TYPE_BIEN, TYPES_BIEN_OPERATION, libelleTypeBien } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import {
  LIMITES_OPERATION, messageErreurOperation, modifierOperation, villeOperation,
  type ColonnesOperation, type ExploitationOperation, type Operation,
} from '@/lib/supabase/operations'
import { dateLongue } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'

// Blocs d'informations d'une opération (spécification v2, section 9, écran 3,
// onglet Infos) : chacun s'enregistre seul, 0,8 s après la dernière frappe,
// avec son état visible (useBloc, components/suivi/blocs.tsx). Une écriture
// refusée par la base affiche « Échec », jamais « Enregistré ».

export interface PropsBloc {
  operation: Operation
  lectureSeule: boolean
  inscrire: Inscrire
  /** Fusionne ce qui vient d'être enregistré dans l'opération affichée, et relit le fil. */
  onEnregistre: (m: Partial<Operation>) => void
}

const AUTRE_VILLE = '__autre'

/** Écriture d'un bloc : colonnes envoyées à la base, puis reflet local. */
function useEnregistrer(operation: Operation, onEnregistre: PropsBloc['onEnregistre'], local: (c: ColonnesOperation) => Partial<Operation>) {
  return useCallback(async (colonnes: ColonnesOperation) => {
    await modifierOperation(operation.id, colonnes)
    onEnregistre(local(colonnes))
  }, [operation.id, onEnregistre, local])
}

// ─── Bien ─────────────────────────────────────────────────────────────────────

export function BlocBien({ operation, lectureSeule, inscrire, onEnregistre, villes }: PropsBloc & { villes: Ville[] }) {
  const [adresse, setAdresse] = useState(operation.adresse)
  const [villeChoix, setVilleChoix] = useState(operation.villeId ?? (operation.villeAutre ? AUTRE_VILLE : ''))
  const [villeAutre, setVilleAutre] = useState(operation.villeAutre ?? '')
  const [typeBien, setTypeBien] = useState(operation.typeBien ?? '')
  const [nature, setNature] = useState<NatureOperation>(operation.nature)
  const [exploitations, setExploitations] = useState<ExploitationOperation[]>(operation.exploitations)
  const [projetSupp, setProjetSupp] = useState(operation.projetSupp)

  const longueurAdresse = adresse.trim().length
  const erreurs = {
    adresse: longueurAdresse < LIMITES_OPERATION.adresseMin || longueurAdresse > LIMITES_OPERATION.adresse
      ? `L’adresse fait de ${LIMITES_OPERATION.adresseMin} à ${LIMITES_OPERATION.adresse} caractères.` : null,
    villeAutre: villeChoix === AUTRE_VILLE && (villeAutre.trim().length < LIMITES_OPERATION.villeAutreMin || villeAutre.trim().length > LIMITES_OPERATION.villeAutre)
      ? `La ville fait de ${LIMITES_OPERATION.villeAutreMin} à ${LIMITES_OPERATION.villeAutre} caractères.` : null,
    nature: nature !== 'marchand' && (operation.dates.date_revente || operation.montants.prix_revente !== null)
      ? 'Videz d’abord la date et le prix de revente : ils ne concernent que les achats-reventes.' : null,
  }
  const aCorriger = Object.values(erreurs).some(Boolean)
  const payload = useMemo<ColonnesOperation | null>(() => (aCorriger ? null : {
    adresse: adresse.trim(),
    ville_id: villeChoix && villeChoix !== AUTRE_VILLE ? villeChoix : null,
    ville_autre: villeChoix === AUTRE_VILLE ? villeAutre.trim() : null,
    type_bien: typeBien || null,
    nature,
    exploitations: nature === 'locatif' ? exploitations : [],
    projet_supp: projetSupp,
  }), [aCorriger, adresse, villeChoix, villeAutre, typeBien, nature, exploitations, projetSupp])
  const local = useCallback((c: ColonnesOperation): Partial<Operation> => ({
    adresse: c.adresse, villeId: c.ville_id ?? null, villeAutre: c.ville_autre ?? null, typeBien: c.type_bien ?? null,
    nature: c.nature, exploitations: c.exploitations, projetSupp: c.projet_supp,
  }), [])
  const enregistrer = useEnregistrer(operation, onEnregistre, local)
  const { statut, enregistrerMaintenant, erreur } = useBloc(lectureSeule ? null : payload, enregistrer, inscrire, messageErreurOperation)

  return (
    <Section titre="Bien" id="bloc-bien" statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={enregistrerMaintenant} />}>
      {lectureSeule ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Lecture libelle="Adresse">{operation.adresse}</Lecture>
          <Lecture libelle="Ville">{villeOperation(operation, villes) ?? <Vide />}</Lecture>
          <Lecture libelle="Type de bien">{libelleTypeBien(operation.typeBien) ?? <Vide />}</Lecture>
          <Lecture libelle="Nature">{LIBELLES_NATURE[operation.nature]}</Lecture>
          {operation.nature === 'locatif' && (
            <Lecture libelle="Exploitation">
              {operation.exploitations.length ? operation.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') : <Vide />}
            </Lecture>
          )}
          <Lecture libelle="Projet supp.">{operation.projetSupp ? 'Oui' : 'Non'}</Lecture>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Champ id="op-adresse" label="Adresse" requis erreur={erreurs.adresse} className="md:col-span-2">
            <input id="op-adresse" value={adresse} onChange={(e) => setAdresse(e.target.value)} className="cs-input" maxLength={LIMITES_OPERATION.adresse} autoComplete="off" />
          </Champ>
          <Champ id="op-ville" label="Ville">
            <Selecteur id="op-ville" valeur={villeChoix} onChange={setVilleChoix}>
              <option value="">Non renseignée</option>
              {villes.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
              <option value={AUTRE_VILLE}>Autre ville, hors catalogue</option>
            </Selecteur>
          </Champ>
          {villeChoix === AUTRE_VILLE && (
            <Champ id="op-ville-autre" label="Ville hors catalogue" requis erreur={erreurs.villeAutre}>
              <input id="op-ville-autre" value={villeAutre} onChange={(e) => setVilleAutre(e.target.value)} className="cs-input" maxLength={LIMITES_OPERATION.villeAutre} />
            </Champ>
          )}
          <Champ id="op-type" label="Type de bien">
            <Selecteur id="op-type" valeur={typeBien} onChange={setTypeBien}>
              <option value="">Non renseigné</option>
              {TYPES_BIEN_OPERATION.map((t) => <option key={t} value={t}>{LIBELLES_TYPE_BIEN[t]}</option>)}
            </Selecteur>
          </Champ>
          <div className="md:col-span-2">
            <GroupePuces id="op-nature" legende="Nature" erreur={erreurs.nature}>
              {NATURES_OPERATION.map((n) => <Puce key={n} actif={nature === n} onClick={() => setNature(n)}>{LIBELLES_NATURE[n]}</Puce>)}
            </GroupePuces>
          </div>
          {nature === 'locatif' && (
            <div className="md:col-span-2">
              <GroupePuces id="op-exploitation" legende="Exploitation">
                {EXPLOITATIONS_OPERATION.map((e) => (
                  <Puce key={e} actif={exploitations.includes(e)} onClick={() => setExploitations(exploitations.includes(e) ? exploitations.filter((x) => x !== e) : [...exploitations, e])}>
                    {LIBELLES_EXPLOITATION[e]}
                  </Puce>
                ))}
              </GroupePuces>
            </div>
          )}
          <div className="md:col-span-2">
            <Puce actif={projetSupp} onClick={() => setProjetSupp(!projetSupp)}>Projet supp.</Puce>
          </div>
        </div>
      )}
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

// ─── Dates ────────────────────────────────────────────────────────────────────

const GROUPES_DATES: { titre: string; dates: DateOperation[] }[] = [
  { titre: 'Offre et compromis', dates: ['date_offre_validee', 'date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret'] },
  { titre: 'Acte', dates: ['date_acte_prevue', 'date_acte'] },
  { titre: 'Travaux et livraison', dates: ['date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux', 'date_livraison_prevue', 'date_livraison'] },
  { titre: 'Revente', dates: ['date_revente'] },
]

export function BlocDates({ operation, lectureSeule, inscrire, onEnregistre }: PropsBloc) {
  const [dates, setDates] = useState<Record<DateOperation, string>>(
    () => Object.fromEntries(DATES_OPERATION.map((d) => [d, operation.dates[d] ?? ''])) as Record<DateOperation, string>,
  )
  const visibles = DATES_OPERATION.filter((d) => d !== 'date_revente' || operation.nature === 'marchand')
  const payload = useMemo<ColonnesOperation>(
    () => Object.fromEntries(visibles.map((d) => [d, dates[d] || null])) as ColonnesOperation,
    // visibles dépend seulement de la nature
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dates, operation.nature],
  )
  const local = useCallback((c: ColonnesOperation): Partial<Operation> => ({
    dates: { ...operation.dates, ...Object.fromEntries(DATES_OPERATION.filter((d) => d in c).map((d) => [d, c[d] ?? null])) },
  }), [operation.dates])
  const enregistrer = useEnregistrer(operation, onEnregistre, local)
  const { statut, enregistrerMaintenant, erreur } = useBloc(lectureSeule ? null : payload, enregistrer, inscrire, messageErreurOperation)

  return (
    <Section
      titre="Dates"
      id="bloc-dates"
      description={operation.dateCloture ? `Clôturée le ${dateLongue(operation.dateCloture)}.` : undefined}
      statut={<EtatBloc statut={statut} aCorriger={false} lectureSeule={lectureSeule} onReessayer={enregistrerMaintenant} />}
    >
      <div className="space-y-5">
        {GROUPES_DATES.map(({ titre, dates: groupe }) => {
          const champs = groupe.filter((d) => visibles.includes(d))
          if (champs.length === 0) return null
          return (
            <div key={titre}>
              <p className="cs-label mb-2">{titre}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {champs.map((d) => lectureSeule ? (
                  <Lecture key={d} libelle={LIBELLES_DATE[d]}>{operation.dates[d] ? dateLongue(operation.dates[d]) : <Vide />}</Lecture>
                ) : (
                  <Champ key={d} id={`op-${d}`} label={LIBELLES_DATE[d]}>
                    <input id={`op-${d}`} type="date" value={dates[d]} onChange={(e) => setDates({ ...dates, [d]: e.target.value })} className="cs-input" />
                  </Champ>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

// ─── Montants (prix et budgets ; financement et honoraires) ───────────────────

function useMontants(operation: Operation, champs: MontantOperation[]) {
  const [valeurs, setValeurs] = useState<Record<MontantOperation, number | ''>>(
    () => Object.fromEntries(champs.map((m) => [m, operation.montants[m] ?? ''])) as Record<MontantOperation, number | ''>,
  )
  const erreurs = Object.fromEntries(champs.map((m) => {
    const v = valeurs[m]
    return [m, v !== '' && v !== undefined && (v < 0 || v > LIMITES_OPERATION.montantMax || Number.isNaN(v)) ? 'Montant invalide.' : null]
  })) as Record<MontantOperation, string | null>
  return { valeurs, setValeurs, erreurs, aCorriger: champs.some((m) => erreurs[m]) }
}

const versColonnesMontants = (valeurs: Record<MontantOperation, number | ''>, champs: MontantOperation[]): ColonnesOperation =>
  Object.fromEntries(champs.map((m) => [m, valeurs[m] === '' || valeurs[m] === undefined ? null : valeurs[m]])) as ColonnesOperation

function ChampsMontants({ champs, operation, valeurs, setValeurs, erreurs, lectureSeule, aides = {} }: {
  champs: MontantOperation[]
  operation: Operation
  valeurs: Record<MontantOperation, number | ''>
  setValeurs: (v: Record<MontantOperation, number | ''>) => void
  erreurs: Record<MontantOperation, string | null>
  lectureSeule: boolean
  aides?: Partial<Record<MontantOperation, string>>
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {champs.map((m) => lectureSeule ? (
        <Lecture key={m} libelle={LIBELLES_MONTANT[m]}>{operation.montants[m] !== null ? euros(operation.montants[m]) : <Vide>Inconnu</Vide>}</Lecture>
      ) : (
        <Champ key={m} id={`op-${m}`} label={LIBELLES_MONTANT[m]} erreur={erreurs[m]} aide={aides[m] ?? null}>
          <SaisieMontant id={`op-${m}`} valeur={valeurs[m] ?? ''} onChange={(v) => setValeurs({ ...valeurs, [m]: v })} />
        </Champ>
      ))}
    </div>
  )
}

export function BlocPrix({ operation, lectureSeule, inscrire, onEnregistre }: PropsBloc) {
  const champs: MontantOperation[] = ['prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration',
    ...(operation.nature === 'marchand' ? ['prix_revente' as const] : [])]
  const { valeurs, setValeurs, erreurs, aCorriger } = useMontants(operation, ['prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration', 'prix_revente'])
  const cle = champs.join(',')
  const payload = useMemo(
    () => (aCorriger ? null : versColonnesMontants(valeurs, cle.split(',') as MontantOperation[])),
    [aCorriger, valeurs, cle],
  )
  const local = useCallback((c: ColonnesOperation): Partial<Operation> => ({
    montants: { ...operation.montants, ...Object.fromEntries(Object.entries(c)) as Partial<Operation['montants']> },
  }), [operation.montants])
  const enregistrer = useEnregistrer(operation, onEnregistre, local)
  const { statut, enregistrerMaintenant, erreur } = useBloc(lectureSeule ? null : payload, enregistrer, inscrire, messageErreurOperation)

  return (
    <Section titre="Prix et budgets" id="bloc-prix" statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={enregistrerMaintenant} />}>
      <ChampsMontants
        champs={champs} operation={operation} valeurs={valeurs} setValeurs={setValeurs} erreurs={erreurs} lectureSeule={lectureSeule}
        aides={{ prix_achat: 'Le prix obtenu, celui de l’acte.' }}
      />
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

export interface Bareme {
  achat: number
  travaux: number
  total: number
  /** Montant saisi à la main sur la fiche (honoraires_override) : pas de décomposition. */
  force: boolean
}

const CHAMPS_FINANCEMENT: MontantOperation[] = [
  'montant_pret', 'honoraires_achat_factures', 'honoraires_travaux_factures', 'retro_commission_travaux', 'commission_courtier',
]

export function BlocFinancement({ operation, lectureSeule, inscrire, onEnregistre, bareme }: PropsBloc & { bareme: Bareme | null }) {
  const [mode, setMode] = useState<ModeFinancement | null>(operation.financementMode)
  const { valeurs, setValeurs, erreurs, aCorriger } = useMontants(operation, CHAMPS_FINANCEMENT)
  const payload = useMemo(
    () => (aCorriger ? null : { financement_mode: mode, ...versColonnesMontants(valeurs, CHAMPS_FINANCEMENT) }),
    [aCorriger, mode, valeurs],
  )
  const local = useCallback((c: ColonnesOperation): Partial<Operation> => {
    const { financement_mode, ...montants } = c
    return { financementMode: financement_mode ?? null, montants: { ...operation.montants, ...montants as Partial<Operation['montants']> } }
  }, [operation.montants])
  const enregistrer = useEnregistrer(operation, onEnregistre, local)
  const { statut, enregistrerMaintenant, erreur } = useBloc(lectureSeule ? null : payload, enregistrer, inscrire, messageErreurOperation)

  return (
    <Section
      titre="Financement et honoraires"
      id="bloc-financement"
      description="Montants laissés vides tant qu’ils ne sont pas connus ; 0 si rien n’a été facturé."
      statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={enregistrerMaintenant} />}
    >
      <div className="space-y-5">
        {lectureSeule ? (
          <Lecture libelle="Financement">{operation.financementMode ? LIBELLES_MODE_FINANCEMENT[operation.financementMode] : <Vide />}</Lecture>
        ) : (
          <GroupePuces id="op-financement" legende="Financement">
            {MODES_FINANCEMENT.map((m) => (
              <Puce key={m} actif={mode === m} onClick={() => setMode(mode === m ? null : m)}>{LIBELLES_MODE_FINANCEMENT[m]}</Puce>
            ))}
          </GroupePuces>
        )}
        <ChampsMontants
          champs={CHAMPS_FINANCEMENT} operation={operation} valeurs={valeurs} setValeurs={setValeurs} erreurs={erreurs} lectureSeule={lectureSeule}
          aides={{
            retro_commission_travaux: 'Versée par l’entreprise de rénovation.',
            commission_courtier: 'À réception du versement de VANETYS.',
          }}
        />
        {bareme && (
          <div className="rounded-xl border px-4 py-3" style={{ borderColor: 'var(--cs-line)', backgroundColor: 'var(--cs-ivory)' }}>
            <p className="cs-label">Barème actuel, d’après la fiche liée</p>
            <p className="mt-1 text-[14px] font-semibold" style={{ color: 'var(--cs-navy)' }}>{euros(bareme.total)}</p>
            <p className="cs-hint mt-0.5">
              {bareme.force
                ? 'Montant saisi à la main sur la fiche.'
                : `Acquisition ${euros(bareme.achat)}${bareme.travaux > 0 ? `, travaux ${euros(bareme.travaux)}` : ''}. Montant théorique : les honoraires facturés font foi.`}
            </p>
          </div>
        )}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}

// ─── Liens ────────────────────────────────────────────────────────────────────

const LIENS = [
  { cle: 'lien_whatsapp', champ: 'lienWhatsapp', libelle: 'Groupe WhatsApp', regle: /^https:\/\/chat\.whatsapp\.com\//, exemple: 'https://chat.whatsapp.com/…' },
  { cle: 'lien_canva', champ: 'lienCanva', libelle: 'Canva', regle: /^https:\/\//, exemple: 'https://www.canva.com/…' },
  { cle: 'lien_3d', champ: 'lien3d', libelle: 'Visite 3D', regle: /^https:\/\//, exemple: 'https://…' },
] as const

export function BlocLiens({ operation, lectureSeule, inscrire, onEnregistre }: PropsBloc) {
  const [liens, setLiens] = useState<Record<string, string>>(() => ({
    lien_whatsapp: operation.lienWhatsapp ?? '', lien_canva: operation.lienCanva ?? '', lien_3d: operation.lien3d ?? '',
  }))
  const erreurs = Object.fromEntries(LIENS.map((l) => {
    const v = liens[l.cle].trim()
    return [l.cle, v && !l.regle.test(v) ? `Lien invalide : il commence par ${l.cle === 'lien_whatsapp' ? 'https://chat.whatsapp.com/' : 'https://'}` : null]
  })) as Record<string, string | null>
  const aCorriger = Object.values(erreurs).some(Boolean)
  const payload = useMemo<ColonnesOperation | null>(() => (aCorriger ? null : {
    lien_whatsapp: liens.lien_whatsapp.trim() || null, lien_canva: liens.lien_canva.trim() || null, lien_3d: liens.lien_3d.trim() || null,
  }), [aCorriger, liens])
  const local = useCallback((c: ColonnesOperation): Partial<Operation> => ({
    lienWhatsapp: c.lien_whatsapp ?? null, lienCanva: c.lien_canva ?? null, lien3d: c.lien_3d ?? null,
  }), [])
  const enregistrer = useEnregistrer(operation, onEnregistre, local)
  const { statut, enregistrerMaintenant, erreur } = useBloc(lectureSeule ? null : payload, enregistrer, inscrire, messageErreurOperation)

  return (
    <Section titre="Liens" id="bloc-liens" description="Ils deviennent des boutons à un appui en haut de l’opération." statut={<EtatBloc statut={statut} aCorriger={aCorriger} lectureSeule={lectureSeule} onReessayer={enregistrerMaintenant} />}>
      <div className="grid gap-4">
        {LIENS.map((l) => lectureSeule ? (
          <Lecture key={l.cle} libelle={l.libelle}>
            {operation[l.champ] ? <a href={operation[l.champ]!} target="_blank" rel="noopener noreferrer" className="cs-link">{operation[l.champ]}</a> : <Vide />}
          </Lecture>
        ) : (
          <Champ key={l.cle} id={`op-${l.cle}`} label={l.libelle} erreur={erreurs[l.cle]}>
            <input
              id={`op-${l.cle}`} type="url" inputMode="url" value={liens[l.cle]} placeholder={l.exemple}
              onChange={(e) => setLiens({ ...liens, [l.cle]: e.target.value })} className="cs-input"
            />
          </Champ>
        ))}
      </div>
      <ErreurBloc statut={statut} erreur={erreur} />
    </Section>
  )
}
