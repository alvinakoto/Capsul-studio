'use client'

import { chercherParNom } from './recherche'
import { ChoixParNom, type Propose, type TextesChoix } from '@/components/ui/choix-par-nom'

// Choix d'un client par son nom : nouvelle opération, rattachement d'une opération, parrain d'un client.
// Importer, ne jamais recopier.

export type ClientPropose = Propose

const TEXTES: TextesChoix = {
  invite: 'Tapez le nom du client', chargement: 'Chargement des clients…', vide: 'Aucun autre client pour l’instant.',
  nombre: (n) => `${n} client${n > 1 ? 's' : ''}`, aucun: 'Aucun client à ce nom.', liste: 'Clients trouvés', changer: 'Changer de client',
  creer: (nom) => `Créer le client « ${nom} »`,
}

export default function ChoixClient({ clients, ...props }: {
  id: string
  /** Identifiant du client choisi ; vide : aucun. */
  valeur: string
  clients: ClientPropose[]
  onChange: (id: string) => void
  /** Le client n'existe pas encore : mène à sa création, avec le nom tapé. */
  onCreer?: (nom: string) => void
  erreur?: string | null
  aide?: string | null
  /** Un bouton « Retirer » vide le choix. */
  facultatif?: boolean
  desactive?: boolean
}) {
  return <ChoixParNom {...props} elements={clients} chercher={chercherParNom} textes={TEXTES} />
}
