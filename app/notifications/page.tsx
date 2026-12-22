'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCheckIcon, MailIcon } from 'lucide-react'
import { Alerte } from '@/components/clients/champs'
import { useNotifications } from '@/components/layout/notifications'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { horodatage } from '@/lib/data/activites'
import { PAGE_FIL, fusionnerPage } from '@/lib/data/fil'
import { dossierNotification, texteNotification } from '@/lib/data/notifications'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import {
  etatPlanification, listerNotifications, mailsReels, marquerLue, toutMarquerLu, type Incident, type Notification,
} from '@/lib/supabase/notifications'

// Page Notifications (v2, sprint 3, spécification section 6), derrière le drapeau SUIVI_ACTIF : les
// notifications du compte, de la plus récente à la plus ancienne. Ouvrir une notification la marque lue et mène à
// son lien (le commentaire dans le fil, l'opération). « Tout marquer comme lu ». Une notification partie aussi par
// mail le dit (« Mail simulé » hors de la production : la recette et les previews n'envoient aucun vrai mail).
// Admins : état des tâches planifiées sur 7 jours (le bandeau rouge y mène).

export default function NotificationsPage() {
  const router = useRouter()
  const { admin } = useUtilisateur()
  const { nonLues, recompter } = useNotifications()
  const [liste, setListe] = useState<Notification[] | null>(null)
  const [comptes, setComptes] = useState<Compte[]>([])
  const [complet, setComplet] = useState(true)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [incidents, setIncidents] = useState<Incident[] | null>(null)
  // Hors de la production, les mails sont simulés (la liste se lit après le premier rendu : pas d'écart avec le serveur)
  const [mailsSimules] = useState(() => typeof window !== 'undefined' && !mailsReels(window.location.hostname))

  const nomCompte = useCallback((id: string) => comptes.find((c) => c.id === id)?.nom ?? null, [comptes])

  // Première lecture, puis à chaque nouvelle notification ou lecture ailleurs (le compteur change)
  useEffect(() => {
    let annule = false
    listerNotifications()
      .then((page) => {
        if (annule) return
        setListe((l) => (l ? fusionnerPage(l, page) : page))
        setComplet((c) => (page.length < PAGE_FIL ? true : c && page.length < PAGE_FIL))
        setErreur(null)
      })
      .catch(() => { if (!annule) setErreur('Impossible de charger les notifications. Vérifiez la connexion, puis rechargez la page.') })
    return () => { annule = true }
  }, [nonLues])

  useEffect(() => {
    let annule = false
    chargerEquipe(createClient()).then((e) => { if (!annule) setComptes(e.comptes) }).catch(() => undefined)
    return () => { annule = true }
  }, [])

  useEffect(() => {
    if (!admin) return
    let annule = false
    etatPlanification().then((l) => { if (!annule) setIncidents(l) }).catch(() => { if (!annule) setIncidents(null) })
    return () => { annule = true }
  }, [admin])

  const ouvrir = async (n: Notification) => {
    if (!n.lueLe) {
      setListe((l) => l?.map((x) => (x.id === n.id ? { ...x, lueLe: new Date().toISOString() } : x)) ?? l)
      await marquerLue(n.id).catch(() => undefined)
      recompter()
    }
    router.push(n.lien)
  }

  const toutLire = async () => {
    setErreur(null)
    try {
      await toutMarquerLu()
      const maintenant = new Date().toISOString()
      setListe((l) => l?.map((x) => (x.lueLe ? x : { ...x, lueLe: maintenant })) ?? l)
      recompter()
    } catch {
      setErreur('Les notifications n’ont pas pu être marquées comme lues. Réessayez.')
    }
  }

  const suite = async () => {
    const dernier = liste?.[liste.length - 1]
    if (!dernier) return
    setChargement(true)
    try {
      const page = await listerNotifications({ creeLe: dernier.creeLe, id: dernier.id })
      setListe((l) => [...(l ?? []), ...page.filter((p) => !(l ?? []).some((x) => x.id === p.id))])
      setComplet(page.length < PAGE_FIL)
    } catch {
      setErreur('Impossible de charger la suite. Réessayez.')
    } finally {
      setChargement(false)
    }
  }

  const aLire = useMemo(() => (liste ?? []).some((n) => !n.lueLe), [liste])

  return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-8">
      <div className="flex items-end justify-between gap-5 flex-wrap">
        <div>
          <p className="cs-eyebrow">Capsul Studio</p>
          <h1 className="cs-h1 mt-1.5">Notifications</h1>
          {liste && (
            <p className="text-[13.5px] mt-1" style={{ color: 'var(--cs-mist)' }}>
              {nonLues ? `${nonLues} non lue${nonLues > 1 ? 's' : ''}` : 'Tout est lu'}
            </p>
          )}
        </div>
        <button type="button" onClick={() => void toutLire()} disabled={!aLire} className="cs-btn">
          <CheckCheckIcon size={16} aria-hidden="true" />
          Tout marquer comme lu
        </button>
      </div>

      {erreur && <Alerte ton="erreur" className="mt-5">{erreur}</Alerte>}

      <div className="mt-6">
        {!liste ? (
          <div className="space-y-2" aria-hidden="true">
            {[64, 64, 64].map((h, i) => <div key={i} className="rounded-xl animate-pulse" style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />)}
          </div>
        ) : liste.length === 0 ? (
          <p className="cs-hint">
            Aucune notification. Vous serez prévenu quand quelqu’un vous mentionne, commente une opération où vous intervenez,
            change l’étape de l’une des vôtres ou la rejoint.
          </p>
        ) : (
          <ul className="cs-card divide-y" style={{ borderColor: 'var(--cs-line)' }}>
            {liste.map((n) => {
              const dossier = dossierNotification(n)
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void ouvrir(n)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--cs-ivory)]"
                    style={{ borderColor: 'var(--cs-line)' }}
                  >
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: n.lueLe ? 'transparent' : 'var(--cs-gold)' }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[13.5px] leading-snug [overflow-wrap:anywhere] ${n.lueLe ? 'font-medium' : 'font-bold'}`} style={{ color: 'var(--cs-ink)' }}>
                        {texteNotification(n, nomCompte)}
                        {!n.lueLe && <span className="sr-only"> (non lue)</span>}
                      </span>
                      {dossier && <span className="block text-[12.5px] [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{dossier}</span>}
                      {n.extrait && <span className="mt-0.5 block text-[12.5px] [overflow-wrap:anywhere]" style={{ color: 'var(--cs-mist)' }}>« {n.extrait} »</span>}
                      <span className="cs-hint mt-0.5 flex flex-wrap items-center gap-x-2">
                        <time dateTime={n.creeLe}>{horodatage(n.creeLe)}</time>
                        {n.emailEnvoyeLe && (
                          <span className="inline-flex items-center gap-1">
                            <MailIcon size={12} aria-hidden="true" />
                            {mailsSimules ? 'Mail simulé (recette)' : 'Envoyé par mail'}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {liste && !complet && (
          <button type="button" onClick={suite} disabled={chargement} className="cs-btn mt-4">
            {chargement ? 'Chargement…' : 'Voir les plus anciennes'}
          </button>
        )}
      </div>

      {admin && (
        <section id="planification" className="mt-10 scroll-mt-6" aria-labelledby="titre-planification">
          <h2 id="titre-planification" className="cs-h3">Tâches planifiées</h2>
          <p className="cs-hint mt-1">Mails rapides, contrôle et ménage de la base : incidents des 7 derniers jours (admins).</p>
          {incidents === null ? (
            <p className="cs-hint mt-3">État indisponible.</p>
          ) : incidents.length === 0 ? (
            <p className="mt-3 text-[13.5px]" style={{ color: 'var(--cs-ink)' }}>Aucun incident sur 7 jours.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {incidents.map((i, k) => (
                <li key={k} className="rounded-lg px-3 py-2 text-[13px] [overflow-wrap:anywhere]" style={{ backgroundColor: '#FDECEC', color: '#8A1C1C' }}>
                  <time dateTime={i.survenuLe} className="font-semibold">{horodatage(i.survenuLe)}</time> · {i.detail}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
