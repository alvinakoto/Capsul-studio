'use client'

import { useEffect, useEffectEvent, useId } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ligneVersEvenement, type Evenement, type LigneEvenement } from '@/lib/supabase/operations'

// Temps réel du fil (v2, sprint 3, spécification section 4) : la page ouverte reçoit les insertions et les
// modifications de activites de son opération (ou de son client), sous la RLS de l'utilisateur (publication
// supabase_realtime, migration v2_fil_notifications). Le fil est relu à l'abonnement (SUBSCRIBED), au retour au
// premier plan et au retour du réseau : Safari coupe la connexion en arrière-plan, et rien n'arrive pendant ce
// temps. Importer, ne jamais recopier.

export function useFilTempsReel(
  filtre: { operationId: string } | { clientId: string },
  { onLigne, relire }: { onLigne: (e: Evenement) => void; relire: () => void },
) {
  const cle = 'operationId' in filtre ? `operation_id=eq.${filtre.operationId}` : `client_id=eq.${filtre.clientId}`
  const instance = useId()
  const surLigne = useEffectEvent((ligne: LigneEvenement) => onLigne(ligneVersEvenement(ligne)))
  const surRelire = useEffectEvent(() => relire())

  useEffect(() => {
    const supabase = createClient()
    const canal = supabase
      .channel(`fil:${cle}:${instance}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activites', filter: cle },
        (p) => surLigne(p.new as LigneEvenement))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'activites', filter: cle },
        (p) => surLigne(p.new as LigneEvenement))
      .subscribe((statut) => {
        if (statut === 'SUBSCRIBED') surRelire()
      })
    const auPremierPlan = () => {
      if (document.visibilityState === 'visible') surRelire()
    }
    const enLigne = () => surRelire()
    document.addEventListener('visibilitychange', auPremierPlan)
    window.addEventListener('online', enLigne)
    return () => {
      document.removeEventListener('visibilitychange', auPremierPlan)
      window.removeEventListener('online', enLigne)
      void supabase.removeChannel(canal)
    }
  }, [cle, instance])
}
