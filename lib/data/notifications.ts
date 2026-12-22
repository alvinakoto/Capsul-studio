// ============================================================
// Textes des notifications, à l'écran et dans les mails (v2, sprint 3, spécification section 6)
// ============================================================
// La base n'écrit que des codes et des données (notifications.type, donnees : {"auteur": "<uuid>"},
// {"etape": ["compromis", "acte_authentique"]}...). Les textes se composent ici, au moment de l'affichage ou de
// l'envoi : un libellé renommé se met à jour partout. Les mails ne contiennent que des noms de dossiers et des
// liens : ni montant, ni document, ni texte de commentaire. Importer, ne jamais recopier.

import {
  LIBELLES_ETAPE, LIBELLES_MOTIF_ABANDON, LIBELLES_ROLE_INTERVENANT, LIBELLES_STATUT_OPERATION,
} from './suivi'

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
      return `${auteur} vous a attribué une tâche`
    case 'taches_etape': {
      const nb = typeof d.nb === 'number' ? d.nb : 0
      return nb > 1 ? `${nb} tâches vous attendent` : 'Une tâche vous attend'
    }
    case 'echeance':
      return 'Une échéance de dossier approche'
    case 'taches_du_jour': {
      const nb = typeof d.nb === 'number' ? d.nb : 0
      return nb > 1 ? `${nb} tâches à faire aujourd’hui` : 'Une tâche à faire aujourd’hui'
    }
  }
  return 'Nouvelle notification'
}

// ------------------------------------------------------------------
// Mail rapide : un seul mail par personne, qui regroupe tout ce qui attend
// ------------------------------------------------------------------

export interface MailNotifications {
  objet: string
  texte: string
  html: string
}

const echapper = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/**
 * Mail d'une personne : objet, texte brut et HTML. `origine` : adresse de Studio (https://…), à laquelle les
 * liens des notifications (chemins internes) sont ajoutés.
 */
export function mailNotifications(
  destinataire: { nom: string | null },
  notifications: (NotificationATexte & { lien: string })[],
  nomCompte: NomCompte,
  origine: string,
): MailNotifications {
  const base = origine.replace(/\/+$/, '')
  const lignes = notifications.map((n) => ({
    texte: texteNotification(n, nomCompte),
    dossier: dossierNotification(n),
    url: base + (n.lien.startsWith('/') ? n.lien : `/${n.lien}`),
  }))
  const prenom = destinataire.nom?.trim().split(/\s+/)[0] ?? null
  const premiere = lignes[0]
  const objet = lignes.length === 1 && premiere
    ? `${premiere.texte}${premiere.dossier ? ` · ${premiere.dossier}` : ''}`
    : `${lignes.length} notifications dans Capsul Studio`
  const toutes = `${base}/notifications`

  const texte = [
    prenom ? `Bonjour ${prenom},` : 'Bonjour,',
    '',
    ...lignes.flatMap((l) => [`${l.texte}${l.dossier ? ` · ${l.dossier}` : ''}`, l.url, '']),
    `Toutes vos notifications : ${toutes}`,
  ].join('\n')

  const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#F7F5F1;font-family:Montserrat,Arial,sans-serif;color:#1F2933">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E5E0D6;border-radius:12px;overflow:hidden">
<div style="background:#0E2240;padding:16px 24px;color:#ffffff;font-weight:700;letter-spacing:.04em">CAPSUL <span style="color:#C9943A">STUDIO</span></div>
<div style="padding:20px 24px">
<p style="margin:0 0 16px">${echapper(prenom ? `Bonjour ${prenom},` : 'Bonjour,')}</p>
${lignes.map((l) => `<p style="margin:0 0 14px"><a href="${echapper(l.url)}" style="color:#0E2240;font-weight:600;text-decoration:none">${echapper(l.texte)}</a>${l.dossier ? `<br><span style="color:#5a5854;font-size:13px">${echapper(l.dossier)}</span>` : ''}</p>`).join('\n')}
<p style="margin:20px 0 0"><a href="${echapper(toutes)}" style="display:inline-block;background:#0E2240;color:#ffffff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Voir dans Capsul Studio</a></p>
</div></div></body></html>`

  return { objet, texte, html }
}
