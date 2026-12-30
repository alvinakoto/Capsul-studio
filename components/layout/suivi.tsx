'use client'

import { createContext, useContext } from 'react'
import type { ModeMails } from '@/lib/serveur/modeMails'

// Drapeau SUIVI_ACTIF (lib/drapeauSuivi.ts), lu côté serveur par app/layout.tsx et
// transmis par AppLayout aux pages qui en ont besoin (champ Client du wizard, par
// exemple). Éteint : l'application d'aujourd'hui, sans rien du suivi des clients.

const ContexteSuivi = createContext(false)
const ContexteMails = createContext<ModeMails>('absent')

export function SuiviProvider({ actif, mails, children }: { actif: boolean; mails: ModeMails; children: React.ReactNode }) {
  return <ContexteSuivi.Provider value={actif}><ContexteMails.Provider value={mails}>{children}</ContexteMails.Provider></ContexteSuivi.Provider>
}

/** Vrai si le suivi des clients est allumé (SUIVI_ACTIF). */
export function useSuiviActif(): boolean {
  return useContext(ContexteSuivi)
}

/** Comment partent les mails aux clients (MAILS_OUTLOOK, lib/serveur/modeMails.ts) ; « absent » : les boutons ouvrent Outlook. */
export function useModeMails(): ModeMails {
  return useContext(ContexteMails)
}
