// ============================================================
// Textes des notifications, à l'écran et dans les mails (v2, sprint 3, spécification section 6)
// ============================================================
// La base n'écrit que des codes et des données (notifications.type, donnees : {"auteur": "<uuid>"},
// {"etape": ["compromis", "acte_authentique"]}...). Les textes se composent ici, au moment de l'affichage ou de
// l'envoi : un libellé renommé se met à jour partout. Les mails ne contiennent que des noms de dossiers, des titres de
// tâches et des liens : ni montant, ni document, ni texte de commentaire. Importer, ne jamais recopier.

import { bonjour, habillerMail, lienAbsolu, lignesMail, type Mail } from './mail'
import {
  LIBELLES_ETAPE, LIBELLES_MOTIF_ABANDON, LIBELLES_ROLE_INTERVENANT, LIBELLES_STATUT_OPERATION,
} from './suivi'
import { jourEtMois } from '@/lib/utils/dates'

/** Ce qu'il faut d'une notification pour la dire. */
export interface NotificationATexte {
  type: string
  donnees: Record<string, unknown>
  clientNom: string | null
  operationAdresse: string | null
}

/** Nom d'un compte par son identifiant (null : inconnu). */
export type NomCompte = (id: string) => string | null

const libelle = <T extends string>(table: Record<T, string>, code: unknown): string =>
  typeof code === 'string' && code in table ? table[code as T] : typeof code === 'string' ? code : '?'

const avantApres = (d: Record<string, unknown>, cle: string): [unknown, unknown] | null => {
  const v = d[cle]
  return Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : null
}

/** Rappels d'un jalon (private.jalons_a_rappeler), à la date dite « 12 janvier ». */
const JALONS: Record<string, (date: string) => string> = {
  compromis: (date) => `Compromis prévu le ${date}`,
  limite_pret: (date) => `Limite de prêt le ${date}, accord pas encore saisi`,
  acte: (date) => `Acte prévu le ${date}`,
  debut_travaux: (date) => `Début des travaux le ${date}`,
  livraison: (date) => `Livraison prévue le ${date}`,
}

/** Dossier concerné : « 5 rue de la Recette, Martin Exemple », ou le client seul. */
export function dossierNotification(n: Pick<NotificationATexte, 'clientNom' | 'operationAdresse'>): string | null {
  if (n.operationAdresse && n.clientNom) return `${n.operationAdresse}, ${n.clientNom}`
  return n.operationAdresse ?? n.clientNom ?? null
}

/** Une phrase par notification, l'auteur nommé (« Eloïse MARTIN vous a mentionné »). */
export function texteNotification(n: NotificationATexte, nomCompte: NomCompte): string {
  const d = n.donnees ?? {}
  const nom = (id: unknown, vide: string) => (typeof id === 'string' ? nomCompte(id) ?? 'Un ancien compte' : vide)
  const auteur = nom(d.auteur, 'Studio')
  switch (n.type) {
    case 'mention':
      return `${auteur} vous a mentionné`
    case 'commentaire':
      return n.operationAdresse ? `${auteur} a commenté l’opération` : `${auteur} a écrit sur le client`
    case 'etape': {
      const etape = avantApres(d, 'etape')
      const statut = avantApres(d, 'statut')
      if (etape) return `${auteur} a passé l’opération en ${libelle(LIBELLES_ETAPE, etape[1])}`
      if (statut) {
        const motif = typeof d.motif === 'string' ? ` (${libelle(LIBELLES_MOTIF_ABANDON, d.motif)})` : ''
        switch (statut[1]) {
          case 'standby': return `${auteur} a mis l’opération en standby`
          case 'abandonnee': return `${auteur} a abandonné l’opération${motif}`
          case 'en_cours': return `${auteur} a remis l’opération en cours`
          case 'terminee': return `${auteur} a terminé l’opération`
        }
        return `${auteur} : ${libelle(LIBELLES_STATUT_OPERATION, statut[0])} → ${libelle(LIBELLES_STATUT_OPERATION, statut[1])}`
      }
      return `${auteur} a changé l’étape de l’opération`
    }
    case 'rejoint': {
      const membre = nom(d.user_id, 'Quelqu’un')
      const role = libelle(LIBELLES_ROLE_INTERVENANT, d.role)
      if (typeof d.auteur === 'string' && d.auteur !== d.user_id) return `${auteur} a ajouté ${membre} à l’opération (${role})`
      return `${membre} a rejoint l’opération (${role})`
    }
    case 'tache_attribuee':
      return `${auteur} vous a confié une tâche${typeof d.titre === 'string' && d.titre.trim() ? ` : ${d.titre.trim()}` : ''}`
    case 'taches_etape': {
      const nb = typeof d.nb === 'number' ? d.nb : 0
      return nb > 1 ? `${nb} tâches vous attendent` : 'Une tâche vous attend'
    }
    case 'echeance': {
      // La date, pas le nombre de jours : la phrase reste vraie quand on la lit plus tard
      const jalon = typeof d.jalon === 'string' ? JALONS[d.jalon] : undefined
      return jalon && typeof d.date === 'string' ? jalon(jourEtMois(d.date)) : 'Une échéance de dossier approche'
    }
    case 'taches_du_jour': {
      const nb = typeof d.nb === 'number' ? d.nb : 0
      const retard = typeof d.retard === 'number' ? d.retard : 0
      const taches = nb > 1 ? `${nb} tâches` : 'Une tâche'
      if (retard > 0 && retard >= nb) return `${taches} en retard`
      return `${taches} à faire aujourd’hui${retard > 0 ? `, dont ${retard} en retard` : ''}`
    }
  }
  return 'Nouvelle notification'
}

// ------------------------------------------------------------------
// Mail rapide : un seul mail par personne, qui regroupe tout ce qui attend
// ------------------------------------------------------------------

/**
 * Mail d'une personne : objet, texte brut et HTML. `origine` : adresse de Studio (https://…), à laquelle les
 * liens des notifications (chemins internes) sont ajoutés.
 */
export function mailNotifications(
  destinataire: { nom: string | null },
  notifications: (NotificationATexte & { lien: string })[],
  nomCompte: NomCompte,
  origine: string,
): Mail {
  const lignes = notifications.map((n) => ({ titre: texteNotification(n, nomCompte), detail: dossierNotification(n), url: lienAbsolu(origine, n.lien) }))
  const premiere = lignes[0]
  const surUneLigne = (l: (typeof lignes)[number]) => `${l.titre}${l.detail ? ` · ${l.detail}` : ''}`
  const toutes = lienAbsolu(origine, '/notifications')
  return {
    objet: lignes.length === 1 && premiere ? surUneLigne(premiere) : `${lignes.length} notifications dans Capsul Studio`,
    texte: [
      bonjour(destinataire.nom),
      '',
      ...lignes.flatMap((l) => [surUneLigne(l), l.url, '']),
      `Toutes vos notifications : ${toutes}`,
    ].join('\n'),
    html: habillerMail({ nom: destinataire.nom, corps: lignesMail(lignes), bouton: { libelle: 'Voir dans Capsul Studio', url: toutes } }),
  }
}
