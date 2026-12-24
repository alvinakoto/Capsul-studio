'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Mentions from '@/components/aujourdhui/Mentions'
import { ATraiter, Echeances, ListeDates, RienASignaler, SectionJour } from '@/components/aujourdhui/sections'
import { Alerte } from '@/components/clients/champs'
import { useAttente } from '@/components/layout/attente'
import { NOTIFICATIONS } from '@/components/layout/navigation'
import { useNotifications } from '@/components/layout/notifications'
import { BoutonCompte } from '@/components/layout/PanneauCompte'
import { LoupeRechercher } from '@/components/layout/recherche'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { LARGEUR_FICHE } from '@/components/suivi/fiche'
import { MesTaches, TachesEquipe } from '@/components/taches/TachesJour'
import { MessageFlottant } from '@/components/ui/message'
import { JOURS_A_VENIR, dossiersDuJour, jourDeLaSemaine } from '@/lib/data/aujourdhui'
import { situationEtape } from '@/lib/data/ficheOperation'
import { nomMention } from '@/lib/data/mentions'
import type { TacheDossier } from '@/lib/data/taches'
import { parmi, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useDefilementGarde } from '@/lib/hooks/defilementGarde'
import { useJour } from '@/lib/hooks/jour'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { chargerEquipe, peutEtreCharge, type Compte } from '@/lib/supabase/charge'
import { createClient } from '@/lib/supabase/client'
import { compterClientsATraiter } from '@/lib/supabase/clients'
import { listerMentionsNonLues, marquerLue, type Notification } from '@/lib/supabase/notifications'
import { dateDeLaLigne } from '@/lib/supabase/operations'
import { listerTachesAFaire, surTachesModifiees } from '@/lib/supabase/taches'

// « Aujourd'hui » (spécification v2, section 9, écran 1), page d'arrivée de Studio, derrière le drapeau SUIVI_ACTIF.
// Les mentions qui attendent une réponse, mes tâches (sprint 4), les échéances des dossiers, dépassées puis dans les 15
// jours, et les dates que personne n'a saisies. Chacun voit les dossiers où il intervient (la déco et le responsable
// travaux, ce qui les regarde). Admins : « Toute l'équipe », avec les tâches par personne, les clients sans chargé et à
// compléter. Règles : lib/data/aujourdhui.ts et lib/data/taches.ts. Dossiers, tâches et pastille du menu :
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
  const [tachesEquipe, setTachesEquipe] = useState<TacheDossier[] | null>(null)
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

  // Tâches de toute l'équipe : relues après chaque écriture d'une tâche, et avec les dossiers (attente.tsx)
  useEffect(() => {
    if (vue !== 'equipe') return
    let annule = false
    const lire = () => {
      listerTachesAFaire(null)
        .then((l) => { if (!annule) setTachesEquipe(l) })
        .catch((err) => { console.error('Lecture des tâches de l’équipe échouée :', err); if (!annule) setErreur(true) })
    }
    lire()
    const desabonner = surTachesModifiees(lire)
    return () => { annule = true; desabonner() }
  }, [vue, essai, dossiers])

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
    () => (dossiers && jour ? dossiersDuJour(dossiers.operations, vue === 'equipe' ? null : dossiers.roles, jour) : null),
    [dossiers, jour, vue],
  )
  const enCharge = !!dossiers && (vue === 'equipe' || dossiers.operations.some((o) => dossiers.roles.has(o.id)))
  const pret = !!liste && !!comptes && !!mentions && (vue === 'moi' || !!tachesEquipe)
  const aPreparer = useMemo(() => (liste?.aPreparer ?? []).map((o) => ({
    operationId: o.id, adresse: o.adresse, situation: situationEtape(o, (cle) => dateDeLaLigne(o, cle)), chargeId: o.chargeId,
  })), [liste])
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

            {vue === 'equipe'
              ? <TachesEquipe taches={tachesEquipe!} aPreparer={parReferent(aPreparer, comptes)} jour={jour!} moi={moi} comptes={comptes} />
              : <MesTaches taches={dossiers!.taches} aPreparer={aPreparer} onPrepare={relire} jour={jour!} moi={moi} comptes={comptes} />}
          </div>

          {enCharge ? (
            <div className="min-w-0 space-y-7">
              <SectionJour id="echeances" titre="Échéances" nombre={liste.retard.length + liste.venir.length}>
                {liste.retard.length + liste.venir.length > 0
                  ? <Echeances retard={liste.retard} venir={liste.venir} comptes={comptes} moi={id} />
                  : <RienASignaler bien>Rien en retard, et aucune échéance dans les {JOURS_A_VENIR} jours{liste.dates.length > 0 ? ', parmi les dates saisies' : ''}.</RienASignaler>}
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
          ) : (
            <SectionJour id="echeances" titre="Échéances">
              <RienASignaler>Vous n’intervenez sur aucune opération en cours. <Link href="/operations" className="cs-link">Voir les opérations</Link></RienASignaler>
            </SectionJour>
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

/** Dossiers sans liste, par référent, du plus grand nombre au plus petit : « Lucas 7, Quentin 6 ». */
function parReferent(dossiers: { chargeId: string | null }[], comptes: Compte[]): { nom: string; nombre: number }[] {
  const nombres = new Map<string, number>()
  for (const d of dossiers) {
    const c = comptes.find((x) => x.id === d.chargeId)
    const nom = c ? nomMention(c, comptes) : 'sans référent'
    nombres.set(nom, (nombres.get(nom) ?? 0) + 1)
  }
  return [...nombres].map(([nom, nombre]) => ({ nom, nombre })).sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom, 'fr'))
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
