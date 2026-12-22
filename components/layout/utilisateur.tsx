'use client'

import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import { effacerEtatsDuCompte, verifierCompte } from '@/lib/hooks/etatGarde'

// Compte connecté, lu une seule fois par AppLayout et partagé avec la barre
// latérale, la barre d'onglets et l'écran d'attente.

function supabaseNavigateur() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

// Valeurs brutes de users.role (sans accent en base)
const LIBELLES_ROLE: Record<string, string> = { charge: 'Chargé', admin: 'Admin' }

/**
 * Libellé du rôle, seulement pour un compte actif : « Admin » ne vaut que pour
 * un compte actif, comme private.is_admin(). Un compte n'est inactif que si
 * `actif` vaut false ; sans réponse lisible, aucun libellé.
 */
function libelleRole(ligne: { role?: string | null; actif?: boolean | null }): string | null {
  if (ligne.actif === false) return 'Compte inactif'
  if (ligne.actif !== true || !ligne.role) return null
  return LIBELLES_ROLE[ligne.role] ?? ligne.role
}

export interface Utilisateur {
  /** Identifiant du compte connecté (null pendant la lecture). */
  id: string | null
  /** Admin actif (comme private.is_admin()). */
  admin: boolean
  nom: string | null
  email: string | null
  role: string | null
  /**
   * true : compte actif ; false : compte inactif (écran d'attente) ; null :
   * inconnu, pendant la lecture ou si elle échoue (jamais d'écran d'attente).
   */
  actif: boolean | null
  deconnecter: () => Promise<void>
}

const ContexteUtilisateur = createContext<Utilisateur | null>(null)

export function UtilisateurProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [ligne, setLigne] = useState<Omit<Utilisateur, 'deconnecter'>>({ id: null, admin: false, nom: null, email: null, role: null, actif: null })

  useEffect(() => {
    let annule = false
    const charger = async () => {
      const supabase = supabaseNavigateur()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || annule) return
      // Filtres et brouillons gardés pour un autre compte sur ce navigateur : effacés
      verifierCompte(user.id)
      // Un compte inactif lit encore sa propre ligne (policy users_select)
      const { data, error } = await supabase.from('users').select('full_name, role, actif').eq('id', user.id).maybeSingle()
      if (annule) return
      setLigne({
        id: user.id,
        admin: !!data && data.actif === true && data.role === 'admin',
        nom: data?.full_name ?? user.email?.split('@')[0] ?? null,
        email: user.email ?? null,
        role: data ? libelleRole(data) : null,
        actif: !error && data && typeof data.actif === 'boolean' ? data.actif : null,
      })
    }
    charger()
    return () => { annule = true }
  }, [])

  const valeur = useMemo<Utilisateur>(() => ({
    ...ligne,
    deconnecter: async () => {
      // Filtres, brouillons (données de clients) et états de l'onglet ; les préférences d'affichage restent
      effacerEtatsDuCompte()
      await supabaseNavigateur().auth.signOut()
      router.push('/login')
    },
  }), [ligne, router])

  return <ContexteUtilisateur.Provider value={valeur}>{children}</ContexteUtilisateur.Provider>
}

/** Nom, rôle et état du compte connecté, et déconnexion (sous UtilisateurProvider). */
export function useUtilisateur(): Utilisateur {
  const valeur = useContext(ContexteUtilisateur)
  if (!valeur) throw new Error('useUtilisateur : composant hors de UtilisateurProvider (AppLayout)')
  return valeur
}
