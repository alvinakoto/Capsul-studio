'use client'

import { createContext, useContext } from 'react'

// Drapeau SUIVI_ACTIF (lib/drapeauSuivi.ts), lu côté serveur par app/layout.tsx et
// transmis par AppLayout aux pages qui en ont besoin (champ Client du wizard, par
// exemple). Éteint : l'application d'aujourd'hui, sans rien du suivi des clients.

const ContexteSuivi = createContext(false)

export function SuiviProvider({ actif, children }: { actif: boolean; children: React.ReactNode }) {
  return <ContexteSuivi.Provider value={actif}>{children}</ContexteSuivi.Provider>
}

/** Vrai si le suivi des clients est allumé (SUIVI_ACTIF). */
export function useSuiviActif(): boolean {
  return useContext(ContexteSuivi)
}
