'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import FicheClient from '@/components/clients/FicheClient'
import SuiviClient from '@/components/clients/SuiviClient'
import { idActivite } from '@/lib/data/mentions'
import { Alerte } from '@/components/clients/champs'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { chargerClient, listerNomsClients, statutsAffiches, type Client } from '@/lib/supabase/clients'
import { listerPartenaires, type Partenaire } from '@/lib/supabase/partenaires'
import { intervientSurClient } from '@/lib/supabase/operations'
import { listerVilles } from '@/lib/supabase/villes'
import type { Ville } from '@/lib/data/villes'
import { useTitrePage } from '@/lib/hooks/titrePage'

// Fiche d'un client (spécification v2, section 9, écran 5), derrière le drapeau SUIVI_ACTIF.

interface Donnees {
  client: Client | null
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  clients: { id: string; nom: string }[]
  statutAffiche: string | null
  /** Intervenant de l'une de ses opérations : il peut modifier le client (option 2). */
  intervient: boolean
}

export default function ClientPage() {
  const { id } = useParams<{ id: string }>()
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  useTitrePage(donnees?.client?.nom)
  // Arrivée depuis « Nouveau client » (?cree=1) : message de confirmation, retenu au premier
  // rendu (useSearchParams voit déjà l'adresse d'arrivée, window.location pas toujours)
  const parametres = useSearchParams()
  const [cree] = useState(() => parametres.has('cree'))
  // Arrivée depuis une notification (?activite=<id>) : le commentaire est montré dans le fil
  const [activiteCiblee] = useState(() => idActivite(parametres.get('activite')))

  // URL nettoyée pour qu'un rechargement n'affiche pas de nouveau la confirmation
  useEffect(() => {
    if (cree) window.history.replaceState(null, '', `/clients/${id}`)
  }, [cree, id])

  useEffect(() => {
    Promise.all([chargerClient(id), chargerEquipe(createClient()), listerVilles(), listerPartenaires(), listerNomsClients(), statutsAffiches()])
      .then(async ([client, equipe, villes, partenaires, clients, statuts]) => {
        const intervient = client && equipe.moi ? await intervientSurClient(client.id, equipe.moi.id) : false
        setDonnees({ client, ...equipe, villes, partenaires, clients, statutAffiche: statuts.get(id) ?? null, intervient })
      })
      .catch((err) => {
        console.error('Chargement du client échoué :', err)
        setErreur('Impossible de charger ce client. Vérifiez la connexion, puis rechargez la page.')
      })
  }, [id])

  if (erreur) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-8">
      <Alerte ton="erreur">{erreur}</Alerte>
    </div>
  )

  if (!donnees) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-8 space-y-4" aria-hidden="true">
      {[72, 260, 200, 160].map((h, i) => (
        <div key={i} className="rounded-xl animate-pulse" style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />
      ))}
    </div>
  )

  // Compte inactif : la base ne lui montre aucun client
  if (donnees.moi && !donnees.moi.actif) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Votre compte attend son activation</p>
      <p className="cs-sub mt-1">Alvin ou Lucas doivent l’activer avant que vous voyiez les clients.</p>
    </div>
  )

  if (!donnees.client) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Client introuvable</p>
      <p className="cs-sub mt-1 mb-5">Le lien est peut-être incomplet, ou ce client a été fusionné avec un autre.</p>
      <Link href="/clients" className="cs-btn">Retour aux clients</Link>
    </div>
  )

  return (
    <FicheClient
      clientInitial={donnees.client}
      moi={donnees.moi}
      comptes={donnees.comptes}
      villes={donnees.villes}
      partenaires={donnees.partenaires}
      parrains={donnees.clients.filter((c) => c.id !== donnees.client?.id)}
      cree={cree}
      statutDeduit={donnees.statutAffiche && donnees.statutAffiche !== donnees.client.statut ? donnees.statutAffiche : null}
      intervient={donnees.intervient}
      suivi={({ peutModifier, onStatut }) => donnees.client && (
        <SuiviClient
          client={donnees.client} moi={donnees.moi} comptes={donnees.comptes} villes={donnees.villes}
          partenaires={donnees.partenaires} peutModifier={peutModifier} onStatut={onStatut} activiteCiblee={activiteCiblee}
        />
      )}
    />
  )
}
