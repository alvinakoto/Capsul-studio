'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import {
  FilePlusIcon, LayoutGridIcon, MapPinIcon, UserRoundPlusIcon, UsersRoundIcon, type LucideIcon,
} from 'lucide-react'

// Navigation principale, partagée par la barre latérale (grand écran) et la
// barre d'onglets du bas (téléphone, tablette) : mêmes entrées, même état actif.
// Deux jeux d'entrées selon le drapeau SUIVI_ACTIF (lib/drapeauSuivi.ts, lu par
// app/layout.tsx) : éteint, l'application d'aujourd'hui ; allumé, le suivi des clients.

export interface EntreeNav {
  href: string
  label: string
  Icone: LucideIcon
}

export const NAV: { actuelle: EntreeNav[]; suivi: EntreeNav[] } = {
  actuelle: [
    { href: '/projets', label: 'Projets', Icone: LayoutGridIcon },
    { href: '/villes', label: 'Villes', Icone: MapPinIcon },
  ],
  // Ordre de la spécification (section 9) : Clients avant Fiches
  suivi: [
    { href: '/clients', label: 'Clients', Icone: UsersRoundIcon },
    { href: '/projets', label: 'Fiches', Icone: LayoutGridIcon },
    { href: '/villes', label: 'Villes', Icone: MapPinIcon },
  ],
}

export function entreesNav(suiviActif: boolean): EntreeNav[] {
  return suiviActif ? NAV.suivi : NAV.actuelle
}

export const NOUVEAU_PROJET = '/projets/nouveau'
export const NOUVEAU_CLIENT = '/clients/nouveau'

/**
 * Choix du bouton « Nouveau », drapeau allumé. Éteint, le bouton mène
 * directement à NOUVEAU_PROJET (« Nouveau projet »), comme aujourd'hui.
 */
export const NOUVEAU: EntreeNav[] = [
  { href: NOUVEAU_CLIENT, label: 'Nouveau client', Icone: UserRoundPlusIcon },
  { href: NOUVEAU_PROJET, label: 'Nouvelle fiche', Icone: FilePlusIcon },
]

/**
 * Une page de création n'active pas l'onglet de sa liste (« Projets » ou
 * « Fiches » sur /projets/nouveau, « Clients » sur /clients/nouveau) : elle a sa
 * propre entrée, le bouton « Nouveau ».
 */
export function estActif(pathname: string, href: string): boolean {
  if (pathname === NOUVEAU_PROJET || pathname === NOUVEAU_CLIENT) return href === pathname
  return pathname === href || pathname.startsWith(href + '/')
}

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

/** Nom et rôle du chargé connecté, et déconnexion. */
export function useUtilisateur() {
  const router = useRouter()
  const [nom, setNom] = useState<string | null>(null)
  const [role, setRole] = useState<string | null>(null)

  useEffect(() => {
    const charger = async () => {
      const supabase = supabaseNavigateur()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data } = await supabase.from('users').select('full_name, role, actif').eq('id', user.id).single()
      setNom(data?.full_name ?? user.email?.split('@')[0] ?? null)
      setRole(data ? libelleRole(data) : null)
    }
    charger()
  }, [])

  const deconnecter = async () => {
    await supabaseNavigateur().auth.signOut()
    router.push('/login')
  }

  return { nom, role, deconnecter }
}
