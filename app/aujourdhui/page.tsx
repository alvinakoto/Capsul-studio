'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Mentions from '@/components/aujourdhui/Mentions'
import { ATraiter, ListeDates, ListeEcheances, RienASignaler, SectionJour } from '@/components/aujourdhui/sections'
import { Alerte } from '@/components/clients/champs'
import { useAttente } from '@/components/layout/attente'
import { NOTIFICATIONS } from '@/components/layout/navigation'
import { useNotifications } from '@/components/layout/notifications'
import { BoutonCompte } from '@/components/layout/PanneauCompte'
import { LoupeRechercher } from '@/components/layout/recherche'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { LARGEUR_FICHE } from '@/components/suivi/fiche'
import { MessageFlottant } from '@/components/ui/message'
import { JOURS_A_VENIR, dossiersDuJour, jourDeLaSemaine } from '@/lib/data/aujourdhui'
import { parmi, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'
import { useJour } from '@/lib/hooks/jour'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { chargerEquipe, peutEtreCharge, type Compte } from '@/lib/supabase/charge'
import { createClient } from '@/lib/supabase/client'
import { compterClientsATraiter } from '@/lib/supabase/clients'
import { listerMentionsNonLues, marquerLue, type Notification } from '@/lib/supabase/notifications'

// « Aujourd'hui » (spécification v2, section 9, écran 1), page d'arrivée de Studio, derrière le drapeau SUIVI_ACTIF.
// Version légère, avant les tâches du sprint 4 (lot 3 de la reprise de l'interface, décembre 2026) : les mentions qui
// attendent une réponse, les dossiers en retard, ceux des 15 jours qui viennent, et les dates que personne n'a saisies.
// Chacun voit les dossiers où il intervient (la déco et le responsable travaux, ce qui les regarde). Admins : « Toute
// l'équipe », avec les clients sans chargé et à compléter. Règles : lib/data/aujourdhui.ts. Dossiers et pastille du menu :
// components/layout/attente.tsx.

type Vue = 'moi' | 'equipe'
const validerVue = parmi<Vue>(['moi', 'equipe'])

export default function AujourdhuiPage() {
  useTitrePage('Aujourd’hui')
  const jour = useJour()
  const { id, nom, admin } = useUtilisateur()
  const { nonLues, recompter } = useNotifications()
  const { dossiers, erreur: erreurDossiers, relire } = useAttente()
  const [comptes, setComptes] = useState<Compte[] | null>(null)
  const [mentions, setMentions] = useState<Notification[] | null>(null)
  const [clients, setClients] = useState<{ sansCharge: number; aCompleter: number } | null>(null)
  const [erreur, setErreur] = useState(false)
  const [essai, setEssai] = useState(0)
  const [message, setMessage] = useState<{ texte: string; lien: string } | null>(null)
  const [vueGardee, setVue] = useEtatGarde<Vue | null>('capsul.pref.aujourdhui-vue', null, { valider: validerVue })

  // Un admin qui ne suit pas de dossier (gestion) arrive sur l'équipe ; les autres sur les leurs
  const moi = comptes?.find((c) => c.id === id) ?? null
  const vue: Vue = !admin ? 'moi' : vueGardee ?? (moi && !peutEtreCharge(moi) ? 'equipe' : 'moi')

  // Mentions relues à chaque notification reçue ou lue ailleurs (le compteur change)
  useEffect(() => {
    let annule = false
    listerMentionsNonLues()
      .then((l) => { if (!annule) { setMentions(l); setErreur(false) } })
      .catch((err) => { console.error('Lecture des mentions échouée :', err); if (!annule) setErreur(true) })
    return () => { annule = true }
  }, [nonLues, essai])

  useEffect(() => {
    let annule = false
    chargerEquipe(createClient())
      .then((e) => { if (!annule) setComptes(e.comptes) })
      .catch((err) => { console.error('Lecture de l’équipe échouée :', err); if (!annule) setErreur(true) })
    return () => { annule = true }
  }, [essai])

  // De retour sur la page : les dossiers ont pu changer depuis leur dernière lecture (à l'ouverture, elle est en cours)
  const [dejaLus] = useState(() => dossiers !== null)
  useEffect(() => { if (dejaLus) relire() }, [dejaLus, relire])

  useEffect(() => {
    if (vue !== 'equipe') return
    let annule = false
    compterClientsATraiter()
      .then((c) => { if (!annule) setClients(c) })
      .catch((err) => console.error('Lecture des clients à traiter échouée :', err))
    return () => { annule = true }
  }, [vue, essai])

  useEffect(() => {
    if (!message) return
    const minuterie = setTimeout(() => setMessage(null), 7000)
    return () => clearTimeout(minuterie)
  }, [message])

  const onLue = useCallback((n: Notification, reponse: boolean) => {
    setMentions((l) => l && l.filter((x) => x.id !== n.id))
    if (reponse) setMessage({ texte: 'Réponse publiée dans le fil du dossier.', lien: n.lien })
    marquerLue(n.id).catch((err) => console.error('Notification non marquée comme lue :', err)).finally(recompter)
    // La ligne disparaît avec le bouton qui avait le focus : il passe au titre de la section
    document.getElementById('jour-attend')?.focus({ preventScroll: true })
  }, [recompter])

  const liste = useMemo(
    () => dossiers && jour && dossiersDuJour(dossiers.operations, vue === 'equipe' ? null : dossiers.roles, jour),
    [dossiers, jour, vue],
  )
  const enCharge = !!dossiers && (vue === 'equipe' || dossiers.operations.some((o) => dossiers.roles.has(o.id)))
  const pret = !!liste && !!comptes && !!mentions
  // La section « Clients » arrive après les autres : la page a sa hauteur quand elle est là
  useDefilementGarde('aujourdhui', pret && (vue === 'moi' || !!clients))
  const autres = mentions && nonLues !== null ? Math.max(0, nonLues - mentions.length) : 0
  const prenom = nom?.trim().split(/\s+/)[0]

  const bascule = admin && (
    <div className="cs-seg max-sm:w-full max-sm:[&>button]:flex-1" role="group" aria-label="Dossiers affichés">
      <button type="button" aria-pressed={vue === 'moi'} onClick={() => setVue('moi')} className="!px-3.5">Mes dossiers</button>
      <button type="button" aria-pressed={vue === 'equipe'} onClick={() => setVue('equipe')} className="!px-3.5">Toute l’équipe</button>
    </div>
  )

  return (
    <div className={`${LARGEUR_FICHE} pb-16 pt-5 sm:pt-8`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="cs-h1 [overflow-wrap:anywhere]">Bonjour{prenom && ` ${prenom}`}</h1>
          <p className="cs-sub mt-0.5 min-h-5">{jour && jourDeLaSemaine(jour)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1 lg:hidden">
          <LoupeRechercher />
          <BoutonCompte />
        </div>
        {bascule && <div className="hidden lg:block">{bascule}</div>}
      </header>
      {bascule && <div className="mt-4 lg:hidden">{bascule}</div>}

      {(erreur || erreurDossiers) && (
        <Alerte ton="erreur" className="mt-5">
          Impossible de tout charger. Vérifiez la connexion.{' '}
          <button type="button" className="cs-link" onClick={() => { setErreur(false); setEssai((n) => n + 1); relire() }}>Réessayer</button>
        </Alerte>
      )}

      {!pret ? !(erreur || erreurDossiers) && <Squelette /> : (
        <div className="mt-6 grid gap-x-6 gap-y-7 fiche:grid-cols-2 fiche:items-start">
          <div className="min-w-0 space-y-7">
            <SectionJour
              id="attend" titre="On vous attend" nombre={mentions.length}
              action={(
                <Link href={NOTIFICATIONS} className="cs-link cs-cible shrink-0 text-[13px]">
                  {autres > 0 ? `${autres} autre${autres > 1 ? 's' : ''} notification${autres > 1 ? 's' : ''}` : 'Notifications'}
                </Link>
              )}
            >
              {mentions.length > 0
                ? <Mentions mentions={mentions} comptes={comptes} moi={id} onLue={onLue} />
                : <RienASignaler bien>Personne n’attend de réponse de vous.</RienASignaler>}
            </SectionJour>

            <SectionJour id="retard" titre="En retard" nombre={liste.retard.length} alerte>
              {!enCharge
                ? <RienASignaler>Vous n’intervenez sur aucune opération en cours. <Link href="/operations" className="cs-link">Voir les opérations</Link></RienASignaler>
                : liste.retard.length > 0
                  ? <ListeEcheances operations={liste.retard} comptes={comptes} moi={id} />
                  : <RienASignaler bien>Rien en retard.</RienASignaler>}
            </SectionJour>
          </div>

          {enCharge && (
            <div className="min-w-0 space-y-7">
              <SectionJour id="venir" titre={`Dans les ${JOURS_A_VENIR} jours`} nombre={liste.venir.length}>
                {liste.venir.length > 0
                  ? <ListeEcheances operations={liste.venir} comptes={comptes} moi={id} />
                  : <RienASignaler>Aucune échéance d’ici là{liste.dates.length > 0 ? ', parmi les dates saisies' : ''}.</RienASignaler>}
              </SectionJour>
              {liste.dates.length > 0 && (
                <SectionJour id="dates" titre="Dates à compléter" nombre={liste.dates.length}>
                  <ListeDates operations={liste.dates} toutes={dossiers!.operations} />
                </SectionJour>
              )}
              {vue === 'equipe' && clients && clients.sansCharge + clients.aCompleter > 0 && (
                <SectionJour id="clients" titre="Clients">
                  <ATraiter {...clients} />
                </SectionJour>
              )}
            </div>
          )}
        </div>
      )}

      {message && (
        <MessageFlottant
          texte={message.texte}
          action={<Link href={message.lien.replace(/\?.*$/, '')} className="font-semibold underline underline-offset-2">Voir</Link>}
        />
      )}
    </div>
  )
}

function Squelette() {
  const bloc = (h: number, i: number) => <div key={i} className="animate-pulse rounded-xl" style={{ height: h, backgroundColor: 'var(--cs-stone)' }} />
  return (
    <div className="mt-6 grid gap-6 fiche:grid-cols-2" aria-hidden="true">
      <div className="space-y-6">{[180, 160].map(bloc)}</div>
      <div className="space-y-6 max-fiche:hidden">{[220, 200].map(bloc)}</div>
    </div>
  )
}
