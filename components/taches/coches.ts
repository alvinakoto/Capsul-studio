'use client'

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { trierTaches, type StatutTache, type Tache } from '@/lib/data/taches'
import { messageErreurTache, modifierTaches } from '@/lib/supabase/taches'

// Tâches qu'on vient de cocher (v2, sprint 4) : la base l'apprend tout de suite, et la ligne reste à sa place, barrée, avec
// « Annuler ». Elle se range quelques secondes après le dernier geste, jamais sous la souris ni sous le clavier : la liste ne
// bouge pas pendant qu'on vise la case suivante. Partagé par la fiche d'une opération, celle d'un client et
// « Aujourd'hui ». Importer, ne jamais recopier.

/** Temps sans geste dans la liste avant de ranger une tâche cochée. */
const DELAI = 5000
/** Durée du repli (globals.css, .cs-tache). */
const REPLI = 220

interface Locale<T> { tache: T; coche: boolean; sortante: boolean }
export interface TacheAffichee<T> { tache: T; coche: boolean; sortante: boolean }

const sans = <T,>(m: ReadonlyMap<string, Locale<T>>, ids: string[]) => new Map([...m].filter(([id]) => !ids.includes(id)))

export function useCoches<T extends Tache>(ouvertes: T[], onEcrites?: (taches: Tache[]) => void) {
  const [locales, setLocales] = useState<ReadonlyMap<string, Locale<T>>>(new Map())
  const [erreur, setErreur] = useState<string | null>(null)
  const [annonce, setAnnonce] = useState('')
  // Une écriture à la fois : cocher puis annuler très vite arrive dans l'ordre
  const file = useRef<Promise<unknown>>(Promise.resolve())
  const zone = useRef<HTMLElement | null>(null)
  const dernierGeste = useRef(0)
  const survol = useRef(false)
  const retenue = useRef(false)

  const ecrire = useCallback((t: T, statut: StatutTache) => {
    file.current = file.current.then(async () => {
      try {
        const ecrites = await modifierTaches([t.id], { statut })
        onEcrites?.(ecrites)
      } catch (err) {
        setLocales((m) => sans(m, [t.id]))
        setErreur(messageErreurTache(err))
      }
    })
  }, [onEcrites])

  const poser = useCallback((t: T, coche: boolean) => {
    dernierGeste.current = Date.now()
    setErreur(null)
    setAnnonce(coche ? `Faite : ${t.titre}` : `À faire de nouveau : ${t.titre}`)
    setLocales((m) => new Map(m).set(t.id, { tache: t, coche, sortante: false }))
    ecrire(t, coche ? 'faite' : 'a_faire')
  }, [ecrire])
  const cocher = useCallback((t: T) => poser(t, true), [poser])
  /** Annule une coche, ou rouvre une tâche déjà rangée. */
  const rouvrir = useCallback((t: T) => poser(t, false), [poser])

  const ranger = useEffectEvent(() => {
    if (survol.current || retenue.current || Date.now() - dernierGeste.current < DELAI) return
    if (zone.current?.querySelector(':focus-visible')) return
    // La lecture suivante n'est pas encore arrivée : rangée trop tôt, la tâche reparaîtrait à faire
    const pretes = [...locales].filter(([id, l]) => l.coche !== ouvertes.some((t) => t.id === id)).map(([id]) => id)
    if (pretes.length === 0) return
    setLocales((m) => new Map([...m].map(([id, l]) => [id, pretes.includes(id) ? { ...l, sortante: true } : l])))
    window.setTimeout(() => setLocales((m) => new Map([...m].filter(([, l]) => !l.sortante))), REPLI)
  })
  const enCours = locales.size > 0
  useEffect(() => {
    if (!enCours) return
    const minuterie = window.setInterval(() => ranger(), 500)
    return () => window.clearInterval(minuterie)
  }, [enCours])

  const affichees = useMemo<TacheAffichee<T>[]>(() => {
    const absentes = [...locales.values()].map((l) => l.tache).filter((t) => !ouvertes.some((o) => o.id === t.id))
    return trierTaches([...ouvertes, ...absentes]).map((t) => {
      const l = locales.get(t.id)
      return l?.coche ? { tache: l.tache, coche: true, sortante: l.sortante } : { tache: t, coche: false, sortante: false }
    })
  }, [ouvertes, locales])

  /** À poser sur l'élément qui contient la liste. */
  const proprietes = useMemo(() => ({
    ref: (el: HTMLElement | null) => { zone.current = el; if (!el) survol.current = false },
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') survol.current = true },
    onPointerLeave: () => { survol.current = false; dernierGeste.current = Math.max(dernierGeste.current, Date.now() - DELAI + 1500) },
    onPointerDown: () => { dernierGeste.current = Date.now() },
  }), [])
  /** Une fenêtre ouverte depuis la liste (choix d'un partenaire) garde la ligne en place. */
  const retenir = useCallback((ouverte: boolean) => { retenue.current = ouverte; dernierGeste.current = Date.now() }, [])

  return { affichees, reste: affichees.filter((a) => !a.coche).length, cocher, rouvrir, erreur, annonce, proprietes, retenir }
}
