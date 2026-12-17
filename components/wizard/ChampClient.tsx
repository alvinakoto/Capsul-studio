'use client'

import { useEffect, useState } from 'react'
import { Selecteur } from '@/components/clients/champs'
import { useSuiviActif } from '@/components/layout/suivi'
import { listerNomsClients } from '@/lib/supabase/clients'

// Champ Client facultatif du Bloc A (spécification v2, section 9, écran 8) : une
// fiche rattachée à un client se lit depuis son dossier, par toute l'équipe, en
// consultation. Affiché seulement quand le suivi des clients est allumé.

export default function ChampClient({ valeur, onChange }: { valeur: string; onChange: (id: string) => void }) {
  const actif = useSuiviActif()
  const [clients, setClients] = useState<{ id: string; nom: string }[] | null>(null)
  const [erreur, setErreur] = useState(false)

  useEffect(() => {
    if (!actif) return
    let annule = false
    listerNomsClients()
      .then((liste) => { if (!annule) setClients(liste) })
      .catch(() => { if (!annule) setErreur(true) })
    return () => { annule = true }
  }, [actif])

  if (!actif) return null
  return (
    <div className="sm:col-span-2 space-y-1.5">
      <label htmlFor="client_id" className="text-sm font-medium leading-none">Client</label>
      <Selecteur id="client_id" valeur={valeur} onChange={onChange} disabled={!clients && !erreur}>
        <option value="">{clients ? 'Aucun client' : 'Chargement des clients…'}</option>
        {(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
        {/* Client déjà choisi mais pas encore dans la liste (chargement) : on le garde */}
        {valeur && clients && !clients.some((c) => c.id === valeur) && <option value={valeur}>Client actuel</option>}
      </Selecteur>
      <p className="text-[11px] text-muted-foreground">
        {erreur
          ? 'Impossible de charger les clients. Rechargez la page.'
          : 'Optionnel : la fiche se lit alors depuis le dossier du client, par toute l’équipe, en consultation.'}
      </p>
    </div>
  )
}
