// Recherche dans la liste des clients (écran Clients) : tolérante aux accents,
// à la casse et à l'ordre des mots (nom du client, prénoms, noms et mails de
// ses personnes), et par téléphone quel que soit le format tapé. Critères pour
// répondre à « j'ai un bien à Troyes à 140 000 €, qui cherche ? ».

import { slugVille } from '@/lib/data/villes'
import type { Exploitation } from '@/lib/data/suivi'
import { chiffresTelephone } from '@/lib/utils/telephone'
import type { Client } from '@/lib/supabase/clients'

/** Texte comparable : minuscules, sans accents, mots séparés par des tirets (comme les slugs des villes). */
export const cleRecherche = slugVille

/** Vrai si tous les mots de la requête se retrouvent chez le client, ou si ses chiffres sont dans un de ses numéros. */
export function correspondRecherche(client: Client, requete: string): boolean {
  if (!requete.trim()) return true
  const texte = cleRecherche(
    [client.nom, ...client.personnes.flatMap((p) => [p.prenom, p.nom, p.email])].filter(Boolean).join(' '),
  )
  const mots = cleRecherche(requete).split('-').filter(Boolean)
  if (mots.length > 0 && mots.every((m) => texte.includes(m))) return true
  // « 06 12 », « +33 6 12 », « 0612345678 » : au moins 3 chiffres, et seulement des chiffres et séparateurs
  const chiffres = requete.replace(/\D/g, '')
  if (chiffres.length < 3 || /[^\d\s+.\-/()]/.test(requete)) return false
  return client.personnes.some((p) => p.telephone && chiffresTelephone(p.telephone).some((c) => c.includes(chiffres)))
}

/**
 * Clients dont le nom contient tous les mots tapés (accents, casse et ordre ignorés) : ceux dont le nom commence par
 * le premier mot d'abord, puis ceux dont un autre mot commence par lui. Rien tant que rien n'est tapé.
 */
export function chercherParNom<T extends { nom: string }>(clients: T[], requete: string): T[] {
  const mots = cleRecherche(requete).split('-').filter(Boolean)
  if (mots.length === 0) return []
  const rang = (cle: string) => (cle.startsWith(mots[0]) ? 0 : cle.split('-').some((m) => m.startsWith(mots[0])) ? 1 : 2)
  return clients
    .map((client) => ({ client, cle: cleRecherche(client.nom) }))
    .filter(({ cle }) => mots.every((m) => cle.includes(m)))
    .sort((a, b) => rang(a.cle) - rang(b.cle) || a.client.nom.localeCompare(b.client.nom, 'fr', { sensitivity: 'base' }))
    .map(({ client }) => client)
}

export interface CriteresRecherche {
  /** Ville du catalogue (id) ou ville hors catalogue (« hors:Niort »), '' pour toutes. */
  ville: string
  budgetMin: number | ''
  exploitation: Exploitation | ''
}

export const CRITERES_RECHERCHE_VIDES: CriteresRecherche = { ville: '', budgetMin: '', exploitation: '' }

export const PREFIXE_HORS_CATALOGUE = 'hors:'

/**
 * Le client cherche-t-il un bien qui répond à ces critères ? Un client « Peu
 * importe » répond à toutes les villes ; un critère que le client n'a pas
 * renseigné (pas de budget, aucune ville, aucune exploitation) ne répond pas.
 */
export function correspondCriteres(client: Client, criteres: CriteresRecherche, villes: { id: string; nom: string }[]): boolean {
  if (criteres.budgetMin !== '' && (client.budget === null || client.budget < criteres.budgetMin)) return false
  if (criteres.exploitation && !client.exploitations.includes(criteres.exploitation)) return false
  if (criteres.ville && !client.villeIndifferente) {
    const horsCatalogue = client.villesHorsCatalogue.map(cleRecherche)
    if (criteres.ville.startsWith(PREFIXE_HORS_CATALOGUE)) {
      if (!horsCatalogue.includes(cleRecherche(criteres.ville.slice(PREFIXE_HORS_CATALOGUE.length)))) return false
    } else {
      // Ville du catalogue, cochée, ou tapée à la main dans les villes hors catalogue
      const nom = villes.find((v) => v.id === criteres.ville)?.nom
      if (!client.villeIds.includes(criteres.ville) && !(nom && horsCatalogue.includes(cleRecherche(nom)))) return false
    }
  }
  return true
}

/** Nombre de critères renseignés. */
export function nombreCriteres(criteres: CriteresRecherche): number {
  return [criteres.ville, criteres.budgetMin, criteres.exploitation].filter((v) => v !== '').length
}
