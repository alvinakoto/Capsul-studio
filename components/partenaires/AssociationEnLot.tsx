'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { LockIcon, SearchIcon } from 'lucide-react'
import { Alerte, Selecteur } from '@/components/clients/champs'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { Filtre } from '@/components/ui/filtres'
import { cleRecherche } from '@/components/clients/recherche'
import {
  LIBELLES_ORIGINE, LIBELLES_ROLE_PARTENAIRE, LIBELLES_STATUT_OPERATION, ROLES_PARTENAIRE_OPERATION,
  type RolePartenaireOperation,
} from '@/lib/data/suivi'
import type { LienOperation } from '@/lib/data/partenaires'
import type { Compte } from '@/lib/supabase/charge'
import type { Client } from '@/lib/supabase/clients'
import type { LigneTableau } from '@/lib/supabase/operations'
import {
  associerOperations, messageErreurAssociation, messageErreurPartenaire, type Partenaire,
} from '@/lib/supabase/partenaires'
import { indiquerApporteur } from '@/lib/supabase/clients'

// Association en lot d'un partenaire (docs/v2/partenaires/README.md) : à des opérations, terminées comprises,
// avec un rôle ; ou comme apporteur de clients (CGP, entreprise qui recommande). Une opération ou un client
// que la personne ne peut pas modifier porte un cadenas (droits de la base, option 2) ; ce qui est déjà
// associé reste coché.

type Statut = 'toutes' | 'en_cours' | 'terminees' | 'abandonnees'

const anneeOperation = (o: LigneTableau) => (o.dateCloture ?? o.creeLe).slice(0, 4)
const dansStatut = (o: LigneTableau, s: Statut) =>
  s === 'toutes'
  || (s === 'en_cours' && (o.statut === 'en_cours' || o.statut === 'standby'))
  || (s === 'terminees' && o.statut === 'terminee')
  || (s === 'abandonnees' && o.statut === 'abandonnee')

/** Ligne à cocher : déjà associée (cochée, grisée), verrouillée (cadenas), ou libre. */
function LigneACocher({ id, coche, deja, verrouille, onChange, titre, details }: {
  id: string
  coche: boolean
  deja: boolean
  verrouille: boolean
  onChange: (coche: boolean) => void
  titre: ReactNode
  details: ReactNode
}) {
  const inactif = deja || verrouille
  return (
    <li>
      <label
        htmlFor={id}
        className={`flex items-start gap-3 rounded-lg px-2.5 py-2.5 ${inactif ? 'cursor-default' : 'cursor-pointer hover:bg-[var(--cs-ivory)]'}`}
        title={verrouille ? 'Seuls le chargé du client, les intervenants de ses opérations et les admins peuvent le modifier.' : undefined}
      >
        <input
          id={id} type="checkbox" checked={deja || coche} disabled={inactif}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[var(--cs-navy)] pointer-coarse:h-6 pointer-coarse:w-6"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold [overflow-wrap:anywhere]" style={{ color: inactif && !deja ? 'var(--cs-mist)' : 'var(--cs-ink)' }}>{titre}</span>
          <span className="block text-[12px]" style={{ color: 'var(--cs-mist)' }}>{details}</span>
        </span>
        {deja && <span className="shrink-0 text-[11.5px] font-semibold" style={{ color: 'var(--cs-mist)' }}>Déjà associé</span>}
        {verrouille && !deja && <LockIcon size={15} strokeWidth={2} aria-label="Modification réservée" className="mt-0.5 shrink-0" style={{ color: 'var(--cs-mist)' }} />}
      </label>
    </li>
  )
}

function Recherche({ valeur, onChange, placeholder, libelle }: { valeur: string; onChange: (v: string) => void; placeholder: string; libelle: string }) {
  return (
    <div className="relative min-w-[200px] flex-1">
      <SearchIcon size={15} strokeWidth={2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--cs-mist)' }} aria-hidden="true" />
      <input
        type="search" value={valeur} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={libelle}
        className="cs-input pl-9 text-[13.5px]" style={{ color: 'var(--cs-ink)' }}
      />
    </div>
  )
}

/** « Tout cocher » et « Tout décocher » sur les lignes affichées qu'on peut cocher. */
function Selection({ libres, coches, onChange }: { libres: string[]; coches: Set<string>; onChange: (s: Set<string>) => void }) {
  const toutes = libres.length > 0 && libres.every((id) => coches.has(id))
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]" style={{ color: 'var(--cs-mist)' }}>
      <span aria-live="polite">{coches.size === 0 ? 'Rien de coché' : `${coches.size} coché${coches.size > 1 ? 's' : ''}`}</span>
      {libres.length > 0 && (
        <button
          type="button" className="cs-link cs-cible text-[12.5px]"
          onClick={() => {
            const suite = new Set(coches)
            libres.forEach((id) => (toutes ? suite.delete(id) : suite.add(id)))
            onChange(suite)
          }}
        >
          {toutes ? 'Tout décocher' : `Tout cocher (${libres.length})`}
        </button>
      )}
    </div>
  )
}

// ─── Opérations ───────────────────────────────────────────────────────────────

export function AssociationOperations({ ouverte, onOuverte, partenaire, roleInitial, operations, liens, peutModifier, comptes, onFini }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  partenaire: Partenaire
  roleInitial: RolePartenaireOperation
  /** Toutes les opérations visibles (vue operations_tableau). */
  operations: LigneTableau[]
  /** Associations existantes de ce partenaire. */
  liens: LienOperation[]
  peutModifier: (o: LigneTableau) => boolean
  comptes: Compte[]
  onFini: (ajoutees: number, role: RolePartenaireOperation) => void
}) {
  const [role, setRole] = useState<RolePartenaireOperation>(roleInitial)
  const [statut, setStatut] = useState<Statut>('toutes')
  const [ville, setVille] = useState('')
  const [charge, setCharge] = useState('')
  const [annee, setAnnee] = useState('')
  const [recherche, setRecherche] = useState('')
  const [coches, setCoches] = useState<Set<string>>(() => new Set())
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const deja = useMemo(() => new Set(liens.filter((l) => l.role === role).map((l) => l.operationId)), [liens, role])
  const villes = useMemo(() => [...new Set(operations.map((o) => o.villeNom).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, 'fr')), [operations])
  const annees = useMemo(() => [...new Set(operations.map(anneeOperation))].sort().reverse(), [operations])
  const charges = useMemo(() => comptes.filter((c) => operations.some((o) => o.chargeId === c.id)), [comptes, operations])

  const cle = cleRecherche(recherche)
  const filtrees = operations.filter((o) =>
    (!ville || o.villeNom === ville) && (!charge || o.chargeId === charge) && (!annee || anneeOperation(o) === annee)
    && (!cle || cleRecherche(`${o.adresse} ${o.clientNom} ${o.villeNom ?? ''}`).includes(cle)))
  const affichees = filtrees.filter((o) => dansStatut(o, statut))
  const libres = affichees.filter((o) => !deja.has(o.id) && peutModifier(o)).map((o) => o.id)
  // Une opération cochée puis devenue « déjà associée » (changement de rôle) ne part pas
  const aEnvoyer = [...coches].filter((id) => !deja.has(id))

  const ouvrir = (o: boolean) => {
    onOuverte(o)
    if (o) { setRole(roleInitial); setCoches(new Set()); setErreur(null) }
  }

  const associer = async () => {
    setEnvoi(true)
    setErreur(null)
    try {
      const n = await associerOperations(partenaire.id, role, aEnvoyer)
      onFini(n, role)
      onOuverte(false)
    } catch (err) {
      setErreur(messageErreurAssociation(err))
    } finally {
      setEnvoi(false)
    }
  }

  const nombre = (s: Statut) => filtrees.filter((o) => dansStatut(o, s)).length

  return (
    <Feuille open={ouverte} onOpenChange={ouvrir}>
      <FeuilleContenu
        large
        titre={`Associer ${partenaire.nom} à des opérations`}
        description="Terminées comprises. Chaque association s’écrit dans le fil de l’opération."
        pied={(
          <>
            <button type="button" className="cs-btn h-10 px-4" onClick={() => onOuverte(false)} disabled={envoi}>Annuler</button>
            <button type="button" className="cs-btn cs-btn-gold h-10 px-5" onClick={() => void associer()} disabled={envoi || aEnvoyer.length === 0}>
              {envoi ? 'Association…' : aEnvoyer.length === 0 ? 'Associer' : `Associer ${aEnvoyer.length} opération${aEnvoyer.length > 1 ? 's' : ''}`}
            </button>
          </>
        )}
      >
        <div className="space-y-3.5">
          {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
          <div className="grid gap-1.5 sm:max-w-[320px]">
            <label htmlFor="association-role" className="cs-field-label">Rôle sur ces opérations</label>
            <Selecteur id="association-role" valeur={role} onChange={(v) => setRole(v as RolePartenaireOperation)}>
              {ROLES_PARTENAIRE_OPERATION.map((r) => <option key={r} value={r}>{LIBELLES_ROLE_PARTENAIRE[r]}</option>)}
            </Selecteur>
          </div>

          <div className="flex flex-wrap gap-0.5 p-1 rounded-[11px] bg-white w-fit max-w-full" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Filtrer par statut">
            <Filtre actif={statut === 'toutes'} onClick={() => setStatut('toutes')} libelle="Toutes" nombre={nombre('toutes')} />
            <Filtre actif={statut === 'en_cours'} onClick={() => setStatut('en_cours')} libelle="En cours" nombre={nombre('en_cours')} />
            <Filtre actif={statut === 'terminees'} onClick={() => setStatut('terminees')} libelle="Terminées" nombre={nombre('terminees')} />
            <Filtre actif={statut === 'abandonnees'} onClick={() => setStatut('abandonnees')} libelle="Abandonnées" nombre={nombre('abandonnees')} />
          </div>

          <div className="flex flex-wrap gap-2">
            <Recherche valeur={recherche} onChange={setRecherche} placeholder="Adresse ou client…" libelle="Rechercher une opération par adresse ou client" />
            <div className="w-full sm:w-[170px]">
              <label htmlFor="association-ville" className="sr-only">Ville</label>
              <Selecteur id="association-ville" valeur={ville} onChange={setVille}>
                <option value="">Toutes les villes</option>
                {villes.map((v) => <option key={v} value={v}>{v}</option>)}
              </Selecteur>
            </div>
            <div className="w-full sm:w-[170px]">
              <label htmlFor="association-charge" className="sr-only">Référent</label>
              <Selecteur id="association-charge" valeur={charge} onChange={setCharge}>
                <option value="">Tous les référents</option>
                {charges.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </Selecteur>
            </div>
            <div className="w-full sm:w-[130px]">
              <label htmlFor="association-annee" className="sr-only">Année</label>
              <Selecteur id="association-annee" valeur={annee} onChange={setAnnee}>
                <option value="">Toutes les années</option>
                {annees.map((a) => <option key={a} value={a}>{a}</option>)}
              </Selecteur>
            </div>
          </div>

          <Selection libres={libres} coches={coches} onChange={setCoches} />

          {affichees.length === 0 ? (
            <p className="cs-hint py-6 text-center">Aucune opération ne correspond à ces filtres.</p>
          ) : (
            <ul className="divide-y divide-[var(--cs-line-soft)]">
              {affichees.map((o) => (
                <LigneACocher
                  key={o.id} id={`association-${o.id}`}
                  coche={coches.has(o.id)} deja={deja.has(o.id)} verrouille={!peutModifier(o)}
                  onChange={(c) => setCoches((s) => {
                    const suite = new Set(s)
                    if (c) suite.add(o.id)
                    else suite.delete(o.id)
                    return suite
                  })}
                  titre={[o.adresse, o.villeNom].filter(Boolean).join(', ')}
                  details={[o.clientNom, LIBELLES_STATUT_OPERATION[o.statut], anneeOperation(o)].join(' · ')}
                />
              ))}
            </ul>
          )}
        </div>
      </FeuilleContenu>
    </Feuille>
  )
}

// ─── Clients (apporteur) ──────────────────────────────────────────────────────

export function ApporteurClients({ ouverte, onOuverte, partenaire, clients, partenaires, peutModifier, comptes, onFini }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  partenaire: Partenaire
  clients: Client[]
  /** Pour nommer l'apporteur actuel d'un client. */
  partenaires: Partenaire[]
  peutModifier: (c: Client) => boolean
  comptes: Compte[]
  onFini: (indiques: number, refuses: number) => void
}) {
  const [origine, setOrigine] = useState<'inconnue' | 'toutes'>('inconnue')
  const [charge, setCharge] = useState('')
  const [recherche, setRecherche] = useState('')
  const [coches, setCoches] = useState<Set<string>>(() => new Set())
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const nomPartenaire = (id: string | null) => partenaires.find((p) => p.id === id)?.nom ?? 'un partenaire'
  const deja = (c: Client) => c.origine === 'partenaire' && c.apporteurPartenaireId === partenaire.id
  const origineActuelle = (c: Client) =>
    c.origine === 'partenaire' ? `Partenaire : ${nomPartenaire(c.apporteurPartenaireId)}` : LIBELLES_ORIGINE[c.origine]
  const charges = useMemo(() => comptes.filter((c) => clients.some((cl) => cl.chargeId === c.id)), [comptes, clients])

  const cle = cleRecherche(recherche)
  const filtres = clients.filter((c) => (!charge || c.chargeId === charge) && (!cle || cleRecherche(c.nom).includes(cle)))
  const affiches = filtres.filter((c) => origine === 'toutes' || c.origine === 'inconnue')
  const libres = affiches.filter((c) => !deja(c) && peutModifier(c)).map((c) => c.id)
  const aEnvoyer = [...coches]
  const remplaces = clients.filter((c) => coches.has(c.id) && c.origine !== 'inconnue').length

  const ouvrir = (o: boolean) => {
    onOuverte(o)
    if (o) { setCoches(new Set()); setErreur(null) }
  }

  const indiquer = async () => {
    setEnvoi(true)
    setErreur(null)
    try {
      const faits = await indiquerApporteur(aEnvoyer, partenaire.id)
      onFini(faits.length, aEnvoyer.length - faits.length)
      onOuverte(false)
    } catch (err) {
      setErreur(messageErreurPartenaire(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Feuille open={ouverte} onOpenChange={ouvrir}>
      <FeuilleContenu
        large
        titre={`${partenaire.nom}, apporteur de clients`}
        description="L’origine des clients cochés devient « Partenaire » avec cet apporteur."
        pied={(
          <>
            <button type="button" className="cs-btn h-10 px-4" onClick={() => onOuverte(false)} disabled={envoi}>Annuler</button>
            <button type="button" className="cs-btn cs-btn-gold h-10 px-5" onClick={() => void indiquer()} disabled={envoi || aEnvoyer.length === 0}>
              {envoi ? 'Enregistrement…' : aEnvoyer.length === 0 ? 'Indiquer comme apporteur' : `Indiquer pour ${aEnvoyer.length} client${aEnvoyer.length > 1 ? 's' : ''}`}
            </button>
          </>
        )}
      >
        <div className="space-y-3.5">
          {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
          <div className="flex flex-wrap gap-0.5 p-1 rounded-[11px] bg-white w-fit max-w-full" style={{ border: '1px solid var(--cs-line)' }} role="group" aria-label="Filtrer par origine">
            <Filtre actif={origine === 'inconnue'} onClick={() => setOrigine('inconnue')} libelle="Origine inconnue" nombre={filtres.filter((c) => c.origine === 'inconnue').length} />
            <Filtre actif={origine === 'toutes'} onClick={() => setOrigine('toutes')} libelle="Toutes les origines" nombre={filtres.length} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Recherche valeur={recherche} onChange={setRecherche} placeholder="Nom du client…" libelle="Rechercher un client par son nom" />
            <div className="w-full sm:w-[190px]">
              <label htmlFor="apporteur-charge" className="sr-only">Chargé</label>
              <Selecteur id="apporteur-charge" valeur={charge} onChange={setCharge}>
                <option value="">Tous les chargés</option>
                {charges.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </Selecteur>
            </div>
          </div>

          <Selection libres={libres} coches={coches} onChange={setCoches} />
          {remplaces > 0 && (
            <Alerte ton="attention">
              {`L’origine actuelle de ${remplaces} client${remplaces > 1 ? 's' : ''} coché${remplaces > 1 ? 's' : ''} sera remplacée.`}
            </Alerte>
          )}

          {affiches.length === 0 ? (
            <p className="cs-hint py-6 text-center">
              {origine === 'inconnue' ? 'Aucun client d’origine inconnue ne correspond. Affichez toutes les origines.' : 'Aucun client ne correspond.'}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--cs-line-soft)]">
              {affiches.map((c) => (
                <LigneACocher
                  key={c.id} id={`apporteur-${c.id}`}
                  coche={coches.has(c.id)} deja={deja(c)} verrouille={!peutModifier(c)}
                  onChange={(oui) => setCoches((s) => {
                    const suite = new Set(s)
                    if (oui) suite.add(c.id)
                    else suite.delete(c.id)
                    return suite
                  })}
                  titre={c.nom}
                  details={[origineActuelle(c), comptes.find((x) => x.id === c.chargeId)?.nom ?? 'Sans chargé'].join(' · ')}
                />
              ))}
            </ul>
          )}
        </div>
      </FeuilleContenu>
    </Feuille>
  )
}
