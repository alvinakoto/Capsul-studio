'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// Enregistrement automatique, partagé par les simulateurs (ScenarioPanel,
// ImmeublePanel, par components/projects/simulateur.tsx) et la fiche client :
// importer, ne jamais réécrire (spécification v2, « Principes », point 7).

export type StatutEnregistrement = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

const DELAI_ENREGISTREMENT_MS = 800

/**
 * Enregistre `payload` 0,8 s après sa dernière modification. L'état à l'ouverture
 * correspond à la base : rien n'est réécrit tant que rien ne change. Deux
 * enregistrements ne partent jamais en parallèle (file d'attente), et ce qui reste
 * en attente part à la fermeture du composant. `payload` null : rien à enregistrer.
 * `attendre` : saisie en cours (une date, champ par champ), le délai ne court pas ; fermer ou enregistrer tout de
 * suite l'envoie quand même.
 */
export function useEnregistrementAuto<T>(payload: T | null, enregistrer: (p: T) => Promise<void>, attendre = false) {
  const payloadKey = payload ? JSON.stringify(payload) : null
  const lastSavedKey = useRef<string | null>(payloadKey)
  const payloadRef = useRef<T | null>(payload)
  const enregistrerRef = useRef(enregistrer)
  useEffect(() => { payloadRef.current = payload }, [payload])
  useEffect(() => { enregistrerRef.current = enregistrer }, [enregistrer])
  const file = useRef<Promise<boolean>>(Promise.resolve(true))
  const [statut, setStatut] = useState<StatutEnregistrement>('idle')
  // Statut à retrouver quand la saisie revient à ce qui est déjà en base :
  // « Enregistré » si un enregistrement a abouti, rien sinon
  const statutAuRepos = useRef<'idle' | 'saved'>('idle')
  // Relance la comparaison saisie / base après une écriture (voir plus bas)
  const [relance, setRelance] = useState(0)

  const enregistrerMaintenant = useCallback((): Promise<boolean> => {
    file.current = file.current.then(async () => {
      const p = payloadRef.current
      const key = p ? JSON.stringify(p) : null
      if (!p || key === lastSavedKey.current) return true
      setStatut('saving')
      try {
        await enregistrerRef.current(p)
        lastSavedKey.current = key
        statutAuRepos.current = 'saved'
        if (JSON.stringify(payloadRef.current) === key) {
          setStatut('saved')
        } else {
          // Modifié pendant l'écriture, peut-être pour revenir à l'état d'avant :
          // l'effet ne se relancerait pas tout seul (la saisie n'a pas changé depuis),
          // et la base garderait une valeur que l'écran ne montre plus
          setStatut('pending')
          setRelance((n) => n + 1)
        }
        return true
      } catch (err) {
        console.error('Enregistrement automatique échoué :', err)
        setStatut('error')
        return false
      }
    })
    return file.current
  }, [])

  useEffect(() => {
    if (!payloadKey) return
    if (payloadKey === lastSavedKey.current) {
      // Revenu à ce qui est en base avant la fin du délai : rien à écrire, et le
      // statut ne doit pas rester bloqué sur « Enregistrement… »
      const auRepos = statutAuRepos.current
      setStatut((s) => (s === 'pending' || s === 'error' ? auRepos : s))
      return
    }
    setStatut('pending')
    if (attendre) return
    const t = setTimeout(enregistrerMaintenant, DELAI_ENREGISTREMENT_MS)
    return () => clearTimeout(t)
  }, [payloadKey, relance, attendre, enregistrerMaintenant])

  // Fermeture d'onglet pendant le délai : le navigateur demande confirmation.
  useEffect(() => {
    if (statut !== 'pending' && statut !== 'saving') return
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', avertir)
    return () => window.removeEventListener('beforeunload', avertir)
  }, [statut])

  // Navigation interne (lien vers une autre page de l'app) : on enregistre ce qui reste en attente.
  useEffect(() => () => { void enregistrerMaintenant() }, [enregistrerMaintenant])

  /** Enregistre ce qui est en attente avant d'ouvrir un PDF, qui est généré depuis la base. */
  const telecharger = useCallback(async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    const url = e.currentTarget.href
    // Ouverte tout de suite, dans le geste de l'utilisateur, sinon le bloqueur de pop-up s'en mêle.
    const fenetre = window.open('', '_blank')
    const ok = await enregistrerMaintenant()
    if (!ok) { fenetre?.close(); return }
    if (fenetre) { fenetre.opener = null; fenetre.location.href = url }
    else window.location.href = url
  }, [enregistrerMaintenant])

  return { statut, enregistrerMaintenant, telecharger }
}

export function IndicateurEnregistrement({ statut, onReessayer }: { statut: StatutEnregistrement; onReessayer: () => void }) {
  if (statut === 'error') {
    return (
      <button type="button" onClick={onReessayer} className="text-[12px] font-semibold underline underline-offset-2" style={{ color: 'var(--cs-neg)' }} role="alert">
        Échec de l’enregistrement, réessayer
      </button>
    )
  }
  if (statut === 'pending' || statut === 'saving') {
    return <span className="text-[12px] font-semibold" style={{ color: 'var(--cs-mist)' }} aria-live="polite">Enregistrement…</span>
  }
  if (statut === 'saved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--cs-pos)' }} aria-live="polite">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
        Enregistré
      </span>
    )
  }
  return null
}
