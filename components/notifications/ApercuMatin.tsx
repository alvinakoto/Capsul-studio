'use client'

import { useEffect, useState } from 'react'
import { Alerte } from '@/components/clients/champs'
import { useAttente } from '@/components/layout/attente'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import type { Mail } from '@/lib/data/mail'
import { composerMatin, estLundi, mailDuMatin, type DonneesEquipe } from '@/lib/data/mailDuMatin'
import { listerComptes } from '@/lib/supabase/charge'
import { createClient } from '@/lib/supabase/client'
import { lirePointDeLaSemaine, monMailDuMatin } from '@/lib/supabase/matin'
import { listerTachesAFaire } from '@/lib/supabase/taches'
import { aujourdhuiParis, heure } from '@/lib/utils/dates'

// « Mail du matin », en bas de la page Notifications (v2, sprint 4) : s'il est parti aujourd'hui, et ce qu'il dirait
// maintenant. Même contenu que l'envoi (lib/data/mailDuMatin.ts), sur les données que lit déjà la pastille du menu.

export default function ApercuMatin({ mailsSimules }: { mailsSimules: boolean }) {
  const [passe, setPasse] = useState<{ le: string; vide: boolean } | null>(null)
  const [ouvert, setOuvert] = useState(false)
  useEffect(() => {
    let annule = false
    monMailDuMatin().then((m) => { if (!annule) setPasse(m) }).catch(() => undefined)
    return () => { annule = true }
  }, [])

  return (
    <section className="mt-10" aria-labelledby="titre-matin">
      <h2 id="titre-matin" className="cs-h3">Mail du matin</h2>
      <p className="cs-hint mt-1">Du lundi au vendredi à 7 h 30 : vos tâches en retard et du jour, et vos échéances. Rien ne part quand il n’y a rien à dire.</p>
      {passe && (
        <p className="mt-2 text-[13.5px]" style={{ color: 'var(--cs-ink)' }}>
          {passe.vide ? 'Rien à vous dire ce matin : aucun mail n’est parti.' : `${mailsSimules ? 'Simulé' : 'Parti'} ce matin à ${heure(new Date(passe.le))}${mailsSimules ? ' : la recette n’envoie aucun vrai mail.' : '.'}`}
        </p>
      )}
      <button type="button" aria-haspopup="dialog" className="cs-btn mt-3" onClick={() => setOuvert(true)}>Voir celui d’aujourd’hui</button>
      <Feuille open={ouvert} onOpenChange={setOuvert}>{ouvert && <Apercu />}</Feuille>
    </section>
  )
}

function Apercu() {
  const { nom, admin } = useUtilisateur()
  const { dossiers } = useAttente()
  const [equipe, setEquipe] = useState<DonneesEquipe | null>(null)
  const [erreur, setErreur] = useState(false)
  const [hauteur, setHauteur] = useState(420)
  const jour = aujourdhuiParis()

  useEffect(() => {
    if (!admin) return
    let annule = false
    Promise.all([listerTachesAFaire(null), listerComptes(createClient()), estLundi(jour) ? lirePointDeLaSemaine() : null])
      .then(([taches, comptes, semaine]) => {
        if (annule) return
        const actif = (id: string | null) => comptes.some((c) => c.id === id && c.actif)
        setEquipe({ aAttribuer: taches.filter((t) => !actif(t.assigneId)).length, nomCompte: (id) => comptes.find((c) => c.id === id)?.nom ?? null, semaine })
      })
      .catch(() => { if (!annule) setErreur(true) })
    return () => { annule = true }
  }, [admin, jour])

  const pret = dossiers && (!admin || equipe)
  const contenu = pret ? composerMatin({ jour, ...dossiers, equipe }) : null
  const mail: Mail | null = contenu && mailDuMatin(contenu, nom, window.location.origin)
  return (
    <FeuilleContenu titre={mail?.objet ?? 'Mail du matin'} description={mail ? 'Tel qu’il partirait maintenant.' : undefined}>
      {erreur ? <Alerte ton="erreur">Impossible de lire les dossiers de l’équipe. Vérifiez la connexion.</Alerte>
        : !pret ? <div className="h-40 animate-pulse rounded-xl" style={{ backgroundColor: 'var(--cs-stone)' }} aria-hidden="true" />
          : !mail ? <p className="pb-2 text-[14px]" style={{ color: 'var(--cs-ink)' }}>Rien à vous dire aujourd’hui : aucun mail ne partirait.</p>
            : (
              // Sans script (sandbox) ; les liens s'ouvrent dans un nouvel onglet
              <iframe
                title="Aperçu du mail" srcDoc={mail.html.replace('<head>', '<head><base target="_blank">')} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                className="block w-full rounded-xl border border-[var(--cs-line)]" style={{ height: hauteur }}
                onLoad={(e) => { const h = e.currentTarget.contentDocument?.documentElement.scrollHeight; if (h) setHauteur(h) }}
              />
            )}
    </FeuilleContenu>
  )
}
