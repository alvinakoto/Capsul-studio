'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCheckIcon, MailIcon } from 'lucide-react'
import { Alerte } from '@/components/clients/champs'
import { useNotifications } from '@/components/layout/notifications'
import ApercuMatin from '@/components/notifications/ApercuMatin'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { AUJOURDHUI } from '@/components/layout/navigation'
import { LienRetour } from '@/components/layout/retour'
import { Nombre } from '@/components/ui/filtres'
import { Quand } from '@/components/ui/quand'
import { parmi, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { horodatage } from '@/lib/data/activites'
import { PAGE_FIL, fusionnerPage } from '@/lib/data/fil'
import { extraitCommentaire } from '@/lib/data/mentions'
import { dossierNotification, texteNotification } from '@/lib/data/notifications'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { mailsNonPartis, type MailNonParti } from '@/lib/supabase/mails'
import {
  etatPlanification, listerMentionsNonLues, listerNotifications, mailsReels, marquerLue, toutMarquerLu, type Incident,
  type Notification,
} from '@/lib/supabase/notifications'
import { Nom } from '@/components/ui/nom'

// Page Notifications (v2, sprint 3, spécification section 6), derrière le drapeau SUIVI_ACTIF. En tête, « On vous
// attend » : les mentions pas encore lues, même anciennes. Puis les autres notifications du compte, de la plus récente
// à la plus ancienne, toutes ou les non lues. Ouvrir une notification la marque lue et mène à son lien (le commentaire
// dans le fil, l'opération). « Tout marquer comme lu ». Une notification partie aussi par mail le dit (« Mail simulé »
// hors de la production : la recette et les previews n'envoient aucun vrai mail). Admins : état des tâches planifiées
// et mails à des clients qui ne sont pas partis, sur 7 jours (le bandeau rouge et le mail du lundi y mènent).

type Vue = 'toutes' | 'non_lues'
const VUES: { id: Vue; libelle: string }[] = [{ id: 'toutes', libelle: 'Toutes' }, { id: 'non_lues', libelle: 'Non lues' }]
const validerVue = parmi(['toutes', 'non_lues'] as const)

export default function NotificationsPage() {
  useTitrePage('Notifications')
  const router = useRouter()
  const { admin } = useUtilisateur()
  const { nonLues, recompter } = useNotifications()
  const [vue, setVue] = useEtatGarde<Vue>('capsul.notifications.vue', 'toutes', { portee: 'onglet', valider: validerVue })
  // Liste lue pour une vue ; en changeant de vue, elle est filtrée ici en attendant la nouvelle lecture
  const [lue, setLue] = useState<{ vue: Vue; liste: Notification[]; complet: boolean } | null>(null)
  const [mentions, setMentions] = useState<Notification[]>([])
  const [comptes, setComptes] = useState<Compte[] | null>(null)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [incidents, setIncidents] = useState<Incident[] | null>(null)
  const [nonPartis, setNonPartis] = useState<MailNonParti[]>([])
  // Hors de la production, les mails sont simulés (la liste se lit après le premier rendu : pas d'écart avec le serveur)
  const [mailsSimules] = useState(() => typeof window !== 'undefined' && !mailsReels(window.location.hostname))

  // Première lecture, puis à chaque changement de vue, nouvelle notification ou lecture ailleurs (le compteur change)
  useEffect(() => {
    let annule = false
    Promise.all([listerNotifications(vue === 'non_lues'), listerMentionsNonLues()])
      .then(([page, attendues]) => {
        if (annule) return
        setLue((l) => (l && l.vue === vue
          ? { vue, liste: fusionnerPage(l.liste, page), complet: page.length < PAGE_FIL || l.complet }
          : { vue, liste: page, complet: page.length < PAGE_FIL }))
        setMentions(attendues)
        setErreur(null)
      })
      .catch(() => { if (!annule) setErreur('Impossible de charger les notifications. Vérifiez la connexion, puis rechargez la page.') })
    return () => { annule = true }
  }, [nonLues, vue])

  useEffect(() => {
    let annule = false
    chargerEquipe(createClient())
      .then((e) => { if (!annule) setComptes(e.comptes) })
      .catch(() => { if (!annule) setComptes([]) })
    return () => { annule = true }
  }, [])

  useEffect(() => {
    if (!admin) return
    let annule = false
    etatPlanification().then((l) => { if (!annule) setIncidents(l) }).catch(() => { if (!annule) setIncidents(null) })
    mailsNonPartis().then((l) => { if (!annule) setNonPartis(l) }).catch((err) => console.error('Lecture des mails non partis échouée :', err))
    return () => { annule = true }
  }, [admin])

  /** Marque des lignes comme lues à l'écran, sans attendre la relecture. */
  const lireLocalement = useCallback((concernee: (n: Notification) => boolean) => {
    const maintenant = new Date().toISOString()
    const passer = (l: Notification[]) => l.map((n) => (!n.lueLe && concernee(n) ? { ...n, lueLe: maintenant } : n))
    setLue((l) => l && { ...l, liste: passer(l.liste) })
    setMentions(passer)
  }, [])

  const ouvrir = async (n: Notification) => {
    if (!n.lueLe) {
      lireLocalement((x) => x.id === n.id)
      await marquerLue(n.id).catch(() => undefined)
      recompter()
    }
    router.push(n.lien)
  }

  const toutLire = async () => {
    setErreur(null)
    try {
      await toutMarquerLu()
      lireLocalement(() => true)
      recompter()
    } catch {
      setErreur('Les notifications n’ont pas pu être marquées comme lues. Réessayez.')
    }
  }

  const suite = async () => {
    const dernier = lue?.liste[lue.liste.length - 1]
    if (!dernier) return
    setChargement(true)
    try {
      const page = await listerNotifications(vue === 'non_lues', { creeLe: dernier.creeLe, id: dernier.id })
      setLue((l) => l && l.vue === vue
        ? { ...l, liste: [...l.liste, ...page.filter((p) => !l.liste.some((x) => x.id === p.id))], complet: page.length < PAGE_FIL }
        : l)
    } catch {
      setErreur('Impossible de charger la suite. Réessayez.')
    } finally {
      setChargement(false)
    }
  }

  const attendues = useMemo(() => mentions.filter((n) => !n.lueLe), [mentions])
  const autres = useMemo(() => {
    const enTete = new Set(attendues.map((n) => n.id))
    return (lue?.liste ?? []).filter((n) => !enTete.has(n.id) && (vue === 'toutes' || !n.lueLe))
  }, [lue, attendues, vue])
  const resteALire = !!nonLues || attendues.length > 0 || autres.some((n) => !n.lueLe)
  const pret = lue !== null && comptes !== null

  const lignes = (liste: Notification[]) => (
    <ul className="cs-card divide-y divide-[var(--cs-line-soft)] overflow-hidden">
      {liste.map((n) => (
        <LigneNotification key={n.id} n={n} comptes={comptes ?? []} mailsSimules={mailsSimules} onOuvrir={() => void ouvrir(n)} />
      ))}
    </ul>
  )

  return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-6 lg:py-8">
      <LienRetour href={AUJOURDHUI} libelle="Aujourd’hui" />
      <h1 className="cs-h1">Notifications</h1>
      <div className="mt-4 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="cs-seg" role="group" aria-label="Notifications affichées">
          {VUES.map((v) => (
            <button key={v.id} type="button" aria-pressed={vue === v.id} onClick={() => setVue(v.id)} className="!px-3">
              {v.libelle}{v.id === 'non_lues' && !!nonLues && <> <Nombre n={nonLues} /></>}
            </button>
          ))}
        </div>
        {resteALire && (
          <button type="button" onClick={() => void toutLire()} className="cs-link cs-cible inline-flex items-center gap-1.5 text-[13px]">
            <CheckCheckIcon size={15} aria-hidden="true" />
            <span className="sm:hidden">Tout marquer lu</span>
            <span className="hidden sm:inline">Tout marquer comme lu</span>
          </button>
        )}
      </div>

      {erreur && <Alerte ton="erreur" className="mt-5">{erreur}</Alerte>}

      <div className="mt-5">
        {!pret ? (
          !erreur && (
            <div className="space-y-2" aria-hidden="true">
              {[64, 64, 64].map((h, i) => <div key={i} className="rounded-xl animate-pulse" style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />)}
            </div>
          )
        ) : (
          <>
            {attendues.length > 0 && (
              <section aria-labelledby="titre-attendues" className="mb-7">
                <h2 id="titre-attendues" className="cs-h3 mb-2">On vous attend</h2>
                {lignes(attendues)}
              </section>
            )}
            {autres.length > 0 ? (
              <section aria-labelledby={attendues.length > 0 ? 'titre-autres' : undefined}>
                {attendues.length > 0 && <h2 id="titre-autres" className="cs-h3 mb-2">Autres notifications</h2>}
                {lignes(autres)}
              </section>
            ) : attendues.length === 0 && (vue === 'non_lues' ? (
              <p className="cs-hint">
                Tout est lu.{' '}
                <button type="button" onClick={() => setVue('toutes')} className="cs-link cs-cible">Voir toutes les notifications</button>
              </p>
            ) : (
              <p className="cs-hint">
                Aucune notification. Elles arrivent ici quand quelqu’un vous mentionne, vous confie une tâche, commente
                une opération où vous intervenez, change l’étape de l’une des vôtres ou la rejoint.
              </p>
            ))}
          </>
        )}
        {pret && lue.vue === vue && !lue.complet && (
          <button type="button" onClick={suite} disabled={chargement} className="cs-btn mt-4">
            {chargement ? 'Chargement…' : 'Voir les plus anciennes'}
          </button>
        )}
      </div>

      {pret && <ApercuMatin mailsSimules={mailsSimules} />}

      {admin && (
        <section id="planification" className="mt-10 scroll-mt-6" aria-labelledby="titre-planification">
          <h2 id="titre-planification" className="cs-h3">Automatismes</h2>
          <p className="cs-hint mt-1">Rappels, mails, contrôle et ménage de la base : incidents des 7 derniers jours (admins).</p>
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
          {nonPartis.length > 0 && (
            <>
              <h3 className="mt-5 text-[13.5px] font-semibold" style={{ color: 'var(--cs-navy)' }}>Mails à des clients qui ne sont pas partis</h3>
              <ul className="mt-2 space-y-2">
                {nonPartis.map((m) => (
                  <li key={m.id} className="rounded-lg px-3 py-2 text-[13px] [overflow-wrap:anywhere]" style={{ backgroundColor: 'var(--cs-neg-wash)', color: 'var(--cs-neg)' }}>
                    <time dateTime={m.creeLe} className="font-semibold">{horodatage(m.creeLe)}</time> · <Link href={m.lien} className="font-semibold underline underline-offset-2">{m.client}</Link>, écrit par {(comptes ?? []).find((c) => c.id === m.auteurId)?.nom ?? 'un ancien compte'} : {m.raison}.
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  )
}

/** Une notification : qui a fait quoi, le dossier, le début du message, quand. Non lue : en gras, avec un point or. */
function LigneNotification({ n, comptes, mailsSimules, onOuvrir }: {
  n: Notification
  comptes: Compte[]
  mailsSimules: boolean
  onOuvrir: () => void
}) {
  const dossier = dossierNotification(n)
  const extrait = extraitCommentaire(n.contenu, comptes)
  return (
    <li>
      <button type="button" onClick={onOuvrir} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-offset-[-2px]">
        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: n.lueLe ? 'transparent' : 'var(--cs-gold)' }} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className={`block text-[14px] leading-snug [overflow-wrap:anywhere] ${n.lueLe ? 'font-medium' : 'font-bold'}`} style={{ color: 'var(--cs-ink)' }}>
            {texteNotification(n, (id) => comptes.find((c) => c.id === id)?.nom ?? null)}
            {!n.lueLe && <span className="sr-only"> (non lue)</span>}
          </span>
          {dossier && <span className="block text-[13px] [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}><Nom>{dossier}</Nom></span>}
          {extrait && <span className="mt-0.5 block text-[13px] [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>« {extrait} »</span>}
          <span className="cs-hint mt-0.5 flex flex-wrap items-center gap-x-2">
            <Quand iso={n.creeLe} />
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
}
