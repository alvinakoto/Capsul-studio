'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { MailIcon } from 'lucide-react'
import { useEcrireMail } from './EcrireMail'
import { nomsDes } from './redaction'
import ChoixClient from '@/components/clients/ChoixClient'
import { Alerte, Champ } from '@/components/clients/champs'
import { Feuille, FeuilleContenu, FeuilleFermer } from '@/components/ui/feuille'
import { chargerEquipe } from '@/lib/supabase/charge'
import { createClient } from '@/lib/supabase/client'
import { listerClients, peutModifierClient, type Client } from '@/lib/supabase/clients'
import { clientsOuJInterviens, lierFiche, messageErreurOperation } from '@/lib/supabase/operations'

/** De quoi envoyer une fiche d'analyse depuis sa page (app/projets/[id]/page.tsx) ; absent : je ne peux pas écrire à son client. */
export interface EnvoiFiche {
  /** null : la fiche n'est rattachée à personne. */
  client: Client | null
  onLiee: (client: Client) => void
}

/**
 * « Envoyer à Nora et Hugo », au-dessus des téléchargements d'une fiche d'analyse : la fenêtre du mail s'ouvre, la fiche jointe.
 * Sans client, « Envoyer à un client » : on le choisit d'abord, et la fiche se range dans son dossier.
 */
export default function EnvoyerFiche({ ficheId, client, onLiee, enregistrer }: EnvoiFiche & {
  ficheId: string
  /** Écrit ce qui est en attente : le PDF est fait depuis la base. Faux : l'enregistrement a échoué, la carte le dit. */
  enregistrer: () => Promise<boolean>
}) {
  const ecrire = useEcrireMail()
  const [choix, setChoix] = useState(false)
  const [attente, setAttente] = useState(false)
  const choisi = useRef<Client | null>(null)
  // Page quittée pendant l'enregistrement : la fenêtre ne s'ouvre pas sur une autre
  const affiche = useRef(false)
  useEffect(() => {
    affiche.current = true
    return () => { affiche.current = false }
  }, [])
  if (!ecrire) return null
  const ouvrir = (c: Client) => ecrire({ client: { id: c.id, nom: c.nom }, modele: 'proposition', ficheId })
  const commencer = async () => {
    setAttente(true)
    const enregistre = await enregistrer().finally(() => setAttente(false))
    if (!enregistre || !affiche.current) return
    if (client) ouvrir(client)
    else setChoix(true)
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-disabled={attente} className="cs-btn cs-btn-primary w-full min-w-0 aria-disabled:opacity-60" onClick={() => { if (!attente) void commencer() }}>
        <MailIcon size={15} strokeWidth={2} className="shrink-0" aria-hidden="true" />
        <span className="truncate">Envoyer à {client ? nomsDes(client.personnes, client.nom) : 'un client'}</span>
      </button>
      <Feuille open={choix} onOpenChange={setChoix}>
        {choix && (
          <ChoixDuClient
            ficheId={ficheId} onChoisi={(c) => { choisi.current = c; setChoix(false); onLiee(c) }}
            apresFermeture={() => { const c = choisi.current; choisi.current = null; if (c) ouvrir(c) }}
          />
        )}
      </Feuille>
    </>
  )
}

function ChoixDuClient({ ficheId, onChoisi, apresFermeture }: { ficheId: string; onChoisi: (c: Client) => void; apresFermeture: () => void }) {
  const [lus, setLus] = useState<{ clients: Client[]; charges: Map<string, string>; tous: boolean } | null>(null)
  const [cible, setCible] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let annule = false
    const lire = async () => {
      const [clients, { moi, comptes }] = await Promise.all([listerClients(), chargerEquipe(createClient())])
      const jinterviens = moi ? await clientsOuJInterviens(moi.id) : new Set<string>()
      const miens = clients.filter((c) => peutModifierClient(c.chargeId, moi, comptes, jinterviens.has(c.id)))
      return { clients: miens, charges: new Map(comptes.map((c) => [c.id, c.nom])), tous: miens.length === clients.length }
    }
    lire()
      .then((l) => { if (!annule) setLus(l) })
      .catch((err) => { console.error('Lecture des clients échouée :', err); if (!annule) setErreur('Les clients ne se chargent pas. Vérifiez la connexion, puis rouvrez cette fenêtre.') })
    return () => { annule = true }
  }, [])
  const proposes = useMemo(() => (lus?.clients ?? []).map((c) => ({ id: c.id, nom: c.nom, detail: c.chargeId ? lus?.charges.get(c.chargeId) ?? null : null })), [lus])

  const continuer = async () => {
    const client = lus?.clients.find((c) => c.id === cible)
    if (!client) return
    setErreur(null)
    setEnvoi(true)
    try {
      await lierFiche(ficheId, client.id)
      onChoisi(client)
    } catch (err) {
      setErreur(messageErreurOperation(err))
      setEnvoi(false)
    }
  }

  const aide = lus && !lus.tous ? 'Seuls les clients que vous suivez sont proposés.' : null
  return (
    <FeuilleContenu
      titre="Envoyer à un client" apresFermeture={apresFermeture}
      description="La fiche se range dans son dossier, où toute l’équipe peut la lire."
      pied={(
        <>
          <FeuilleFermer className="cs-btn cs-btn-lg px-5">Annuler</FeuilleFermer>
          <button type="button" className="cs-btn cs-btn-primary cs-btn-lg px-5" disabled={!cible || envoi} onClick={() => void continuer()}>{envoi ? 'Enregistrement…' : 'Continuer'}</button>
        </>
      )}
    >
      <Champ id="envoi-client" label="Client" requis aide={aide}>
        <ChoixClient id="envoi-client" valeur={cible} onChange={setCible} clients={proposes} desactive={!lus} aide={aide} />
      </Champ>
      {erreur && <Alerte ton="erreur" className="mt-3">{erreur}</Alerte>}
    </FeuilleContenu>
  )
}
