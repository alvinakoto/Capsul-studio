'use client'

import { useCallback, useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { listerTachesClient, listerTachesOperation, surTachesModifiees } from '@/lib/supabase/taches'
import type { Tache } from '@/lib/data/taches'

// Tâches d'un dossier ouvert à l'écran (v2, sprint 4) : lues avec la page, puis relues après chaque écriture d'ici, quand la
// base en change pour un autre (temps réel sur taches, sous la RLS), au retour au premier plan et au retour du réseau. Un
// changement d'étape en crée plusieurs d'un coup : les relectures se regroupent. Importer, ne jamais recopier.

const REGROUPEMENT = 300

export function useTachesDossier(filtre: { operationId: string } | { clientId: string }, initiales: Tache[]) {
  const [taches, setTaches] = useState(initiales)
  const cle = 'operationId' in filtre ? `o:${filtre.operationId}` : `c:${filtre.clientId}`
  const instance = useId()
  const derniere = useRef(0)

  const relire = useCallback(() => {
    const n = ++derniere.current
    const id = cle.slice(2)
    return (cle.startsWith('o:') ? listerTachesOperation(id) : listerTachesClient(id))
      .then((l) => { if (n === derniere.current) setTaches(l) })
      .catch((err) => console.error('Lecture des tâches échouée :', err))
  }, [cle])
  /** Tâches telles que la base vient de les enregistrer. */
  const remplacer = useCallback((ecrites: Tache[]) => {
    derniere.current++   // une lecture partie avant l'écriture ne la recouvre pas
    setTaches((l) => l.map((t) => ecrites.find((e) => e.id === t.id) ?? t))
  }, [])

  const surChangement = useEffectEvent(() => { void relire() })
  useEffect(() => {
    let minuterie: number | undefined
    const demander = () => {
      window.clearTimeout(minuterie)
      minuterie = window.setTimeout(() => surChangement(), REGROUPEMENT)
    }
    const supabase = createClient()
    const filter = cle.startsWith('o:') ? `operation_id=eq.${cle.slice(2)}` : `client_id=eq.${cle.slice(2)}`
    const canal = supabase.channel(`taches:${cle}:${instance}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'taches', filter }, demander)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'taches', filter }, demander)
      .subscribe()
    const auPremierPlan = () => { if (document.visibilityState === 'visible') demander() }
    document.addEventListener('visibilitychange', auPremierPlan)
    window.addEventListener('online', demander)
    const desabonner = surTachesModifiees(demander)
    return () => {
      window.clearTimeout(minuterie)
      document.removeEventListener('visibilitychange', auPremierPlan)
      window.removeEventListener('online', demander)
      desabonner()
      void supabase.removeChannel(canal)
    }
  }, [cle, instance])

  return { taches, relire, remplacer }
}
