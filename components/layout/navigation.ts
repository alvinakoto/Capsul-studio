'use client'

import {
  FilePlusIcon, FolderKanbanIcon, HandshakeIcon, HousePlusIcon, LayoutGridIcon, MapPinIcon, UserRoundPlusIcon, UsersRoundIcon,
  type LucideIcon,
} from 'lucide-react'

// Navigation principale, partagée par la barre latérale (grand écran) et la
// barre d'onglets du bas (téléphone, tablette) : mêmes entrées, même état actif.
// Deux jeux d'entrées selon le drapeau SUIVI_ACTIF (lib/drapeauSuivi.ts, lu par
// app/layout.tsx) : éteint, l'application d'aujourd'hui ; allumé, le suivi des clients.

export interface EntreeNav {
  href: string
  label: string
  Icone: LucideIcon
  /** Absente de la barre du bas (téléphone) : proposée dans le panneau Compte, pour garder 5 onglets. */
  horsBarreMobile?: boolean
}

export const NAV: { actuelle: EntreeNav[]; suivi: EntreeNav[] } = {
  actuelle: [
    { href: '/projets', label: 'Projets', Icone: LayoutGridIcon },
    { href: '/villes', label: 'Villes', Icone: MapPinIcon },
  ],
  // Ordre de la spécification (section 9) : Opérations, Clients, Fiches, Villes (Aujourd'hui viendra en tête),
  // puis Partenaires (docs/v2/partenaires). Sur téléphone, Villes et Partenaires passent dans le panneau Compte :
  // Opérations, Clients, Nouveau, Fiches, Compte.
  suivi: [
    { href: '/operations', label: 'Opérations', Icone: FolderKanbanIcon },
    { href: '/clients', label: 'Clients', Icone: UsersRoundIcon },
    { href: '/projets', label: 'Fiches', Icone: LayoutGridIcon },
    { href: '/villes', label: 'Villes', Icone: MapPinIcon, horsBarreMobile: true },
    { href: '/partenaires', label: 'Partenaires', Icone: HandshakeIcon, horsBarreMobile: true },
  ],
}

export function entreesNav(suiviActif: boolean): EntreeNav[] {
  return suiviActif ? NAV.suivi : NAV.actuelle
}

/** Page d'arrivée (connexion, logo) : les opérations en suivi, les fiches sinon. « Aujourd'hui » viendra au sprint 4. */
export function accueil(suiviActif: boolean): string {
  return suiviActif ? '/operations' : '/projets'
}

/** Page des notifications (cloche de la barre latérale, onglet Compte du téléphone). */
export const NOTIFICATIONS = '/notifications'

export const NOUVEAU_PROJET = '/projets/nouveau'
export const NOUVEAU_CLIENT = '/clients/nouveau'
export const NOUVELLE_OPERATION = '/operations/nouvelle'

/**
 * Choix du bouton « Nouveau », drapeau allumé. Éteint, le bouton mène
 * directement à NOUVEAU_PROJET (« Nouveau projet »), comme aujourd'hui.
 */
export const NOUVEAU: EntreeNav[] = [
  { href: NOUVEAU_CLIENT, label: 'Nouveau client', Icone: UserRoundPlusIcon },
  { href: NOUVELLE_OPERATION, label: 'Nouvelle opération', Icone: HousePlusIcon },
  { href: NOUVEAU_PROJET, label: 'Nouvelle fiche', Icone: FilePlusIcon },
]

/**
 * Une page de création n'active pas l'onglet de sa liste (« Projets » ou
 * « Fiches » sur /projets/nouveau, « Clients » sur /clients/nouveau,
 * « Opérations » sur /operations/nouvelle) : elle a sa propre entrée, le bouton « Nouveau ».
 */
export function estActif(pathname: string, href: string): boolean {
  if (pathname === NOUVEAU_PROJET || pathname === NOUVEAU_CLIENT || pathname === NOUVELLE_OPERATION) return href === pathname
  return pathname === href || pathname.startsWith(href + '/')
}
