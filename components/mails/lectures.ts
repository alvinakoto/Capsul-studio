import type { AmorceMail, DonneesMail, DossierMail } from './redaction'
import { envoisDesFiches } from '@/lib/data/documents'
import { TACHE_PREMIERE_SELECTION } from '@/lib/data/mails'
import { memeCompte } from '@/lib/hooks/etatGarde'
import { listerComptes } from '@/lib/supabase/charge'
import { createClient } from '@/lib/supabase/client'
import { chargerClient, peutModifierClient, statutAfficheDe } from '@/lib/supabase/clients'
import { listerDocuments } from '@/lib/supabase/documents'
import { lireSignature, listerModeles } from '@/lib/supabase/mails'
import { intervientSurClient, lireVilleOperation, listerFichesAEnvoyer } from '@/lib/supabase/operations'
import { listerTachesClient } from '@/lib/supabase/taches'
import { listerVilles } from '@/lib/supabase/villes'

/** Le client, ses fiches d'analyse et ses documents, tels qu'ils sont maintenant : lus à l'ouverture, puis avant chaque envoi. */
export async function lireDossier({ client: { id }, operation }: Pick<AmorceMail, 'client' | 'operation'>): Promise<DossierMail> {
  const [client, fiches, documents, statutAffiche] = await Promise.all([chargerClient(id), listerFichesAEnvoyer(id), listerDocuments({ clientId: id, operationId: null }), statutAfficheDe(id)])
  if (!client) throw new Error('client_introuvable')
  return {
    client, fiches, statutAffiche: statutAffiche ?? client.statut, envois: envoisDesFiches(documents),
    documents: operation ? documents.filter((d) => d.operationId === operation.id || d.operationId === null) : documents,
  }
}

/** Le dossier se relit en une seconde ; au-delà de douze, mieux vaut le dire que faire attendre. */
const PATIENCE = 12_000
/** Ce qui empêche de le relire : codes de messageErreurMail. */
const RAISONS = ['autre_compte', 'session_perdue', 'client_introuvable']

/** Le dossier, juste avant l'envoi. Impossible à relire : une erreur dit pourquoi (messageErreurMail), et rien ne part. */
export function relireAvantEnvoi(amorce: AmorceMail): Promise<DossierMail> {
  const lire = async () => {
    if (!memeCompte()) throw new Error('autre_compte')
    const { data, error } = await createClient().auth.getSession()
    if (error) throw error
    if (!data.session) throw new Error('session_perdue')
    return lireDossier(amorce)
  }
  const silence = new Promise<never>((_, refuser) => { window.setTimeout(() => refuser(new Error('sans_reponse')), PATIENCE) })
  return Promise.race([lire(), silence]).catch((err) => {
    if (err instanceof Error && RAISONS.includes(err.message)) throw err
    console.error('Dossier non relu avant l’envoi :', err)
    throw new Error('sans_reponse')
  })
}

/** Tout ce qu'il faut pour écrire ce mail. */
export async function lireDonnees(amorce: AmorceMail, moi: string): Promise<DonneesMail> {
  const { client: { id }, operation } = amorce
  const [dossier, catalogue, miens, { signataire, image }, comptes, intervient, ville, taches] = await Promise.all([
    lireDossier(amorce), listerVilles(), listerModeles(), lireSignature(moi), listerComptes(createClient()), intervientSurClient(id, moi),
    operation && operation.ville === undefined ? lireVilleOperation(operation.id) : operation?.ville ?? null, operation ? [] : listerTachesClient(id),
  ])
  const { client } = dossier
  const recherchees = client.villeIndifferente ? [] : [...catalogue.filter((v) => client.villeIds.includes(v.id)).map((v) => v.nom), ...client.villesHorsCatalogue]
  const selection = taches.find((t) => t.modeleId === TACHE_PREMIERE_SELECTION && t.statut === 'a_faire')
  return {
    ...dossier, miens, signataire, image, villes: ville ? [ville] : recherchees,
    peutEcrire: peutModifierClient(client.chargeId, comptes.find((c) => c.id === moi) ?? null, comptes, intervient),   // qui peut écrire au client peut cocher ses tâches
    premiereSelection: selection ? { id: selection.id, titre: selection.titre } : null,
    equipe: comptes.filter((c) => c.actif && c.id !== moi && c.email).map((c) => ({ nom: c.nom, email: c.email.toLowerCase() })),
  }
}
