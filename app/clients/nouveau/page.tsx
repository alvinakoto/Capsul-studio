'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import FormulaireNouveauClient, { EnTeteNouveauClient, FeuilleNouveauClient } from '@/components/clients/FormulaireNouveauClient'
import { Alerte } from '@/components/clients/champs'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { listerNomsClients } from '@/lib/supabase/clients'
import { listerPartenaires, type Partenaire } from '@/lib/supabase/partenaires'
import { listerVilles } from '@/lib/supabase/villes'
import type { Ville } from '@/lib/data/villes'
import { useTitrePage } from '@/lib/hooks/titrePage'

// Nouveau client (spécification v2, section 9, écran 6), derrière le drapeau SUIVI_ACTIF.
// Le formulaire n'est monté qu'une fois l'équipe, les villes et les partenaires chargés.

interface Donnees {
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  clients: { id: string; nom: string }[]
}

export default function NouveauClientPage() {
  useTitrePage('Nouveau client')
  return <Suspense fallback={null}><NouveauClient /></Suspense>
}

function NouveauClient() {
  const router = useRouter()
  const parametres = useSearchParams()
  // Depuis « Nouvelle opération » (?pour=operation&nom=…&fiche=…) : le client créé, on y revient
  const [pourOperation] = useState(() => (parametres.get('pour') === 'operation' ? { nom: parametres.get('nom') ?? '', ficheId: parametres.get('fiche') } : null))
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([chargerEquipe(createClient()), listerVilles(), listerPartenaires(), listerNomsClients()])
      .then(([equipe, villes, partenaires, clients]) => setDonnees({ ...equipe, villes, partenaires, clients }))
      .catch((err) => {
        console.error('Chargement du formulaire client échoué :', err)
        setErreur('Impossible de préparer le formulaire. Vérifiez la connexion, puis rechargez la page.')
      })
  }, [])

  const fermer = () => (window.history.length > 1 ? router.back() : router.push('/clients'))
  const moi = donnees?.moi ?? null

  return (
    <FeuilleNouveauClient>
      {donnees && moi?.actif ? (
        <FormulaireNouveauClient
          moi={moi} comptes={donnees.comptes} villes={donnees.villes}
          partenaires={donnees.partenaires} clients={donnees.clients} pourOperation={pourOperation}
        />
      ) : (
        <EnTeteNouveauClient onAnnuler={fermer}>
          {erreur ? (
            <Alerte ton="erreur" className="mt-4">{erreur}</Alerte>
          ) : donnees ? (
            <Alerte ton="attention" className="mt-4">
              Votre compte attend son activation : Alvin ou Lucas doivent l’activer avant que vous puissiez créer un client.
            </Alerte>
          ) : (
            <div className="mt-4 space-y-4" aria-hidden="true">
              {[220, 160, 140].map((h) => (
                <div key={h} className="animate-pulse rounded-[14px]" style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />
              ))}
            </div>
          )}
        </EnTeteNouveauClient>
      )}
    </FeuilleNouveauClient>
  )
}
