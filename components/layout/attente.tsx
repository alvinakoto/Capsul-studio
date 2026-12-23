'use client'

import { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useNotifications } from './notifications'
import { useSuiviActif } from './suivi'
import { useUtilisateur } from './utilisateur'
import { dossiersDuJour } from '@/lib/data/aujourdhui'
import type { RoleIntervenant } from '@/lib/data/suivi'
import { listerOperationsOuvertes, mesRoles, surOperationsModifiees, type LigneTableau } from '@/lib/supabase/operations'

// Ce qui attend le compte connecté (lot 3 de la reprise de l'interface, décembre 2026) : ses mentions pas encore lues
// et ses dossiers en retard. Lu une seule fois pour toute l'application (AppLayout), partagé entre la pastille du menu
// et la page « Aujourd'hui », qui disent donc toujours la même chose. Relu après chaque écriture d'une opération, au
// retour au premier plan, au retour du réseau et toutes les 5 minutes tant que l'onglet est visible.
// Rien de tout cela tant que le suivi est éteint (SUIVI_ACTIF) ou le compte inactif.

export interface Dossiers {
  /** Opérations en cours et en standby de toute l'équipe. */
  operations: LigneTableau[]
  /** Mon rôle sur celles où j'interviens. */
  roles: ReadonlyMap<string, RoleIntervenant>
}

interface Attente {
  mentions: number
  retards: number
  /** null : pas encore lus. */
  dossiers: Dossiers | null
  /** La dernière lecture a échoué, et rien n'est affiché. */
  erreur: boolean
  relire: () => void
}

const Contexte = createContext<Attente>({ mentions: 0, retards: 0, dossiers: null, erreur: false, relire: () => undefined })

const CINQ_MINUTES = 5 * 60 * 1000

export function AttenteProvider({ children }: { children: React.ReactNode }) {
  const suivi = useSuiviActif()
  const { id, actif } = useUtilisateur()
  const { mentions } = useNotifications()
  const compte = suivi && actif === true ? id : null
  const [lu, setLu] = useState<{ compte: string; dossiers: Dossiers } | null>(null)
  const [erreur, setErreur] = useState(false)
  const derniere = useRef(0)

  // Seule la dernière lecture lancée s'applique : une plus ancienne, arrivée après, montrerait un état dépassé
  const lire = useCallback((pour: string) => {
    const n = ++derniere.current
    Promise.all([listerOperationsOuvertes(), mesRoles(pour)])
      .then(([operations, roles]) => {
        if (n !== derniere.current) return
        setLu({ compte: pour, dossiers: { operations, roles } })
        setErreur(false)
      })
      .catch((err) => {
        if (n !== derniere.current) return
        console.error('Lecture des dossiers du jour échouée :', err)
        setErreur(true)
      })
  }, [])
  const relire = useCallback(() => { if (compte) lire(compte) }, [compte, lire])
  const auRetour = useEffectEvent(() => { if (document.visibilityState === 'visible') relire() })

  useEffect(() => {
    if (!compte) return
    lire(compte)
    const auPremierPlan = () => auRetour()
    const minuterie = window.setInterval(auPremierPlan, CINQ_MINUTES)
    document.addEventListener('visibilitychange', auPremierPlan)
    window.addEventListener('online', auPremierPlan)
    const desabonner = surOperationsModifiees(auPremierPlan)
    return () => {
      window.clearInterval(minuterie)
      document.removeEventListener('visibilitychange', auPremierPlan)
      window.removeEventListener('online', auPremierPlan)
      desabonner()
    }
  }, [compte, lire])

  const valeur = useMemo<Attente>(() => {
    const dossiers = compte && lu?.compte === compte ? lu.dossiers : null
    return {
      mentions: compte ? mentions ?? 0 : 0,
      retards: dossiers ? dossiersDuJour(dossiers.operations, dossiers.roles).retard.length : 0,
      dossiers,
      erreur: erreur && !dossiers,
      relire,
    }
  }, [compte, lu, mentions, erreur, relire])

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>
}

/** Mentions, dossiers en retard et opérations ouvertes (sous AttenteProvider). */
export function useAttente(): Attente {
  return useContext(Contexte)
}
