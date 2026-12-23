'use client'

import { useEffect, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ChevronLeftIcon } from 'lucide-react'
import { useSuiviActif } from './suivi'
import { ecrireBrut, lireBrut } from '@/lib/hooks/etatGarde'
import { notePageVue, suivreRetours } from '@/lib/hooks/defilementGarde'

// Lien « retour » en haut à gauche des pages de détail (décembre 2026, retour d'Alvin : depuis le Gantt, une
// fiche d'opération ramenait aux Opérations en colonnes ; depuis une fiche, le client ramenait à la liste des
// clients). Il revient à l'écran d'où l'on vient (historique du navigateur : l'adresse garde ?vue=gantt), et
// garde sa destination fixe quand on arrive directement sur la page, ou quand l'écran d'avant est un formulaire
// déjà enregistré (modifier, nouveau) : on n'y revient jamais.
// Le chemin parcouru est gardé pour l'onglet (sessionStorage, comme l'historique du navigateur) : après un
// rechargement de la fiche, le lien ramène encore à l'écran d'avant.

const CLE_PILE = 'capsul.retour.pile'
const pile: string[] = (() => {
  // Repris seulement après un rechargement ou un retour : une adresse tapée ou un favori repart d'une pile vide
  if (typeof window === 'undefined') return []
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (nav?.type !== 'reload' && nav?.type !== 'back_forward') return []
  const v = lireBrut('onglet', CLE_PILE)
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-50) : []
})()
const abonnes = new Set<() => void>()
const FORMULAIRE = /\/(modifier|nouveau|nouvelle)$/

/** Tenue par AppLayout : les chemins visités dans l'onglet ; un retour arrière dépile au lieu d'empiler. */
export function SuiviNavigation() {
  const chemin = usePathname()
  useEffect(() => suivreRetours(), [])
  useEffect(() => {
    notePageVue()
    if (pile[pile.length - 1] === chemin) return
    if (pile[pile.length - 2] === chemin) pile.pop()
    else pile.push(chemin)
    if (pile.length > 50) pile.shift()
    ecrireBrut('onglet', CLE_PILE, pile)
    abonnes.forEach((f) => f())
  }, [chemin])
  return null
}

const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f) } }

function libelleDe(chemin: string, suiviActif: boolean): string {
  const [, rubrique, id] = chemin.split('/')
  const liste: Record<string, string> = {
    operations: 'Opérations', clients: 'Clients', projets: suiviActif ? 'Fiches' : 'Projets', villes: 'Villes', aujourdhui: 'Aujourd’hui',
  }
  const detail: Record<string, string> = { operations: 'Opération', clients: 'Client', projets: 'Fiche', villes: 'Ville' }
  return (id ? detail[rubrique] : liste[rubrique]) ?? 'Retour'
}

/** `icone` : le chevron seul, à côté du titre d'une fiche sur téléphone. */
export function LienRetour({ href, libelle, icone = false }: { href: string; libelle: string; icone?: boolean }) {
  const router = useRouter()
  const courant = usePathname()
  const suiviActif = useSuiviActif()
  // Écran précédent : le dernier chemin de la pile qui n'est pas la page affichée
  const precedent = useSyncExternalStore(
    abonner,
    () => {
      const dernier = pile[pile.length - 1]
      const p = dernier === courant ? pile[pile.length - 2] : dernier
      return p && p !== courant && !FORMULAIRE.test(p) ? p : null
    },
    () => null,
  )
  const texte = precedent ? libelleDe(precedent, suiviActif) : libelle
  return (
    <Link
      href={precedent ?? href}
      className={icone
        ? 'relative z-[1] flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)]'
        : 'cs-crumb mb-4'}
      aria-label={icone ? `Retour : ${texte}` : undefined}
      onClick={(e) => {
        if (!precedent) return
        e.preventDefault()
        router.back()
      }}
    >
      <ChevronLeftIcon size={icone ? 22 : 14} strokeWidth={2} aria-hidden="true" />
      {!icone && texte}
    </Link>
  )
}
