'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Alerte } from '@/components/clients/champs'
import { useTitrePage } from '@/lib/hooks/titrePage'
import FichePartenaire, { type DonneesPartenaire } from '@/components/partenaires/FichePartenaire'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe } from '@/lib/supabase/charge'
import { listerClients } from '@/lib/supabase/clients'
import { clientsOuJInterviens, listerTableau } from '@/lib/supabase/operations'
import {
  apporteursDesClients, chargerPartenaire, listerLiens, listerPartenaires, operationsPourRecap,
} from '@/lib/supabase/partenaires'

// Page d'un partenaire (docs/v2/partenaires/README.md), derrière le drapeau SUIVI_ACTIF.

async function charger(id: string): Promise<DonneesPartenaire | null> {
  const [partenaire, equipe] = await Promise.all([chargerPartenaire(id), chargerEquipe(createClient())])
  if (!partenaire) return null
  const [partenaires, liens, operations, recap, apporteurs, clients, jinterviens] = await Promise.all([
    listerPartenaires(), listerLiens(id), listerTableau(), operationsPourRecap(), apporteursDesClients(), listerClients(),
    equipe.moi ? clientsOuJInterviens(equipe.moi.id) : Promise.resolve(new Set<string>()),
  ])
  return {
    partenaire, partenaires, liens, operations, recapOperations: new Map(recap.map((o) => [o.id, o])), apporteurs, clients,
    jinterviens, ...equipe,
  }
}

export default function PartenairePage() {
  const { id } = useParams<{ id: string }>()
  const [donnees, setDonnees] = useState<DonneesPartenaire | null | undefined>(undefined)
  const [erreur, setErreur] = useState<string | null>(null)
  useTitrePage(donnees?.partenaire.nom)

  useEffect(() => {
    charger(id)
      .then(setDonnees)
      .catch((err) => {
        console.error('Chargement du partenaire échoué :', err)
        setErreur('Impossible de charger ce partenaire. Vérifiez la connexion, puis rechargez la page.')
      })
  }, [id])

  // Après une association ou un retrait : les associations, les clients et le récapitulatif se relisent, la
  // page reste affichée (le partenaire déjà modifié garde son état local)
  const recharger = useCallback(async () => {
    try {
      const d = await charger(id)
      if (d) setDonnees((avant) => (avant ? { ...d, partenaire: avant.partenaire } : d))
    } catch (err) {
      console.error('Relecture du partenaire échouée :', err)
    }
  }, [id])

  if (erreur) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-8">
      <Alerte ton="erreur">{erreur}</Alerte>
    </div>
  )

  if (donnees === undefined) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-8 space-y-4" aria-hidden="true">
      {[72, 280, 160, 200].map((h, i) => (
        <div key={i} className="rounded-xl animate-pulse" style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />
      ))}
    </div>
  )

  if (donnees === null) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Partenaire introuvable</p>
      <p className="cs-sub mt-1 mb-5">Le lien est peut-être incomplet, ou votre compte n’est pas encore activé.</p>
      <Link href="/partenaires" className="cs-btn">Retour aux partenaires</Link>
    </div>
  )

  return <FichePartenaire key={donnees.partenaire.id} donnees={donnees} recharger={recharger} />
}
