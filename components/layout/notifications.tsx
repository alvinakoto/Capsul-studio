'use client'

import { createContext, useCallback, useContext, useEffect, useEffectEvent, useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { TriangleAlertIcon, XIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { extraitCommentaire } from '@/lib/data/mentions'
import { contenuNotification, lignesDeSuite } from '@/lib/data/notifications'
import { listerComptes } from '@/lib/supabase/charge'
import { compterMentions, compterNonLues, etatPlanification, incidentsRecents, lireNotification, type Incident } from '@/lib/supabase/notifications'
import { Nom } from '@/components/ui/nom'
import { NOTIFICATIONS } from './navigation'
import { useSuiviActif } from './suivi'
import { useUtilisateur } from './utilisateur'

// Notifications du compte connecté (v2, sprint 3, spécification section 6), lues une seule fois pour toute
// l'application (AppLayout) et partagées avec la pastille du menu (components/layout/attente.tsx), « Aujourd'hui » et la
// page Notifications. Abonnement Realtime aux notifications du compte (RLS : les siennes seulement) ; le compteur
// est relu à l'abonnement, au retour au premier plan, au retour du réseau et toutes les 5 minutes tant que
// l'onglet est visible (Safari coupe la connexion en arrière-plan). Un message bref s'affiche pour une mention ou des
// tâches confiées, avec le dossier et le début du message ou les tâches : de quoi savoir sans l'ouvrir. Admins : état des
// tâches planifiées, bandeau rouge pour un incident de moins de 24 h.
// Rien de tout cela tant que le suivi est éteint (SUIVI_ACTIF) ou le compte inactif.

interface EtatNotifications {
  /** Non lues ; null tant que le nombre n'est pas connu (suivi éteint, lecture en cours). */
  nonLues: number | null
  /** Mentions parmi elles : ce qui attend une réponse (« Aujourd'hui », pastille du menu). */
  mentions: number | null
  recompter: () => void
  /** Admins : incidents des tâches planifiées de moins de 24 heures. */
  incidents: Incident[]
}

const Contexte = createContext<EtatNotifications>({ nonLues: null, mentions: null, recompter: () => undefined, incidents: [] })

const CINQ_MINUTES = 5 * 60 * 1000
const DUREE_MESSAGE = 10_000
/** Notifications annoncées par un message bref. */
const ANNONCEES = ['mention', 'tache_attribuee', 'taches_etape']

interface MessageBref {
  titre: string
  dossier: string | null
  /** Début du message, date de la tâche ou liste des tâches. */
  suite: string[]
  lien: string
}

/** Ce que dit le message bref d'une notification ; null : retirée entre-temps. */
async function composerMessage(id: number): Promise<MessageBref | null> {
  const [n, comptes] = await Promise.all([lireNotification(id), listerComptes(createClient())])
  if (!n) return null
  const contenu = contenuNotification(n, (compte) => comptes.find((c) => c.id === compte)?.nom ?? null)
  const extrait = extraitCommentaire(n.contenu, comptes, 160)
  return { titre: contenu.titre, dossier: contenu.dossier, suite: extrait ? [`«\u00a0${extrait}\u00a0»`] : lignesDeSuite(contenu, 3), lien: n.lien }
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const suivi = useSuiviActif()
  const { id, actif, admin } = useUtilisateur()
  const ouvert = suivi && actif === true && !!id
  const [compte, setCompte] = useState<{ nonLues: number; mentions: number } | null>(null)
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [message, setMessage] = useState<MessageBref | null>(null)
  /** Sous la souris ou le clavier, le message attend qu'on ait fini de le lire. */
  const [tenu, setTenu] = useState(false)
  const instance = useId()

  const recompter = useCallback(() => {
    if (!ouvert) return
    Promise.all([compterNonLues(), compterMentions()]).then(([nonLues, mentions]) => setCompte({ nonLues, mentions })).catch(() => undefined)
  }, [ouvert])

  const relireTout = useEffectEvent(() => {
    recompter()
    if (ouvert && admin) etatPlanification().then((l) => setIncidents(incidentsRecents(l))).catch(() => undefined)
  })

  const surNouvelle = useEffectEvent((ligne: { id?: number; type?: string }) => {
    recompter()
    if (!ligne.id || !ANNONCEES.includes(ligne.type ?? '')) return
    composerMessage(ligne.id)
      .then((m) => { if (m) setMessage(m) })
      .catch((err) => {
        console.error('Lecture de la notification reçue échouée :', err)
        setMessage({ titre: 'Nouvelle notification', dossier: null, suite: [], lien: NOTIFICATIONS })
      })
  })

  useEffect(() => {
    if (!ouvert || !id) return
    const supabase = createClient()
    const filtre = `destinataire_id=eq.${id}`
    const canal = supabase
      .channel(`notifications:${id}:${instance}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: filtre },
        (p) => surNouvelle(p.new as { id?: number; type?: string }))
      // Lue depuis un autre onglet ou un autre appareil
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter: filtre },
        () => relireTout())
      .subscribe((statut) => {
        if (statut === 'SUBSCRIBED') relireTout()
      })
    const auPremierPlan = () => {
      if (document.visibilityState === 'visible') relireTout()
    }
    const enLigne = () => relireTout()
    // Première lecture tout de suite : la connexion temps réel peut tarder, ou ne jamais aboutir
    relireTout()
    const minuterie = window.setInterval(auPremierPlan, CINQ_MINUTES)
    document.addEventListener('visibilitychange', auPremierPlan)
    window.addEventListener('online', enLigne)
    return () => {
      window.clearInterval(minuterie)
      document.removeEventListener('visibilitychange', auPremierPlan)
      window.removeEventListener('online', enLigne)
      void supabase.removeChannel(canal)
    }
  }, [ouvert, id, instance])

  useEffect(() => {
    if (!message || tenu) return
    const minuterie = window.setTimeout(() => setMessage(null), DUREE_MESSAGE)
    return () => window.clearTimeout(minuterie)
  }, [message, tenu])

  const fermer = () => { setMessage(null); setTenu(false) }

  const valeur = useMemo<EtatNotifications>(() => ({
    nonLues: ouvert ? compte?.nonLues ?? null : null,
    mentions: ouvert ? compte?.mentions ?? null : null,
    recompter,
    incidents: ouvert && admin ? incidents : [],
  }), [ouvert, admin, compte, recompter, incidents])

  return (
    <Contexte.Provider value={valeur}>
      {children}
      {/* Annonce du compteur aux lecteurs d'écran */}
      <p className="sr-only" aria-live="polite">
        {valeur.nonLues ? `${valeur.nonLues} notification${valeur.nonLues > 1 ? 's' : ''} non lue${valeur.nonLues > 1 ? 's' : ''}` : ''}
      </p>
      {message && (
        <div
          role="status"
          onPointerEnter={() => setTenu(true)} onPointerLeave={() => setTenu(false)} onFocus={() => setTenu(true)} onBlur={() => setTenu(false)}
          className="fixed z-50 flex max-w-[420px] items-start gap-3 rounded-xl px-4 py-3 shadow-lg"
          style={{
            backgroundColor: 'var(--cs-navy)',
            color: '#fff',
            right: 16,
            left: 'calc(var(--cs-sidebar) + 16px)',
            bottom: 'calc(var(--cs-nav-bas) + var(--cs-clavier, 0px) + 12px)',
            marginLeft: 'auto',
          }}
        >
          <Link href={message.lien} onClick={fermer} className="group min-w-0 flex-1 text-[13.5px] leading-snug [overflow-wrap:anywhere]">
            <span className="block font-semibold group-hover:underline">{message.titre}</span>
            {message.dossier && <span className="mt-0.5 block text-[13px]" style={{ color: '#c9d7e6' }}><Nom>{message.dossier}</Nom></span>}
            {message.suite.map((t, i) => <span key={i} className={`block text-[13px] ${i === 0 ? 'mt-1' : ''}`}>{t}</span>)}
          </Link>
          <button type="button" onClick={fermer} aria-label="Fermer" className="cs-cible shrink-0 rounded-md p-1 hover:bg-white/10">
            <XIcon size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </Contexte.Provider>
  )
}

/** Notifications non lues, relecture du compteur et incidents (sous NotificationsProvider). */
export function useNotifications(): EtatNotifications {
  return useContext(Contexte)
}

/** Pastille du nombre de non lues (« 9+ » au-delà). */
export function Pastille({ nombre, className = '' }: { nombre: number | null; className?: string }) {
  if (!nombre) return null
  return (
    <span
      className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1 text-[12px] font-bold leading-[20px] ${className}`}
      style={{ backgroundColor: 'var(--cs-gold)', color: 'var(--cs-navy)' }}
      aria-hidden="true"
    >
      {nombre > 9 ? '9+' : nombre}
    </span>
  )
}

/** Bandeau rouge des admins : un incident des tâches planifiées a moins de 24 heures. */
export function BandeauIncidents() {
  const { incidents } = useNotifications()
  const [masque, setMasque] = useState<string | null>(null)
  const dernier = incidents[0]
  if (!dernier || masque === dernier.survenuLe + dernier.detail) return null
  return (
    <div role="alert" className="flex items-start gap-3 px-4 py-2.5 md:px-10" style={{ backgroundColor: '#FDECEC', color: '#8A1C1C', borderBottom: '1px solid #F5C2C2' }}>
      <TriangleAlertIcon size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-[13px] [overflow-wrap:anywhere]">
        <strong>Automatismes : {incidents.length} incident{incidents.length > 1 ? 's' : ''} depuis 24 h.</strong>{' '}
        {dernier.detail}{' '}
        <Link href="/notifications#planification" className="cs-cible font-semibold underline">Voir le détail</Link>
      </p>
      <button type="button" onClick={() => setMasque(dernier.survenuLe + dernier.detail)} aria-label="Masquer jusqu’au prochain incident" className="cs-cible shrink-0 rounded-md p-0.5 hover:bg-black/5">
        <XIcon size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
