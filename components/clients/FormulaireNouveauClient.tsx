'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDownIcon, ExternalLinkIcon, PlusIcon, Trash2Icon, XIcon } from 'lucide-react'
import ChampsPersonne from './ChampsPersonne'
import CriteresClient from './CriteresClient'
import OrigineClient from './OrigineClient'
import { Alerte, Champ, Puce, Section, Selecteur, decritPar, styleErreur } from './champs'
import { peutEtreCharge, type Compte } from '@/lib/supabase/charge'
import type { Partenaire } from '@/lib/supabase/partenaires'
import { adresseValide } from '@/lib/data/mails'
import type { Ville } from '@/lib/data/villes'
import {
  CRITERES_VIDES, LIMITES_CLIENT, ORIGINE_VIDE, PERSONNE_VIDE,
  clientsSimilaires, creerClient, erreurBudget, erreursOrigine, erreursPersonne, messageErreurClient,
  nomClientSuggere, normaliserEmail, personneVide,
  type ClientSimilaire, type SaisieCriteres, type SaisieOrigine, type SaisiePersonne,
} from '@/lib/supabase/clients'
import { telephoneE164 } from '@/lib/utils/telephone'
import { aujourdhuiParis, decalerJours } from '@/lib/utils/dates'
import { LienRetour } from '@/components/layout/retour'
import { effacerBrouillon, lireBrouillon, useBrouillon } from '@/lib/hooks/brouillon'
import { BandeauBrouillon } from '@/components/ui/bandeau-brouillon'

// Nouveau client (spécification v2, section 9, écran 6) : moins d'une minute en
// sortant du rendez-vous de signature. Nom affiché, personnes, date de
// signature, chargé (moi par défaut), origine obligatoire, critères repliés.
// Les doublons s'affichent pendant la saisie, sans perdre ce qui est tapé.
// Feuille plein écran sur téléphone et tablette, page ordinaire en grand écran.

const MAX_PERSONNES = 6
const DELAI_DOUBLONS_MS = 500

interface PersonneSaisie { cle: number; saisie: SaisiePersonne }

/** Saisie gardée en brouillon (lib/hooks/brouillon.ts) : reprise après un rechargement ou une fermeture. */
interface SaisieClient {
  nom: string
  personnes: PersonneSaisie[]
  dateSignature: string
  chargeId: string
  origine: SaisieOrigine
  criteres: SaisieCriteres
  criteresOuverts: boolean
}
const CLE_BROUILLON = 'client.nouveau'

const MOTIFS: Record<ClientSimilaire['motif'], string> = {
  email: 'même mail',
  telephone: 'même téléphone',
  nom: 'nom proche',
}

/** Haut de la feuille sur téléphone et tablette (fermer, titre) ; en grand écran, fil d'Ariane et titre. */
export function EnTeteNouveauClient({ onAnnuler, children }: { onAnnuler: () => void; children: ReactNode }) {
  return (
    <>
      <div
        className="sticky top-0 z-20 flex items-center gap-1 border-b border-[var(--cs-line)] bg-white/95 px-2 backdrop-blur lg:hidden"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <button
          type="button" onClick={onAnnuler} aria-label="Annuler et fermer"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)]"
        >
          <XIcon size={20} strokeWidth={2} aria-hidden="true" />
        </button>
        <h1 className="cs-h2 py-3.5">Nouveau client</h1>
      </div>
      <div className="mx-auto max-w-[880px] px-4 pt-5 pb-48 md:px-10 lg:pt-8">
        <div className="hidden lg:block">
          <LienRetour href="/clients" libelle="Clients" />
          <h1 className="cs-h1">Nouveau client</h1>
        </div>
        {children}
      </div>
    </>
  )
}

/** Conteneur : feuille plein écran sous 1 024 px (par-dessus la barre d'onglets), page ordinaire au-delà. */
export function FeuilleNouveauClient({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--cs-ivory)] lg:static lg:z-auto lg:overflow-visible lg:bg-transparent">
      {children}
    </div>
  )
}

export default function FormulaireNouveauClient({ moi, comptes, villes, partenaires: partenairesInitiaux, clients, pourOperation = null }: {
  moi: Compte
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  /** Clients existants, pour choisir un parrain. */
  clients: { id: string; nom: string }[]
  /** Demandé par « Nouvelle opération » : nom déjà tapé, et retour à cette opération une fois le client créé. */
  pourOperation?: { nom: string; ficheId: string | null } | null
}) {
  const router = useRouter()
  // Son propre brouillon, pour ce nom-là : un autre client laissé en cours de saisie n'est ni repris ni perdu
  const nomDemande = pourOperation?.nom.trim().slice(0, LIMITES_CLIENT.nom) ?? ''
  const cleBrouillon = pourOperation ? `${CLE_BROUILLON}.operation` : CLE_BROUILLON
  const baseBrouillon = pourOperation ? nomDemande : null
  // Saisie de départ, puis le brouillon d'une saisie interrompue s'il y en a un
  const [depart] = useState<SaisieClient>(() => ({
    nom: nomDemande,
    personnes: [{ cle: 0, saisie: PERSONNE_VIDE }],
    dateSignature: aujourdhuiParis(),
    // Moi par défaut si j'ai la fonction chargé ; sinon (gestion, déco) le client part à attribuer
    chargeId: peutEtreCharge(moi) ? moi.id : '',
    origine: ORIGINE_VIDE,
    criteres: CRITERES_VIDES,
    criteresOuverts: false,
  }))
  const [brouillon, setBrouillon] = useState(() => lireBrouillon<Partial<SaisieClient>>(cleBrouillon, baseBrouillon))
  const [initiale] = useState<SaisieClient>(() => {
    const b = brouillon?.valeurs
    if (!b) return depart
    const personnesBrouillon = Array.isArray(b.personnes)
      ? b.personnes.filter((p) => p && typeof p.cle === 'number' && p.saisie && typeof p.saisie === 'object')
          .map((p) => ({ cle: p.cle, saisie: { ...PERSONNE_VIDE, ...p.saisie } }))
      : []
    return {
      nom: typeof b.nom === 'string' ? b.nom : depart.nom,
      personnes: personnesBrouillon.length ? personnesBrouillon : depart.personnes,
      dateSignature: typeof b.dateSignature === 'string' ? b.dateSignature : depart.dateSignature,
      // Chargé du brouillon qui n'est plus proposé (compte désactivé) : celui de départ
      chargeId: b.chargeId === '' || comptes.some((c) => c.id === b.chargeId && peutEtreCharge(c)) ? b.chargeId! : depart.chargeId,
      origine: b.origine && typeof b.origine === 'object' ? { ...ORIGINE_VIDE, ...b.origine } : depart.origine,
      criteres: b.criteres && typeof b.criteres === 'object' ? { ...CRITERES_VIDES, ...b.criteres } : depart.criteres,
      criteresOuverts: b.criteresOuverts === true,
    }
  })
  const [nom, setNom] = useState(initiale.nom)
  const [personnes, setPersonnes] = useState<PersonneSaisie[]>(initiale.personnes)
  const [derniereAjoutee, setDerniereAjoutee] = useState<number | null>(null)
  const [dateSignature, setDateSignature] = useState(initiale.dateSignature)
  const [chargeId, setChargeId] = useState(initiale.chargeId)
  const [origine, setOrigine] = useState<SaisieOrigine>(initiale.origine)
  const [criteres, setCriteres] = useState<SaisieCriteres>(initiale.criteres)
  const [criteresOuverts, setCriteresOuverts] = useState(initiale.criteresOuverts)
  const [partenaires, setPartenaires] = useState(partenairesInitiaux)
  const [tentative, setTentative] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreurServeur, setErreurServeur] = useState<string | null>(null)
  const [similaires, setSimilaires] = useState<ClientSimilaire[]>([])
  const resumeRef = useRef<HTMLDivElement>(null)

  const aujourdhui = aujourdhuiParis()
  const saisies = personnes.map((p) => p.saisie)
  const nomSuggere = nomClientSuggere(saisies)
  const nomEffectif = (nom.trim() || nomSuggere).trim()
  const charges = comptes.filter(peutEtreCharge)

  const erreurs = erreursNouveauClient({ nomEffectif, personnes, dateSignature, aujourdhui, origine, budget: criteres.budget })

  const erreurNom = tentative ? erreurs.find((e) => e.id === 'client-nom')?.message ?? null : null
  const erreurDate = tentative ? erreurs.find((e) => e.id === 'client-date')?.message ?? null : null
  const modifie = nom.trim() !== depart.nom || saisies.some((p) => !personneVide(p)) || !!origine.origine
    || JSON.stringify(criteres) !== JSON.stringify(CRITERES_VIDES)

  // ─── Doublons, pendant la saisie ────────────────────────────────────────────
  // Clé faite des valeurs normalisées : remettre un numéro en forme ne relance rien.
  const requeteDoublons = JSON.stringify({
    nom: nomEffectif,
    emails: saisies.map((p) => normaliserEmail(p.email)).filter((e): e is string => !!e && adresseValide(e)),
    telephones: saisies.map((p) => telephoneE164(p.telephone, p.pays)).filter((t): t is string => !!t),
  })
  useEffect(() => {
    const { nom: n, emails, telephones } = JSON.parse(requeteDoublons) as { nom: string; emails: string[]; telephones: string[] }
    let annule = false
    const minuterie = setTimeout(() => {
      clientsSimilaires(n, emails, telephones)
        .then((r) => { if (!annule) setSimilaires(r) })
        .catch((err) => {
          console.error('Recherche de doublons échouée :', err)
          if (!annule) setSimilaires([])
        })
    }, DELAI_DOUBLONS_MS)
    return () => { annule = true; clearTimeout(minuterie) }
  }, [requeteDoublons])

  // ─── Brouillon ─────────────────────────────────────────────────────────────
  const { garde, effacer } = useBrouillon<SaisieClient>(
    cleBrouillon,
    { nom, personnes, dateSignature, chargeId, origine, criteres, criteresOuverts },
    { modifie, base: baseBrouillon, reprise: brouillon },
  )
  const repartir = () => {
    effacerBrouillon(cleBrouillon)
    setNom(depart.nom); setPersonnes(depart.personnes); setDateSignature(depart.dateSignature); setChargeId(depart.chargeId)
    setOrigine(depart.origine); setCriteres(depart.criteres); setCriteresOuverts(depart.criteresOuverts); setTentative(false)
    setBrouillon(null)
  }

  // Fermeture de l'onglet avec une saisie en cours, si le navigateur n'a pas pu la garder en brouillon
  useEffect(() => {
    if (!modifie || envoi || garde) return
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', avertir)
    return () => window.removeEventListener('beforeunload', avertir)
  }, [modifie, envoi, garde])

  // ─── Actions ────────────────────────────────────────────────────────────────
  const modifierPersonne = (cle: number, saisie: SaisiePersonne) =>
    setPersonnes((liste) => liste.map((p) => (p.cle === cle ? { cle, saisie } : p)))
  const ajouterPersonne = () => {
    const cle = Math.max(...personnes.map((p) => p.cle)) + 1
    setPersonnes((liste) => [...liste, { cle, saisie: PERSONNE_VIDE }])
    setDerniereAjoutee(cle)
  }
  const retirerPersonne = (cle: number) => setPersonnes((liste) => liste.filter((p) => p.cle !== cle))

  const annuler = () => {
    if (modifie && !window.confirm('Abandonner ce nouveau client ? La saisie sera perdue.')) return
    effacer()
    if (window.history.length > 1) router.back()
    else router.push('/clients')
  }

  const creer = async (e: React.FormEvent) => {
    e.preventDefault()
    setTentative(true)
    if (erreurs.length > 0) {
      // Budget à corriger dans les critères repliés : on les ouvre pour que le lien du récapitulatif y mène
      if (erreurs.some((er) => er.id === 'client-criteres-budget')) setCriteresOuverts(true)
      requestAnimationFrame(() => resumeRef.current?.focus())
      return
    }
    setEnvoi(true)
    setErreurServeur(null)
    try {
      const id = await creerClient({
        nom: nomEffectif,
        dateSignature,
        chargeId: chargeId || null,
        origine,
        criteres,
        personnes: saisies,
      })
      effacer()
      // Remplace la page de création dans l'historique : « retour » ne rouvre pas un formulaire vide
      if (!pourOperation) return router.replace(`/clients/${id}?cree=1`)
      const p = new URLSearchParams({ client_cree: id })
      if (pourOperation.ficheId) p.set('fiche', pourOperation.ficheId)
      router.replace(`/operations/nouvelle?${p}`)
    } catch (err) {
      setErreurServeur(messageErreurClient(err))
      setEnvoi(false)
      requestAnimationFrame(() => resumeRef.current?.focus())
    }
  }

  const resume = (tentative && erreurs.length > 0) || erreurServeur
  const aideCharge = chargeId === moi.id
    ? 'Vous. Choisissez un collègue pour créer le client à sa place.'
    : chargeId
      ? 'Ce collègue sera le chargé du client.'
      : 'Le client reste à attribuer : toute l’équipe peut le modifier.'

  return (
    <>
      <EnTeteNouveauClient onAnnuler={annuler}>
        <p className="mt-1 mb-6 max-w-[64ch] text-[13px] leading-relaxed lg:mt-2" style={{ color: 'var(--cs-mist)' }}>
          {pourOperation && <><strong className="font-semibold" style={{ color: 'var(--cs-navy)' }}>Vous reviendrez à la nouvelle opération une fois le client créé.</strong>{' '}</>}
          Le jour de la signature du contrat d’accompagnement. Le reste (critères, notes, autres personnes) se complète ensuite sur la fiche du client.
        </p>
        {brouillon && (
          <div className="mb-5">
            <BandeauBrouillon enregistreLe={brouillon.enregistreLe} onRepartir={repartir} />
          </div>
        )}

        <form id="nouveau-client" onSubmit={creer} noValidate className="space-y-5">
          {resume && (
            <div ref={resumeRef} tabIndex={-1} className="outline-none">
              {erreurServeur ? (
                <Alerte ton="erreur">{erreurServeur}</Alerte>
              ) : (
                <Alerte ton="erreur">
                  <p className="font-bold">{erreurs.length > 1 ? `${erreurs.length} points à corriger` : 'Un point à corriger'}</p>
                  <ul className="mt-1 space-y-0.5 font-medium">
                    {erreurs.map((e, i) => (
                      <li key={`${e.id}-${i}`}>
                        <a href={`#${e.id}`} className="underline underline-offset-2">{e.message}</a>
                      </li>
                    ))}
                  </ul>
                </Alerte>
              )}
            </div>
          )}

          <Section titre="Client" description="Le dossier d’un foyer, d’un groupe ou d’une société : un couple est un seul client, avec deux personnes.">
            <div className="grid gap-5">
              <Champ
                id="client-nom" label="Nom affiché" erreur={erreurNom}
                aide={nomSuggere && !nom.trim() ? `Laissé vide : « ${nomSuggere} », d’après les personnes.` : 'Tel qu’il apparaîtra partout, par exemple « Martin et Alexis T. ».'}
              >
                <input
                  id="client-nom" value={nom} onChange={(e) => setNom(e.target.value)}
                  placeholder={nomSuggere || 'Martin et Alexis T.'} maxLength={LIMITES_CLIENT.nom} autoComplete="off"
                  aria-invalid={erreurNom ? true : undefined}
                  aria-describedby={decritPar('client-nom', erreurNom, 'aide')}
                  style={styleErreur(erreurNom)}
                  className="cs-input"
                />
              </Champ>

              <div className="grid gap-3">
                {personnes.map(({ cle, saisie }, i) => (
                  <div key={cle} className="rounded-xl border border-[var(--cs-line-soft)] bg-[#FBFAF7] p-4">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="cs-label">{i === 0 ? 'Personne principale' : `Personne ${i + 1}`}</p>
                      {i > 0 && (
                        <button type="button" onClick={() => retirerPersonne(cle)} className="cs-btn cs-btn-danger h-9 px-3">
                          <Trash2Icon size={14} strokeWidth={2} aria-hidden="true" />
                          Retirer
                        </button>
                      )}
                    </div>
                    <ChampsPersonne
                      id={`personne-${cle}`} valeur={saisie} onChange={(v) => modifierPersonne(cle, v)}
                      forcerErreurs={tentative && (i === 0 || !personneVide(saisie))}
                      autoFocus={cle === derniereAjoutee}
                    />
                  </div>
                ))}
                {personnes.length < MAX_PERSONNES && (
                  <button type="button" onClick={ajouterPersonne} className="cs-btn w-fit">
                    <PlusIcon size={15} strokeWidth={2.2} aria-hidden="true" />
                    Ajouter une personne
                  </button>
                )}
              </div>
            </div>
          </Section>

          <Section titre="Dossier">
            <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
              <Champ id="client-date" label="Date de signature du contrat" requis erreur={erreurDate}>
                <input
                  id="client-date" type="date" value={dateSignature} max={aujourdhui}
                  onChange={(e) => setDateSignature(e.target.value)}
                  aria-invalid={erreurDate ? true : undefined}
                  aria-describedby={decritPar('client-date', erreurDate)}
                  style={styleErreur(erreurDate)}
                  className="cs-input text-left [&::-webkit-date-and-time-value]:text-left"
                />
                <div className="flex gap-2" role="group" aria-label="Date rapide">
                  <Puce actif={dateSignature === aujourdhui} onClick={() => setDateSignature(aujourdhui)}>Aujourd’hui</Puce>
                  <Puce actif={dateSignature === decalerJours(aujourdhui, -1)} onClick={() => setDateSignature(decalerJours(aujourdhui, -1))}>Hier</Puce>
                </div>
              </Champ>
              <Champ id="client-charge" label="Chargé" aide={aideCharge}>
                <Selecteur id="client-charge" valeur={chargeId} onChange={setChargeId} aide={aideCharge}>
                  {charges.map((c) => (
                    <option key={c.id} value={c.id}>{c.nom}{c.id === moi.id ? ' (moi)' : ''}</option>
                  ))}
                  <option value="">Sans chargé (à attribuer)</option>
                </Selecteur>
              </Champ>
            </div>
          </Section>

          <Section titre="Origine" description="Comment le client est arrivé chez Capsul.">
            <OrigineClient
              id="client" valeur={origine} onChange={setOrigine} forcerErreurs={tentative}
              partenaires={partenaires}
              onPartenaireCree={(p) => setPartenaires((liste) => [...liste, p].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })))}
              parrains={clients}
            />
          </Section>

          <section className="cs-card">
            <button
              type="button"
              onClick={() => setCriteresOuverts(!criteresOuverts)}
              aria-expanded={criteresOuverts}
              aria-controls="client-criteres"
              className="flex w-full items-center justify-between gap-3 rounded-[14px] p-[18px] text-left md:p-[22px]"
            >
              <span>
                <span className="cs-h3 block">Critères de recherche</span>
                <span className="cs-hint mt-0.5 block">Facultatif : budget, exploitations, villes. Modifiables ensuite.</span>
              </span>
              <ChevronDownIcon size={18} strokeWidth={2} className={`shrink-0 text-[var(--cs-mist)] transition-transform ${criteresOuverts ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {criteresOuverts && (
              <div id="client-criteres" className="border-t border-[var(--cs-line-soft)] p-[18px] md:p-[22px]">
                <CriteresClient id="client-criteres" valeur={criteres} onChange={setCriteres} villes={villes} forcerErreurs={tentative} />
              </div>
            )}
          </section>
        </form>
      </EnTeteNouveauClient>

      {/* Barre d'action fixe (et non sticky). Sous 1 024 px, la feuille couvre la barre d'onglets :
          seul le clavier compte (--cs-clavier) ; au-delà, elle se cale sur la barre latérale. */}
      <div
        className="fixed right-0 z-30 border-t"
        style={{
          left: 'var(--cs-sidebar)',
          bottom: 'var(--cs-clavier, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          backgroundColor: 'rgba(255,255,255,0.97)',
          borderColor: 'var(--cs-line)',
          boxShadow: '0 -8px 24px -18px rgba(14,34,64,.35)',
        }}
      >
        <div className="mx-auto max-w-[880px] px-4 py-3 md:px-10">
          {similaires.length > 0 && <Doublons similaires={similaires} />}
          <div className="flex items-center justify-between gap-3">
            <p className="cs-hint min-w-0" aria-live="polite">
              {envoi ? 'Création en cours…' : 'Nom, une personne, la date et l’origine suffisent.'}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" onClick={annuler} className="cs-btn hidden h-10 px-4 lg:inline-flex" disabled={envoi}>
                Annuler
              </button>
              <button type="submit" form="nouveau-client" className="cs-btn cs-btn-gold h-10 px-5" disabled={envoi}>
                {envoi ? 'Création…' : 'Créer le client'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

/** Points à corriger avant la création, chacun avec l'id du champ (lien du récapitulatif). */
function erreursNouveauClient({ nomEffectif, personnes, dateSignature, aujourdhui, origine, budget }: {
  nomEffectif: string
  personnes: PersonneSaisie[]
  dateSignature: string
  aujourdhui: string
  origine: SaisieOrigine
  budget: number | ''
}): { id: string; message: string }[] {
  const liste: { id: string; message: string }[] = []
  if (nomEffectif.length < LIMITES_CLIENT.nomMin) {
    liste.push({ id: 'client-nom', message: 'Nom du client : indiquez-le, ou au moins une personne.' })
  } else if (nomEffectif.length > LIMITES_CLIENT.nom) {
    liste.push({ id: 'client-nom', message: `Nom du client : ${LIMITES_CLIENT.nom} caractères au plus.` })
  }
  const emailsVus = new Map<string, number>()
  personnes.forEach(({ cle, saisie }, i) => {
    if (i > 0 && personneVide(saisie)) return // personne ajoutée puis laissée vide : ignorée
    for (const [champ, message] of Object.entries(erreursPersonne(saisie))) {
      liste.push({ id: `personne-${cle}-${champ}`, message: `Personne ${i + 1} : ${message}` })
    }
    const email = normaliserEmail(saisie.email)
    if (email && adresseValide(email)) {
      if (emailsVus.has(email)) {
        liste.push({ id: `personne-${cle}-email`, message: `Personne ${i + 1} : même mail que la personne ${emailsVus.get(email)}.` })
      } else emailsVus.set(email, i + 1)
    }
  })
  if (!dateSignature) liste.push({ id: 'client-date', message: 'Date de signature : obligatoire.' })
  else if (dateSignature > aujourdhui) liste.push({ id: 'client-date', message: 'Date de signature : pas dans le futur.' })
  const origineErreurs = erreursOrigine(origine)
  if (origineErreurs.origine) liste.push({ id: 'client-origine', message: origineErreurs.origine })
  if (origineErreurs.apporteur) liste.push({ id: 'client-apporteur', message: origineErreurs.apporteur })
  if (origineErreurs.originePrecision) liste.push({ id: 'client-precision', message: `Précision : ${origineErreurs.originePrecision}` })
  const erreur = erreurBudget(budget)
  if (erreur) liste.push({ id: 'client-criteres-budget', message: `Budget : ${erreur}` })
  return liste
}

/** « Un client proche existe : Hugo et Katelyne. Ouvrir ce client ? », dans un nouvel onglet pour garder la saisie. */
function Doublons({ similaires }: { similaires: ClientSimilaire[] }) {
  const lien = (c: ClientSimilaire, texte: ReactNode) => (
    <Link href={`/clients/${c.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
      {texte}
      <ExternalLinkIcon size={12} strokeWidth={2.2} aria-hidden="true" />
      <span className="sr-only"> (nouvel onglet)</span>
    </Link>
  )
  const charge = (c: ClientSimilaire) => (c.chargeNom ? `, chargé : ${c.chargeNom}` : ', sans chargé')
  return (
    <Alerte ton="attention" className="mb-3 py-2.5 font-medium">
      {similaires.length === 1 ? (
        <p>
          Un client proche existe : <strong>{similaires[0].nom}</strong> ({MOTIFS[similaires[0].motif]}{charge(similaires[0])}).{' '}
          {lien(similaires[0], 'Ouvrir ce client ?')}
        </p>
      ) : (
        <>
          <p>Des clients proches existent. Ouvrir l’un d’eux ?</p>
          <ul className="mt-1 space-y-0.5">
            {similaires.map((c) => (
              <li key={c.id}>{lien(c, <strong>{c.nom}</strong>)} ({MOTIFS[c.motif]}{charge(c)})</li>
            ))}
          </ul>
        </>
      )}
    </Alerte>
  )
}
