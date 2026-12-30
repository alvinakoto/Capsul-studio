'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import FicheClient from '@/components/clients/FicheClient'
import { Alerte } from '@/components/clients/champs'
import { LARGEUR_FICHE, SqueletteFiche } from '@/components/suivi/fiche'
import { idActivite } from '@/lib/data/mentions'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { chargerClient, listerNomsClients, statutAfficheDe, type Client } from '@/lib/supabase/clients'
import { listerPartenaires, type Partenaire } from '@/lib/supabase/partenaires'
import {
  fichesRetenues, intervientSurClient, listerFichesClient, listerFil, listerMesFichesLibres, listerOperationsClient,
  type Evenement, type FicheResume, type LigneTableau,
} from '@/lib/supabase/operations'
import { listerTachesClient } from '@/lib/supabase/taches'
import { lireDocumentsPage } from '@/lib/hooks/documentsDossier'
import { lireMailsPage } from '@/lib/hooks/mailsDossier'
import { listerVilles } from '@/lib/supabase/villes'
import type { DocumentDossier } from '@/lib/data/documents'
import type { MailDossier } from '@/lib/supabase/mails'
import type { Tache } from '@/lib/data/taches'
import type { Ville } from '@/lib/data/villes'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { useNoterRecent } from '@/components/layout/recents'

// Fiche d'un client (spécification v2, section 9, écran 5), derrière le drapeau SUIVI_ACTIF.

interface Donnees {
  client: Client | null
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  clients: { id: string; nom: string }[]
  statutAffiche: string | null
  /** Intervenant de l'une de ses opérations : il peut modifier le client (option 2). */
  intervient: boolean
  operations: LigneTableau[]
  fiches: FicheResume[]
  mesFiches: FicheResume[]
  retenues: Set<string>
  fil: Evenement[]
  /** Ses tâches à lui (documents, première sélection) ; celles de ses opérations sont sur leur fiche. */
  taches: Tache[]
  documents: DocumentDossier[] | null
  mails: MailDossier[]
}

export default function ClientPage() {
  const { id } = useParams<{ id: string }>()
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  // Le nom, tenu à jour quand on le modifie sur la fiche
  const [titre, setTitre] = useState<string | null>(null)
  useTitrePage(titre)
  // Arrivée depuis « Nouveau client » (?cree=1) : message de confirmation, retenu au premier
  // rendu (useSearchParams voit déjà l'adresse d'arrivée, window.location pas toujours)
  const parametres = useSearchParams()
  const [cree] = useState(() => parametres.has('cree'))
  // Arrivée depuis une notification (?activite=<id>) : le commentaire est montré dans le fil. Une tâche (?tache=<id>)
  // ouvre son panneau
  const [activiteCiblee] = useState(() => idActivite(parametres.get('activite')))

  // URL nettoyée pour qu'un rechargement n'affiche pas de nouveau la confirmation
  useEffect(() => {
    if (cree) window.history.replaceState(null, '', `/clients/${id}`)
  }, [cree, id])

  useEffect(() => {
    let annule = false
    const charger = async (): Promise<Donnees> => {
      const [client, equipe, villes, partenaires, clients, statutAffiche, operations, fiches, retenues, fil, taches, documents, mails] = await Promise.all([
        chargerClient(id), chargerEquipe(createClient()), listerVilles(), listerPartenaires(), listerNomsClients(), statutAfficheDe(id),
        listerOperationsClient(id), listerFichesClient(id), fichesRetenues(id), listerFil({ clientId: id }), listerTachesClient(id),
        lireDocumentsPage({ clientId: id, operationId: null }), lireMailsPage({ clientId: id, operationId: null }),
      ])
      const [intervient, mesFiches] = client && equipe.moi?.actif
        ? await Promise.all([intervientSurClient(client.id, equipe.moi.id), listerMesFichesLibres(equipe.moi.id)])
        : [false, []]
      return { client, ...equipe, villes, partenaires, clients, statutAffiche, intervient, operations, fiches, mesFiches, retenues, fil, taches, documents, mails }
    }
    charger()
      .then((d) => {
        if (annule) return
        setDonnees(d)
        setTitre(d.client?.nom ?? null)
      })
      .catch((err) => {
        console.error('Chargement du client échoué :', err)
        if (!annule) setErreur('Impossible de charger ce client. Vérifiez la connexion, puis rechargez la page.')
      })
    return () => { annule = true }
  }, [id])

  useNoterRecent(
    titre ? { type: 'client', id, titre, detail: null } : null,
    donnees && !donnees.client && donnees.moi?.actif ? { type: 'client', id } : null,
  )

  if (erreur) return (
    <div className={`${LARGEUR_FICHE} py-8`}>
      <Alerte ton="erreur">{erreur}</Alerte>
    </div>
  )

  if (!donnees) return <SqueletteFiche />

  // Compte inactif : la base ne lui montre aucun client
  if (donnees.moi && !donnees.moi.actif) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Votre compte attend son activation</p>
      <p className="cs-sub mt-1">Alvin ou Lucas doivent l’activer avant que vous voyiez les clients.</p>
    </div>
  )

  if (!donnees.client) return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Client introuvable</p>
      <p className="cs-sub mt-1 mb-5">Le lien est peut-être incomplet, ou ce client a été fusionné avec un autre.</p>
      <Link href="/clients" className="cs-btn">Retour aux clients</Link>
    </div>
  )

  return (
    <FicheClient
      clientInitial={donnees.client}
      moi={donnees.moi}
      comptes={donnees.comptes}
      villes={donnees.villes}
      partenaires={donnees.partenaires}
      parrains={donnees.clients.filter((c) => c.id !== donnees.client?.id)}
      cree={cree}
      statutInitial={donnees.statutAffiche ?? donnees.client.statut}
      intervient={donnees.intervient}
      operations={donnees.operations}
      fiches={donnees.fiches}
      mesFiches={donnees.mesFiches}
      retenues={donnees.retenues}
      filInitial={donnees.fil}
      tachesInitiales={donnees.taches}
      documentsInitiaux={donnees.documents}
      mailsInitiaux={donnees.mails}
      activiteCiblee={activiteCiblee}
      tacheCiblee={parametres.get('tache')}
      onTitre={setTitre}
    />
  )
}
