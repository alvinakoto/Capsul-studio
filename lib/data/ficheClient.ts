// ============================================================
// Fiche d'un client : ce qui manque, ce qu'il cherche, ses opérations
// ============================================================
// Règles pures de la fiche (lot 2 de la reprise de l'interface, décembre 2026), testées par test/operations.ts.
// Importer, ne jamais recopier.

import { trierParCloture, trierParUrgence } from './listeOperations'
import { LIBELLES_EXPLOITATION, estClientActif } from './suivi'
import type { Client } from '@/lib/supabase/clients'
import type { LigneTableau } from '@/lib/supabase/operations'

// ─── Ce qui manque ────────────────────────────────────────────────────────────

export type ManqueClient = 'personne' | 'telephone' | 'mail' | 'charge' | 'origine' | 'budget' | 'exploitations' | 'villes' | 'signature'

export const LIBELLES_MANQUE: Record<ManqueClient, string> = {
  personne: 'Personne', telephone: 'Téléphone', mail: 'Mail', charge: 'Chargé', origine: 'Origine', budget: 'Budget',
  exploitations: 'Exploitation', villes: 'Villes', signature: 'Date de signature',
}

/**
 * Ce qu'un dossier à compléter n'a pas encore, à remplir d'un clic. Ce que le client cherche et la date de son
 * contrat ne se demandent que tant qu'il est accompagné ; rien n'est demandé au client interne.
 */
export function manquesClient(
  c: Pick<Client, 'typeClient' | 'personnes' | 'origine' | 'budget' | 'exploitations' | 'villeIds' | 'villesHorsCatalogue' | 'villeIndifferente' | 'dateSignature'>,
  { statut, sansCharge }: { statut: string; sansCharge: boolean },
): ManqueClient[] {
  if (c.typeClient === 'interne') return []
  const actif = estClientActif(statut)
  const manques: [ManqueClient, boolean][] = [
    ['personne', c.personnes.length === 0],
    ['telephone', c.personnes.length > 0 && !c.personnes.some((p) => p.telephone)],
    ['mail', c.personnes.length > 0 && !c.personnes.some((p) => p.email)],
    ['charge', actif && sansCharge],
    ['origine', c.origine === 'inconnue'],
    ['budget', actif && c.budget === null],
    ['exploitations', actif && c.exploitations.length === 0],
    ['villes', actif && !c.villeIndifferente && c.villeIds.length === 0 && c.villesHorsCatalogue.length === 0],
    ['signature', actif && !c.dateSignature],
  ]
  return manques.filter(([, manque]) => manque).map(([cle]) => cle)
}

// ─── Ce qu'il cherche ─────────────────────────────────────────────────────────

/** « LLD, LCD », « Reims, Troyes » et la même suite en phrase (« à Reims, Troyes », « partout ») ; null quand rien n'est renseigné. */
export function rechercheClient(
  c: Pick<Client, 'exploitations' | 'villeIds' | 'villesHorsCatalogue' | 'villeIndifferente'>, villes: { id: string; nom: string }[],
): { exploitations: string | null; villes: string | null; ou: string | null } {
  const noms = [...villes.filter((v) => c.villeIds.includes(v.id)).map((v) => v.nom), ...c.villesHorsCatalogue]
  return {
    exploitations: c.exploitations.length ? c.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ') : null,
    villes: c.villeIndifferente ? ['Peu importe', ...noms].join(', ') : noms.length ? noms.join(', ') : null,
    ou: c.villeIndifferente ? (noms.length ? `partout, dont ${noms.join(', ')}` : 'partout') : noms.length ? `à ${noms.join(', ')}` : null,
  }
}

// ─── Ses opérations ───────────────────────────────────────────────────────────

const enCours = (o: LigneTableau) => o.statut === 'en_cours' || o.statut === 'standby'

/** Celles en cours d'abord, de la plus urgente à la moins urgente, puis les terminées et les abandonnées, les plus récentes d'abord. */
export function trierOperationsClient(operations: LigneTableau[]): LigneTableau[] {
  return [
    ...trierParUrgence(operations.filter(enCours)),
    ...trierParCloture(operations.filter((o) => o.statut === 'terminee')),
    ...trierParCloture(operations.filter((o) => o.statut === 'abandonnee')),
  ]
}

const compte = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

/** « 1 en cours », « aucune terminée ». */
export function resumeOperations(operations: LigneTableau[]): { valeur: string; detail: string | null } {
  const ouvertes = operations.filter(enCours).length
  const terminees = operations.filter((o) => o.statut === 'terminee').length
  const abandonnees = operations.filter((o) => o.statut === 'abandonnee').length
  if (operations.length === 0) return { valeur: 'Aucune', detail: null }
  return {
    valeur: ouvertes > 0 ? `${ouvertes} en cours` : 'Aucune en cours',
    detail: [
      terminees > 0 ? compte(terminees, 'terminée') : ouvertes > 0 ? 'aucune terminée' : null,
      abandonnees > 0 ? compte(abandonnees, 'abandonnée') : null,
    ].filter(Boolean).join(' · ') || null,
  }
}
