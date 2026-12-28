'use client'

import { useCallback, useId, useRef, useState } from 'react'
import { useRelecture } from './relecture'
import { createClient } from '@/lib/supabase/client'
import { listerTachesClient, listerTachesOperation, surTachesModifiees } from '@/lib/supabase/taches'
import type { Tache } from '@/lib/data/taches'

// Tâches d'un dossier ouvert à l'écran (v2, sprint 4) : lues avec la page, puis relues après chaque écriture d'ici et quand la
// base en change pour un autre (temps réel sur taches, sous la RLS). Importer, ne jamais recopier.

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

  const abonner = useCallback((demander: () => void) => {
    const supabase = createClient()
    const filter = cle.startsWith('o:') ? `operation_id=eq.${cle.slice(2)}` : `client_id=eq.${cle.slice(2)}`
    const canal = supabase.channel(`taches:${cle}:${instance}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'taches', filter }, demander)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'taches', filter }, demander)
      .subscribe()
    const desabonner = surTachesModifiees(demander)
    return () => {
      desabonner()
      void supabase.removeChannel(canal)
    }
  }, [cle, instance])
  useRelecture(relire, abonner)

  return { taches, relire, remplacer }
}
