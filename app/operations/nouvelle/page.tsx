'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import FormulaireNouvelleOperation, { type Prerempli } from '@/components/operations/FormulaireNouvelleOperation'
import { Alerte } from '@/components/clients/champs'
import { operationDepuisFiche } from '@/lib/calculs/depuisProjet'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { chargerClient, listerClients, type Client } from '@/lib/supabase/clients'
import { chargerFicheResume, clientsAvecOperation, type FicheResume } from '@/lib/supabase/operations'
import { getProjectById } from '@/lib/supabase/projects'
import { listerVilles } from '@/lib/supabase/villes'
import type { Ville } from '@/lib/data/villes'
import { useTitrePage } from '@/lib/hooks/titrePage'

// Nouvelle opération (spécification v2, section 9, écran 7), derrière le drapeau
// SUIVI_ACTIF : ?client=<id> depuis un client, ?fiche=<id> depuis une fiche.

interface Donnees {
  clients: { id: string; nom: string; chargeId: string | null }[]
  client: Client | null
  fiche: FicheResume | null
  prerempli: Prerempli | null
  dejaUneOperation: Set<string>
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
}

/** Squelette pendant le chargement (aussi le repli du Suspense qu'exige useSearchParams). */
function Squelette() {
  return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-8 space-y-4" aria-hidden="true">
      {[56, 300, 160, 140].map((h, i) => (
        <div key={i} className="rounded-xl animate-pulse" style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />
      ))}
    </div>
  )
}

export default function NouvelleOperationPage() {
  useTitrePage('Nouvelle opération')
  return (
    <Suspense fallback={<Squelette />}>
      <NouvelleOperation />
    </Suspense>
  )
}

function NouvelleOperation() {
  const parametres = useSearchParams()
  const clientParam = parametres.get('client')
  const ficheParam = parametres.get('fiche')
  // Retour de « Créer le client » : ce client est choisi, une seule fois (la page rechargée garde le choix fait depuis)
  const [clientCree] = useState(() => parametres.get('client_cree'))
  useEffect(() => {
    if (clientCree) window.history.replaceState(null, '', `/operations/nouvelle${ficheParam ? `?fiche=${ficheParam}` : ''}`)
  }, [clientCree, ficheParam])
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let annule = false
    const charger = async (): Promise<Donnees> => {
      const [equipe, villes] = await Promise.all([chargerEquipe(createClient()), listerVilles()])
      const fiche = ficheParam ? await chargerFicheResume(ficheParam) : null
      const ligneFiche = fiche ? await getProjectById(fiche.id) : null
      const clientId = fiche?.clientId ?? clientParam
      const client = clientId ? await chargerClient(clientId) : null
      const [dejaUneOperation, clients] = await Promise.all([
        clientsAvecOperation(),
        client ? Promise.resolve([]) : listerClients(),
      ])
      return {
        clients: clients.map((c) => ({ id: c.id, nom: c.nom, chargeId: c.chargeId })),
        client,
        fiche,
        prerempli: ligneFiche ? operationDepuisFiche(ligneFiche) : null,
        dejaUneOperation,
        ...equipe,
        villes,
      }
    }
    charger()
      .then((d) => { if (!annule) setDonnees(d) })
      .catch((err) => {
        console.error('Préparation de la nouvelle opération échouée :', err)
        if (!annule) setErreur('Impossible de préparer la nouvelle opération. Vérifiez la connexion, puis rechargez la page.')
      })
    return () => { annule = true }
  }, [clientParam, ficheParam])

  if (erreur) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-8">
      <Alerte ton="erreur">{erreur}</Alerte>
    </div>
  )

  if (!donnees) return <Squelette />

  if (donnees.moi && !donnees.moi.actif) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Votre compte attend son activation</p>
      <p className="cs-sub mt-1">Alvin ou Lucas doivent l’activer avant que vous créiez une opération.</p>
    </div>
  )

  if ((clientParam && !donnees.client) || (ficheParam && !donnees.fiche)) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">{ficheParam ? 'Fiche introuvable' : 'Client introuvable'}</p>
      <p className="cs-sub mt-1">Le lien est peut-être incomplet.</p>
    </div>
  )

  return (
    <FormulaireNouvelleOperation
      clients={donnees.clients}
      clientFixe={donnees.client} clientCree={clientCree}
      fiche={donnees.fiche}
      prerempli={donnees.prerempli}
      dejaUneOperation={donnees.dejaUneOperation}
      moi={donnees.moi}
      comptes={donnees.comptes}
      villes={donnees.villes}
    />
  )
}
