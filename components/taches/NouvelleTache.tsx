'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChampTitre, ChoixPersonne, ChoixQuand } from './ChoixTache'
import { Alerte, Champ } from '@/components/clients/champs'
import { useSuiviActif } from '@/components/layout/suivi'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { ChoixParNom, type Propose, type TextesChoix } from '@/components/ui/choix-par-nom'
import { Feuille, FeuilleContenu, FeuilleFermer } from '@/components/ui/feuille'
import { MessageFlottant } from '@/components/ui/message'
import { Textarea } from '@/components/ui/textarea'
import { TexteAjout } from '@/components/suivi/fiche'
import { nomMention } from '@/lib/data/mentions'
import { LIBELLES_ETAPE_COURTS, LIBELLES_STATUT_OPERATION } from '@/lib/data/suivi'
import { LIMITES_TACHE } from '@/lib/data/taches'
import { slugVille } from '@/lib/data/villes'
import { useJour } from '@/lib/hooks/jour'
import { listerComptes, type Compte } from '@/lib/supabase/charge'
import { createClient } from '@/lib/supabase/client'
import { listerNomsClients } from '@/lib/supabase/clients'
import { listerTableau } from '@/lib/supabase/operations'
import { creerTache, messageErreurTache } from '@/lib/supabase/taches'

// Nouvelle tâche libre (v2, sprint 4) : ce qu'il y a à faire, pour qui, pour quand. La même feuille partout : bouton
// « + Tâche » d'une opération, d'un client et d'« Aujourd'hui », menu « Nouveau », « En faire une tâche » sur un commentaire.
// Ouverte depuis un dossier, elle le connaît ; sinon il se cherche par son adresse ou son client, et celui de la page est
// déjà choisi.

export interface AmorceTache {
  /** Dossier déjà connu ; absent : à choisir. */
  dossier?: { clientId: string; operationId: string | null; nom: string }
  titre?: string
  description?: string
  /** null : personne ; absent : soi. */
  assigneId?: string | null
  /** Commentaire d'où elle vient. */
  activiteSourceId?: number
  /** Une fois créée : le fil qui l'a demandée se relit. */
  onCreee?: () => void
}

const Contexte = createContext<((amorce?: AmorceTache) => void) | null>(null)

/** Ouvre la feuille « Nouvelle tâche » ; null quand le compte ne peut pas en créer (suivi éteint, compte inactif). */
export const useNouvelleTache = () => useContext(Contexte)

const DUREE_MESSAGE = 6000

export function NouvelleTacheProvider({ children }: { children: React.ReactNode }) {
  const suivi = useSuiviActif()
  const { actif } = useUtilisateur()
  const permise = suivi && actif === true
  const pathname = usePathname()
  const [amorce, setAmorce] = useState<AmorceTache | null>(null)
  const [message, setMessage] = useState<{ texte: string; lien: string } | null>(null)
  const ouvrir = useCallback((a: AmorceTache = {}) => { setMessage(null); setAmorce(a) }, [])

  useEffect(() => {
    if (!message) return
    const minuterie = window.setTimeout(() => setMessage(null), DUREE_MESSAGE)
    return () => window.clearTimeout(minuterie)
  }, [message])

  return (
    <Contexte.Provider value={permise ? ouvrir : null}>
      {children}
      {permise && (
        <Feuille open={!!amorce} onOpenChange={(o) => { if (!o) setAmorce(null) }}>
          {amorce && <Formulaire amorce={amorce} onCreee={(texte, lien) => { setAmorce(null); setMessage({ texte, lien }); amorce.onCreee?.() }} />}
        </Feuille>
      )}
      {message && (
        <MessageFlottant
          texte={message.texte}
          action={message.lien !== pathname && <Link href={message.lien} onClick={() => setMessage(null)} className="cs-cible font-semibold underline underline-offset-2">Voir</Link>}
        />
      )}
    </Contexte.Provider>
  )
}

/** « + Tâche », en or, à droite d'un titre. */
export function BoutonTache({ amorce, className = '' }: { amorce?: AmorceTache; className?: string }) {
  const ouvrir = useNouvelleTache()
  if (!ouvrir) return null
  return (
    <button type="button" aria-haspopup="dialog" aria-label="Nouvelle tâche" className={`cs-ajout shrink-0 ${className}`} onClick={() => ouvrir(amorce)}>
      <TexteAjout>Tâche</TexteAjout>
    </button>
  )
}

// ─── Formulaire ───────────────────────────────────────────────────────────────

interface DossierPropose extends Propose { clientId: string; operationId: string | null; ancien: boolean }

const TEXTES: TextesChoix = {
  invite: 'Une adresse ou un client', chargement: 'Chargement des dossiers…', vide: 'Aucun dossier pour l’instant.',
  nombre: (n) => `${n} dossier${n > 1 ? 's' : ''}`, aucun: 'Aucun dossier à ce nom.', liste: 'Dossiers trouvés', changer: 'Changer de dossier',
}

/** Opérations, puis clients : tous les mots tapés se retrouvent dans l'adresse ou le client ; les dossiers en cours d'abord. */
function chercherDossiers(dossiers: DossierPropose[], requete: string): DossierPropose[] {
  const mots = slugVille(requete).split('-').filter(Boolean)
  if (mots.length === 0) return []
  const cle = (t: string | null | undefined) => `-${slugVille(t ?? '')}`
  const rang = (d: DossierPropose) => (mots.every((m) => cle(d.nom).includes(`-${m}`)) ? 0 : 1) + (d.ancien ? 2 : 0)
  return dossiers
    .filter((d) => { const texte = cle([d.nom, d.detail].join(' ')); return mots.every((m) => texte.includes(m)) })
    .sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }))
}

/** Dossier ouvert à l'écran, parmi ceux qu'on propose : « o:<opération> » ou « c:<client> » ; vide ailleurs. */
function dossierDeLaPage(pathname: string): string {
  const page = /^\/(operations|clients)\/([0-9a-f-]{36})$/.exec(pathname)
  return page ? `${page[1][0]}:${page[2]}` : ''
}

async function chargerDossiers(): Promise<DossierPropose[]> {
  const [operations, clients] = await Promise.all([listerTableau(), listerNomsClients()])
  return [
    ...operations.map((o) => ({
      id: `o:${o.id}`, nom: o.adresse, clientId: o.clientId, operationId: o.id, ancien: o.statut === 'terminee' || o.statut === 'abandonnee',
      detail: `${o.clientNom} · ${o.statut === 'en_cours' ? LIBELLES_ETAPE_COURTS[o.etape] : LIBELLES_STATUT_OPERATION[o.statut]}`,
    })),
    ...clients.map((c) => ({ id: `c:${c.id}`, nom: c.nom, detail: 'Client', clientId: c.id, operationId: null, ancien: false })),
  ]
}

function Formulaire({ amorce, onCreee }: { amorce: AmorceTache; onCreee: (message: string, lien: string) => void }) {
  const { id: moi } = useUtilisateur()
  const jour = useJour() ?? ''
  const [comptes, setComptes] = useState<Compte[]>([])
  const [dossiers, setDossiers] = useState<DossierPropose[] | null>(null)
  const pathname = usePathname()
  const [dossierId, setDossierId] = useState(() => dossierDeLaPage(pathname))
  const [titre, setTitre] = useState(amorce.titre ?? '')
  const [detail, setDetail] = useState(amorce.description ?? '')
  const [assigneId, setAssigneId] = useState<string | null>(amorce.assigneId === undefined ? moi : amorce.assigneId)
  const [echeance, setEcheance] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreurs, setErreurs] = useState<{ titre?: string; dossier?: string }>({})
  const [erreur, setErreur] = useState<string | null>(null)
  const champTitre = useRef<HTMLTextAreaElement | null>(null)
  const aChoisir = !amorce.dossier

  useEffect(() => {
    let annule = false
    listerComptes(createClient()).then((c) => { if (!annule) setComptes(c) }).catch(() => { if (!annule) setErreur('Impossible de lire l’équipe. Vérifiez la connexion.') })
    if (aChoisir) {
      chargerDossiers().then((d) => { if (!annule) setDossiers(d) }).catch(() => { if (!annule) setErreur('Impossible de lire les dossiers. Vérifiez la connexion.') })
    }
    return () => { annule = true }
  }, [aChoisir])

  const choisi = dossiers?.find((d) => d.id === dossierId) ?? null
  const dossier = amorce.dossier ?? (choisi && { clientId: choisi.clientId, operationId: choisi.operationId, nom: choisi.nom })
  const compte = comptes.find((c) => c.id === assigneId) ?? null

  const envoyer = async () => {
    const manques = { ...(titre.trim() ? {} : { titre: 'Dites en quelques mots ce qu’il y a à faire.' }), ...(dossier ? {} : { dossier: 'Choisissez le dossier concerné.' }) }
    setErreurs(manques)
    if (Object.keys(manques).length > 0 || !dossier) {
      if (manques.titre) champTitre.current?.focus()
      return
    }
    setErreur(null)
    setEnvoi(true)
    try {
      await creerTache({ clientId: dossier.clientId, operationId: dossier.operationId, titre, description: detail, assigneId, echeance, activiteSourceId: amorce.activiteSourceId })
      onCreee(
        assigneId === moi ? 'Tâche ajoutée à votre liste.' : compte ? `Tâche confiée à ${nomMention(compte, comptes)}.` : 'Tâche ajoutée, à attribuer.',
        dossier.operationId ? `/operations/${dossier.operationId}` : `/clients/${dossier.clientId}`,
      )
    } catch (err) {
      setErreur(messageErreurTache(err))
      setEnvoi(false)
    }
  }

  return (
    <FeuilleContenu
      titre="Nouvelle tâche"
      description={amorce.dossier?.nom}
      pied={(
        <>
          <FeuilleFermer className="cs-btn cs-btn-lg px-4">Annuler</FeuilleFermer>
          <button type="submit" form="nouvelle-tache" className="cs-btn cs-btn-primary cs-btn-lg flex-1 px-5 sm:flex-none" disabled={envoi}>{envoi ? 'Enregistrement…' : 'Ajouter la tâche'}</button>
        </>
      )}
    >
      <form id="nouvelle-tache" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void envoyer() }}>
        <ChampTitre
          id="nouvelle-tache-titre" valeur={titre} erreur={erreurs.titre} champ={champTitre} autoFocus
          onChange={(t) => { setTitre(t); if (erreurs.titre) setErreurs((m) => ({ ...m, titre: undefined })) }}
        />
        {aChoisir && (
          <Champ id="nouvelle-tache-dossier" label="Dossier" erreur={erreurs.dossier}>
            <ChoixParNom
              id="nouvelle-tache-dossier" valeur={dossierId} elements={dossiers ?? []} chercher={chercherDossiers} textes={TEXTES} desactive={!dossiers} erreur={erreurs.dossier}
              onChange={(v) => { setDossierId(v); setErreurs((m) => ({ ...m, dossier: undefined })) }}
            />
          </Champ>
        )}
        <ChoixPersonne
          valeur={assigneId} onChange={setAssigneId} comptes={comptes} moi={moi}
          aide={compte && compte.id !== moi ? `${nomMention(compte, comptes)} recevra une notification.` : null}
        />
        <ChoixQuand valeur={echeance} onChange={setEcheance} jour={jour} aide={echeance ? null : 'Sans date, elle reste dans « Plus tard ».'} />
        <Champ id="nouvelle-tache-detail" label="Détail, si besoin">
          <Textarea id="nouvelle-tache-detail" value={detail} minRows={2} maxLength={LIMITES_TACHE.description} onChange={(e) => setDetail(e.target.value)} />
        </Champ>
      </form>
      {erreur && <Alerte ton="erreur" className="mt-4">{erreur}</Alerte>}
    </FeuilleContenu>
  )
}
