'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import ChoixClient from '@/components/clients/ChoixClient'
import { Alerte, Champ, GroupePuces, Puce, SaisieMontant, Section, Selecteur } from '@/components/clients/champs'
import { peutEtreCharge, type Compte } from '@/lib/supabase/charge'
import type { Client } from '@/lib/supabase/clients'
import {
  LIMITES_OPERATION, creerOperation, lierFiche, messageErreurOperation,
  type ExploitationOperation, type FicheResume,
} from '@/lib/supabase/operations'
import {
  ETAPES, EXPLOITATIONS_OPERATION, LIBELLES_DATE, LIBELLES_ETAPE, LIBELLES_EXPLOITATION, LIBELLES_MONTANT, LIBELLES_NATURE,
  NATURES_OPERATION, jalon, rangEtape,
  type DateOperation, type Etape, type MontantOperation, type NatureOperation,
} from '@/lib/data/suivi'
import { LIBELLES_TYPE_BIEN, TYPES_BIEN_OPERATION } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import { LienRetour } from '@/components/layout/retour'
import { effacerBrouillon, lireBrouillon, useBrouillon } from '@/lib/hooks/brouillon'
import { BandeauBrouillon } from '@/components/ui/bandeau-brouillon'

// Nouvelle opération (spécification v2, section 9, écran 7), depuis un client ou
// une fiche. Depuis une fiche, le formulaire est prérempli une seule fois
// (operationDepuisFiche, lib/calculs/depuisProjet.ts), la fiche est d'abord
// rattachée au client, puis l'opération est créée. Le référent est le chargé du
// client ; la déco par défaut rejoint d'office une opération locative ou RP.

const AUTRE_VILLE = '__autre'
const MONTANTS_SAISIS: MontantOperation[] = ['prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration']

export interface Prerempli {
  adresse: string
  villeId: string | null
  villeAutre: string | null
  typeBien: string | null
  prixAffiche: number | null
  budgetTravaux: number | null
  budgetDecoration: number | null
  exploitations: ExploitationOperation[]
}

/** Saisie gardée en brouillon (lib/hooks/brouillon.ts) : reprise après un rechargement ou une fermeture. */
interface SaisieOperation {
  clientId: string
  adresse: string
  villeChoix: string
  villeAutre: string
  typeBien: string
  nature: NatureOperation
  exploitations: ExploitationOperation[]
  etape: Etape
  dates: Partial<Record<DateOperation, string>>
  comptant: boolean
  montants: Record<MontantOperation, number | ''>
  /** null : coché d'office si le client a déjà une opération. */
  suppChoisi: boolean | null
  chargeChoisi: string | null
}

/** Brouillon relu, ramené à ce que le formulaire propose encore (client, ville, référent disparus : écartés). */
function saisieDepuisBrouillon(b: Partial<SaisieOperation>, depart: SaisieOperation, ids: { clients: string[]; villes: string[]; referents: string[]; clientFixe: boolean }): SaisieOperation {
  const texteOu = (v: unknown, d: string) => (typeof v === 'string' ? v : d)
  return {
    clientId: ids.clientFixe ? depart.clientId : ids.clients.includes(b.clientId as string) ? b.clientId! : depart.clientId,
    adresse: texteOu(b.adresse, depart.adresse),
    villeChoix: b.villeChoix === AUTRE_VILLE || ids.villes.includes(b.villeChoix as string) || b.villeChoix === '' ? b.villeChoix! : depart.villeChoix,
    villeAutre: texteOu(b.villeAutre, depart.villeAutre),
    typeBien: texteOu(b.typeBien, depart.typeBien),
    nature: NATURES_OPERATION.includes(b.nature as NatureOperation) ? b.nature! : depart.nature,
    exploitations: Array.isArray(b.exploitations) ? b.exploitations.filter((e) => EXPLOITATIONS_OPERATION.includes(e)) : depart.exploitations,
    etape: ETAPES.includes(b.etape as Etape) && b.etape !== 'terminee' ? b.etape! : depart.etape,
    dates: b.dates && typeof b.dates === 'object' ? b.dates : depart.dates,
    comptant: typeof b.comptant === 'boolean' ? b.comptant : depart.comptant,
    montants: b.montants && typeof b.montants === 'object' ? { ...depart.montants, ...b.montants } : depart.montants,
    suppChoisi: typeof b.suppChoisi === 'boolean' ? b.suppChoisi : null,
    chargeChoisi: b.chargeChoisi && ids.referents.includes(b.chargeChoisi) ? b.chargeChoisi : null,
  }
}

/** Dates connues à la création : celles des étapes jusqu'à l'étape de départ comprise. */
function datesJusqua(etape: Etape, nature: NatureOperation): DateOperation[] {
  const dates: DateOperation[] = []
  for (const e of ETAPES.filter((x) => rangEtape(x) <= rangEtape(etape))) {
    const { evenement, prevues } = jalon(e, nature)
    for (const d of [evenement, ...prevues]) if (d && !dates.includes(d)) dates.push(d)
  }
  return dates
}

export default function FormulaireNouvelleOperation({ clients, clientFixe, clientCree = null, fiche, prerempli, dejaUneOperation, moi, comptes, villes }: {
  /** Clients proposés quand l'opération ne part ni d'un client ni d'une fiche rattachée. */
  clients: { id: string; nom: string; chargeId: string | null }[]
  clientFixe: Client | null
  /** Client créé à l'instant depuis ce formulaire : choisi au retour, le reste de la saisie revient du brouillon. */
  clientCree?: string | null
  fiche: FicheResume | null
  prerempli: Prerempli | null
  /** Clients qui ont déjà une opération (non abandonnée) : « Projet supp. » coché d'office pour eux. */
  dejaUneOperation: ReadonlySet<string>
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
}) {
  const router = useRouter()
  const referents = comptes.filter(peutEtreCharge)
  // Le chargé distingue deux clients au même nom
  const clientsProposes = useMemo(
    () => clients.map((c) => ({ id: c.id, nom: c.nom, detail: comptes.find((x) => x.id === c.chargeId)?.nom ?? null })),
    [clients, comptes],
  )
  // Saisie de départ (préremplie depuis la fiche), puis le brouillon d'une saisie interrompue s'il y en a un
  const [depart] = useState<SaisieOperation>(() => ({
    clientId: clientFixe?.id ?? '',
    adresse: prerempli?.adresse ?? '',
    villeChoix: prerempli?.villeId ?? (prerempli?.villeAutre ? AUTRE_VILLE : ''),
    villeAutre: prerempli?.villeAutre ?? '',
    typeBien: prerempli?.typeBien ?? '',
    nature: 'locatif',
    exploitations: prerempli?.exploitations ?? [],
    etape: 'sous_offre',
    dates: {},
    comptant: false,
    montants: {
      prix_affiche: prerempli?.prixAffiche ?? '', prix_achat: '', budget_travaux: prerempli?.budgetTravaux ?? '',
      budget_decoration: prerempli?.budgetDecoration ?? '',
    } as Record<MontantOperation, number | ''>,
    suppChoisi: null,
    chargeChoisi: null,
  }))
  const cleBrouillon = `operation.nouvelle${fiche ? `.fiche.${fiche.id}` : clientFixe ? `.client.${clientFixe.id}` : ''}`
  // Base du brouillon : le préremplissage du moment (fiche modifiée) l'écarte
  const baseBrouillon = JSON.stringify(depart)
  const [brouillon, setBrouillon] = useState(() => lireBrouillon<Partial<SaisieOperation>>(cleBrouillon, baseBrouillon))
  const [initiale] = useState<SaisieOperation>(() => {
    const s = brouillon
      ? saisieDepuisBrouillon(brouillon.valeurs, depart, {
          clients: clients.map((c) => c.id), villes: villes.map((v) => v.id), referents: referents.map((c) => c.id), clientFixe: !!clientFixe,
        })
      : depart
    return clients.some((c) => c.id === clientCree) ? { ...s, clientId: clientCree!, chargeChoisi: null, suppChoisi: null } : s
  })
  const [clientId, setClientId] = useState(initiale.clientId)
  const [adresse, setAdresse] = useState(initiale.adresse)
  const [villeChoix, setVilleChoix] = useState(initiale.villeChoix)
  const [villeAutre, setVilleAutre] = useState(initiale.villeAutre)
  const [typeBien, setTypeBien] = useState(initiale.typeBien)
  const [nature, setNature] = useState<NatureOperation>(initiale.nature)
  const [exploitations, setExploitations] = useState<ExploitationOperation[]>(initiale.exploitations)
  const [etape, setEtape] = useState<Etape>(initiale.etape)
  const [dates, setDates] = useState<Partial<Record<DateOperation, string>>>(initiale.dates)
  const [comptant, setComptant] = useState(initiale.comptant)
  const [montants, setMontants] = useState<Record<MontantOperation, number | ''>>(initiale.montants)
  const [suppChoisi, setSuppChoisi] = useState(initiale.suppChoisi)
  const aDejaUneOperation = dejaUneOperation.has(clientId)
  const projetSupp = suppChoisi ?? aDejaUneOperation
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [tentee, setTentee] = useState(false)

  const client = clientFixe ?? null
  const chargeDuClient = client?.chargeId ?? clients.find((c) => c.id === clientId)?.chargeId ?? null
  const referentParDefaut = referents.find((c) => c.id === chargeDuClient)?.id ?? (moi && peutEtreCharge(moi) ? moi.id : '')
  const [chargeChoisi, setChargeChoisi] = useState<string | null>(initiale.chargeChoisi)
  const chargeId = chargeChoisi ?? referentParDefaut

  const retour = client ? { href: `/clients/${client.id}`, libelle: client.nom } : fiche ? { href: `/projets/${fiche.id}`, libelle: fiche.nom } : { href: '/operations', libelle: 'Opérations' }

  // ─── Brouillon ─────────────────────────────────────────────────────────────
  const saisie = useMemo<SaisieOperation>(() => ({
    clientId, adresse, villeChoix, villeAutre, typeBien, nature, exploitations, etape, dates, comptant, montants, suppChoisi, chargeChoisi,
  }), [clientId, adresse, villeChoix, villeAutre, typeBien, nature, exploitations, etape, dates, comptant, montants, suppChoisi, chargeChoisi])
  const modifie = JSON.stringify(saisie) !== baseBrouillon
  const { garde, effacer } = useBrouillon(cleBrouillon, saisie, { modifie, base: baseBrouillon, reprise: brouillon })
  // Fermeture de l'onglet si le navigateur n'a pas pu garder la saisie
  useEffect(() => {
    if (!modifie || envoi || garde) return
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', avertir)
    return () => window.removeEventListener('beforeunload', avertir)
  }, [modifie, envoi, garde])
  const annuler = () => {
    if (modifie && !window.confirm('Abandonner cette nouvelle opération ? La saisie sera perdue.')) return
    effacer()
    router.push(retour.href)
  }
  /** Le client n'existe pas encore : on le crée, puis on revient ici (la saisie est gardée en brouillon). */
  const creerLeClient = (nom: string) => {
    const p = new URLSearchParams({ pour: 'operation', nom })
    if (fiche) p.set('fiche', fiche.id)
    router.push(`/clients/nouveau?${p}`)
  }
  const repartir = () => {
    effacerBrouillon(cleBrouillon)
    setClientId(depart.clientId); setAdresse(depart.adresse); setVilleChoix(depart.villeChoix); setVilleAutre(depart.villeAutre)
    setTypeBien(depart.typeBien); setNature(depart.nature); setExploitations(depart.exploitations); setEtape(depart.etape)
    setDates(depart.dates); setComptant(depart.comptant); setMontants(depart.montants); setSuppChoisi(depart.suppChoisi)
    setChargeChoisi(depart.chargeChoisi); setTentee(false)
    setBrouillon(null)
  }

  const decos = comptes.filter((c) => c.actif && c.fonctions.includes('deco'))
  const decoParDefaut = (nature === 'locatif' || nature === 'rp') && decos.length === 1 && decos[0].id !== chargeId ? decos[0] : null
  const champsDates = useMemo(() => datesJusqua(etape, nature).filter((d) => !(comptant && d === 'date_limite_pret')), [etape, nature, comptant])

  const longueurAdresse = adresse.trim().length
  const erreurs = {
    client: !clientId ? 'Choisissez le client.' : null,
    adresse: longueurAdresse < LIMITES_OPERATION.adresseMin || longueurAdresse > LIMITES_OPERATION.adresse
      ? `L’adresse fait de ${LIMITES_OPERATION.adresseMin} à ${LIMITES_OPERATION.adresse} caractères.` : null,
    villeAutre: villeChoix === AUTRE_VILLE && (villeAutre.trim().length < LIMITES_OPERATION.villeAutreMin || villeAutre.trim().length > LIMITES_OPERATION.villeAutre)
      ? `La ville fait de ${LIMITES_OPERATION.villeAutreMin} à ${LIMITES_OPERATION.villeAutre} caractères.` : null,
    referent: !chargeId ? 'Une opération en cours a toujours un référent.' : null,
    ...Object.fromEntries(MONTANTS_SAISIS.map((m) => {
      const v = montants[m]
      return [m, v !== '' && (v < 0 || v > LIMITES_OPERATION.montantMax) ? 'Montant invalide.' : null]
    })),
  } as Record<string, string | null>
  const aCorriger = Object.values(erreurs).some(Boolean)
  const montrer = (cle: string) => (tentee ? erreurs[cle] : null)

  const creer = async () => {
    setTentee(true)
    if (aCorriger) return
    setEnvoi(true)
    setErreur(null)
    try {
      // Depuis une fiche : d'abord la rattacher au client (seul son propriétaire le peut)
      if (fiche && fiche.clientId !== clientId) await lierFiche(fiche.id, clientId)
      const id = await creerOperation({
        clientId,
        ficheId: fiche?.id ?? null,
        adresse,
        villeId: villeChoix && villeChoix !== AUTRE_VILLE ? villeChoix : null,
        villeAutre: villeChoix === AUTRE_VILLE ? villeAutre : null,
        typeBien: typeBien || null,
        nature,
        exploitations: nature === 'locatif' ? exploitations : [],
        projetSupp,
        etape,
        chargeId,
        dates: Object.fromEntries(champsDates.filter((d) => dates[d]).map((d) => [d, dates[d]!])),
        montants: Object.fromEntries(MONTANTS_SAISIS.filter((m) => montants[m] !== '').map((m) => [m, montants[m] as number])),
        financementMode: comptant ? 'comptant' : null,
      })
      effacer()
      router.push(`/operations/${id}?creee=1`)
    } catch (err) {
      setErreur(messageErreurOperation(err))
      setEnvoi(false)
    }
  }


  return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 pt-8 pb-16">
      <LienRetour href={retour.href} libelle={retour.libelle} />
      <h1 className="cs-h1">Nouvelle opération</h1>
      <p className="cs-sub mt-1">
        {fiche ? `Préremplie depuis la fiche « ${fiche.nom} ».` : 'Le bien visé pour ce client. Le reste se complète ensuite, sur l’opération.'}
      </p>
      {brouillon && !clientCree && (
        <div className="mt-4">
          <BandeauBrouillon enregistreLe={brouillon.enregistreLe} onRepartir={repartir} />
        </div>
      )}

      <div className="mt-6 space-y-5">
        <Section titre="Client et bien" id="nouvelle-bien">
          <div className="grid gap-4 md:grid-cols-2">
            {client ? (
              <div className="md:col-span-2">
                <p className="cs-field-label">Client</p>
                <p className="mt-1 text-[14px] font-semibold" style={{ color: 'var(--cs-navy)' }}>{client.nom}</p>
              </div>
            ) : (
              <Champ id="nouvelle-client" label="Client" requis erreur={montrer('client')} className="md:col-span-2"
                aide={fiche ? 'La fiche sera rattachée à ce client.' : null}>
                <ChoixClient
                  id="nouvelle-client" valeur={clientId} clients={clientsProposes} erreur={montrer('client')}
                  aide={fiche ? 'La fiche sera rattachée à ce client.' : null} onChange={(v) => { setClientId(v); setChargeChoisi(null); setSuppChoisi(null) }} onCreer={creerLeClient}
                />
              </Champ>
            )}
            <Champ id="nouvelle-adresse" label="Adresse" requis erreur={montrer('adresse')} className="md:col-span-2">
              <input id="nouvelle-adresse" value={adresse} onChange={(e) => setAdresse(e.target.value)} className="cs-input" maxLength={LIMITES_OPERATION.adresse} autoComplete="off" />
            </Champ>
            <Champ id="nouvelle-ville" label="Ville">
              <Selecteur id="nouvelle-ville" valeur={villeChoix} onChange={setVilleChoix}>
                <option value="">Non renseignée</option>
                {villes.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
                <option value={AUTRE_VILLE}>Autre ville, hors catalogue</option>
              </Selecteur>
            </Champ>
            {villeChoix === AUTRE_VILLE && (
              <Champ id="nouvelle-ville-autre" label="Ville hors catalogue" requis erreur={montrer('villeAutre')}>
                <input id="nouvelle-ville-autre" value={villeAutre} onChange={(e) => setVilleAutre(e.target.value)} className="cs-input" maxLength={LIMITES_OPERATION.villeAutre} />
              </Champ>
            )}
            <Champ id="nouvelle-type" label="Type de bien">
              <Selecteur id="nouvelle-type" valeur={typeBien} onChange={setTypeBien}>
                <option value="">Non renseigné</option>
                {TYPES_BIEN_OPERATION.map((t) => <option key={t} value={t}>{LIBELLES_TYPE_BIEN[t]}</option>)}
              </Selecteur>
            </Champ>
            <div className="md:col-span-2">
              <GroupePuces id="nouvelle-nature" legende="Nature">
                {NATURES_OPERATION.map((n) => <Puce key={n} actif={nature === n} onClick={() => setNature(n)}>{LIBELLES_NATURE[n]}</Puce>)}
              </GroupePuces>
            </div>
            {nature === 'locatif' && (
              <div className="md:col-span-2">
                <GroupePuces id="nouvelle-exploitation" legende="Exploitation">
                  {EXPLOITATIONS_OPERATION.map((e) => (
                    <Puce key={e} actif={exploitations.includes(e)} onClick={() => setExploitations(exploitations.includes(e) ? exploitations.filter((x) => x !== e) : [...exploitations, e])}>
                      {LIBELLES_EXPLOITATION[e]}
                    </Puce>
                  ))}
                </GroupePuces>
              </div>
            )}
            <div className="md:col-span-2">
              <Puce actif={projetSupp} onClick={() => setSuppChoisi(!projetSupp)}>Projet supp.</Puce>
              {aDejaUneOperation && <p className="cs-hint mt-1.5">{suppChoisi === null ? 'Coché d’office : ce client a déjà une opération.' : 'Ce client a déjà une opération.'}</p>}
            </div>
          </div>
        </Section>

        <Section titre="Étape et dates connues" id="nouvelle-etape">
          <div className="space-y-4">
            <GroupePuces id="nouvelle-etape-depart" legende="Étape de départ">
              {ETAPES.filter((e) => e !== 'terminee').map((e) => <Puce key={e} actif={etape === e} onClick={() => setEtape(e)}>{LIBELLES_ETAPE[e]}</Puce>)}
            </GroupePuces>
            {champsDates.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                {champsDates.map((d) => (
                  <Champ key={d} id={`nouvelle-${d}`} label={LIBELLES_DATE[d]}>
                    <input id={`nouvelle-${d}`} type="date" value={dates[d] ?? ''} onChange={(e) => setDates({ ...dates, [d]: e.target.value })} className="cs-input" />
                  </Champ>
                ))}
              </div>
            )}
            {rangEtape(etape) >= rangEtape('compromis') && (
              <Puce actif={comptant} onClick={() => setComptant(!comptant)}>Achat comptant</Puce>
            )}
          </div>
        </Section>

        <Section titre="Prix et budgets" id="nouvelle-prix" description="Facultatifs ; ils se complètent aussi sur l’opération.">
          <div className="grid gap-4 sm:grid-cols-2">
            {MONTANTS_SAISIS.map((m) => (
              <Champ key={m} id={`nouvelle-${m}`} label={LIBELLES_MONTANT[m]} erreur={montrer(m)} aide={m === 'prix_achat' ? 'Le prix obtenu, celui de l’acte.' : null}>
                <SaisieMontant id={`nouvelle-${m}`} valeur={montants[m]} onChange={(v) => setMontants({ ...montants, [m]: v })} />
              </Champ>
            ))}
          </div>
        </Section>

        <Section titre="Équipe" id="nouvelle-equipe">
          <div className="grid gap-4 md:grid-cols-2">
            <Champ id="nouvelle-referent" label="Référent" requis erreur={montrer('referent')} aide={chargeDuClient && chargeId === chargeDuClient ? 'Le chargé du client.' : null}>
              <Selecteur id="nouvelle-referent" valeur={chargeId} onChange={(v) => setChargeChoisi(v)} erreur={montrer('referent')}>
                <option value="">Choisir…</option>
                {referents.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.id === moi?.id ? ' (vous)' : ''}</option>)}
              </Selecteur>
            </Champ>
            <div className="min-w-0">
              <p className="cs-field-label">Déco</p>
              <p className="mt-2 text-[13.5px]" style={{ color: 'var(--cs-ink)' }}>
                {decoParDefaut
                  ? `${decoParDefaut.nom} rejoindra l’opération.`
                  : nature === 'marchand' ? 'Aucune déco d’office sur un achat-revente.' : 'À ajouter sur l’opération si besoin.'}
              </p>
            </div>
          </div>
        </Section>

        {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
        {tentee && aCorriger && <Alerte ton="attention">Quelques champs sont à corriger avant de créer l’opération.</Alerte>}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={annuler} className="cs-btn cs-btn-lg px-5">Annuler</button>
          <button type="button" className="cs-btn cs-btn-gold cs-btn-lg px-5" onClick={creer} disabled={envoi}>
            {envoi ? 'Création…' : 'Créer l’opération'}
          </button>
        </div>
      </div>
    </div>
  )
}
