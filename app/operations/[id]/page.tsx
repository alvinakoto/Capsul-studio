'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import FicheOperation from '@/components/operations/FicheOperation'
import type { Bareme } from '@/components/operations/InfosOperation'
import { Alerte } from '@/components/clients/champs'
import { LARGEUR_FICHE, SqueletteFiche, type OngletFiche } from '@/components/suivi/fiche'
import { calculerDetailHonorairesCapsul } from '@/lib/calculs/communs'
import { donneesProjet } from '@/lib/calculs/depuisProjet'
import { createClient } from '@/lib/supabase/client'
import { chargerEquipe, type Compte } from '@/lib/supabase/charge'
import { chargerClient, type Client } from '@/lib/supabase/clients'
import { listerPartenaires, type Partenaire } from '@/lib/supabase/partenaires'
import {
  chargerFichePourBareme, chargerOperation, intervientSurClient, listerFichesClient, listerFil, villeOperation,
  type Evenement, type FicheResume, type OperationComplete,
} from '@/lib/supabase/operations'
import { listerTachesOperation } from '@/lib/supabase/taches'
import { lireDocumentsPage } from '@/lib/hooks/documentsDossier'
import { lireMailsPage } from '@/lib/hooks/mailsDossier'
import { listerVilles } from '@/lib/supabase/villes'
import type { DocumentDossier } from '@/lib/data/documents'
import type { MailDossier } from '@/lib/supabase/mails'
import { idActivite } from '@/lib/data/mentions'
import type { Tache } from '@/lib/data/taches'
import type { Ville } from '@/lib/data/villes'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { useNoterRecent } from '@/components/layout/recents'

// Fiche d'une opération (spécification v2, section 9, écran 3), derrière le drapeau SUIVI_ACTIF.

interface Donnees {
  operation: OperationComplete
  client: Client
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  intervient: boolean
  fiches: FicheResume[]
  fil: Evenement[]
  taches: Tache[]
  documents: DocumentDossier[] | null
  mails: MailDossier[]
  bareme: Bareme | null
}

/**
 * « Barème actuel » des honoraires, d'après la fiche retenue (spécification,
 * section 9) : jamais pour une opération reprise de Notion, un projet supp. ou le
 * client interne, facturés à d'autres barèmes.
 */
function bareme(fiche: Record<string, unknown> | null, operation: OperationComplete['operation'], client: Client): Bareme | null {
  if (!fiche || operation.repriseNotion || operation.projetSupp || client.typeClient === 'interne') return null
  const p = donneesProjet(fiche)
  if (p.honorairesOverride) return { achat: 0, travaux: 0, total: p.honorairesCapsul ?? 0, force: true }
  const d = calculerDetailHonorairesCapsul(p.prixAchat, p.travaux, p.fraisAgence)
  return { achat: d.achat, travaux: d.travaux, total: d.total, force: false }
}

export default function OperationPage() {
  const { id } = useParams<{ id: string }>()
  const [donnees, setDonnees] = useState<Donnees | 'introuvable' | 'inactif' | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  // L'adresse, tenue à jour quand on la modifie sur la fiche
  const [titre, setTitre] = useState<string | null>(null)
  useTitrePage(titre)
  const parametres = useSearchParams()
  const [creee] = useState(() => parametres.has('creee'))
  // Arrivée depuis une notification (?activite=<id>) : le commentaire est montré dans le fil
  const [activiteCiblee] = useState(() => idActivite(parametres.get('activite')))
  // … ou sur un onglet, sur téléphone : tâches (?onglet=a-faire), documents (?onglet=documents) ; ?tache=<id> ouvre son panneau
  const [versOnglet] = useState<OngletFiche | null>(() => (parametres.get('onglet') === 'a-faire' ? 'taches' : parametres.get('onglet') === 'documents' ? 'documents' : null))

  useEffect(() => {
    if (creee) window.history.replaceState(null, '', `/operations/${id}`)
  }, [creee, id])

  useEffect(() => {
    let annule = false
    const charger = async () => {
      const [operation, equipe, villes, partenaires] = await Promise.all([
        chargerOperation(id), chargerEquipe(createClient()), listerVilles(), listerPartenaires(),
      ])
      if (equipe.moi && !equipe.moi.actif) return 'inactif' as const
      if (!operation) return 'introuvable' as const
      const [client, intervient, fiches, fil, taches, documents, mails, fiche] = await Promise.all([
        chargerClient(operation.operation.clientId),
        equipe.moi ? intervientSurClient(operation.operation.clientId, equipe.moi.id) : Promise.resolve(false),
        listerFichesClient(operation.operation.clientId),
        listerFil({ operationId: id }),
        listerTachesOperation(id),
        lireDocumentsPage({ clientId: operation.operation.clientId, operationId: id }),
        lireMailsPage({ clientId: operation.operation.clientId, operationId: id }),
        operation.operation.ficheId ? chargerFichePourBareme(operation.operation.ficheId) : Promise.resolve(null),
      ])
      if (!client) return 'introuvable' as const
      return {
        operation, client, ...equipe, villes, partenaires, intervient, fiches, fil, taches, documents, mails,
        bareme: bareme(fiche, operation.operation, client),
      }
    }
    charger()
      .then((d) => {
        if (annule) return
        setDonnees(d)
        setTitre(typeof d === 'object' ? d.operation.operation.adresse : null)
      })
      .catch((err) => {
        console.error('Chargement de l’opération échoué :', err)
        if (!annule) setErreur('Impossible de charger cette opération. Vérifiez la connexion, puis rechargez la page.')
      })
    return () => { annule = true }
  }, [id])

  useNoterRecent(
    donnees && typeof donnees === 'object' && titre
      ? { type: 'operation', id, titre, detail: [donnees.client.nom, villeOperation(donnees.operation.operation, donnees.villes)].filter(Boolean).join(' · ') }
      : null,
    donnees === 'introuvable' ? { type: 'operation', id } : null,
  )

  if (erreur) return (
    <div className={`${LARGEUR_FICHE} py-8`}>
      <Alerte ton="erreur">{erreur}</Alerte>
    </div>
  )

  if (!donnees) return <SqueletteFiche />

  if (donnees === 'inactif') return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Votre compte attend son activation</p>
      <p className="cs-sub mt-1">Alvin ou Lucas doivent l’activer avant que vous voyiez les opérations.</p>
    </div>
  )

  if (donnees === 'introuvable') return (
    <div className="max-w-[880px] mx-auto px-4 md:px-10 py-16 text-center">
      <p className="cs-h3">Opération introuvable</p>
      <p className="cs-sub mt-1 mb-5">Le lien est peut-être incomplet.</p>
      <Link href="/operations" className="cs-btn">Retour aux opérations</Link>
    </div>
  )

  return (
    <FicheOperation
      initiale={donnees.operation}
      client={donnees.client}
      moi={donnees.moi}
      comptes={donnees.comptes}
      villes={donnees.villes}
      partenaires={donnees.partenaires}
      intervientSurLeClient={donnees.intervient}
      fichesClient={donnees.fiches}
      filInitial={donnees.fil}
      tachesInitiales={donnees.taches}
      documentsInitiaux={donnees.documents}
      mailsInitiaux={donnees.mails}
      bareme={donnees.bareme}
      creee={creee}
      activiteCiblee={activiteCiblee}
      versOnglet={versOnglet}
      tacheCiblee={parametres.get('tache')}
      onTitre={setTitre}
    />
  )
}
