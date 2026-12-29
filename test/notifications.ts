// Notifications, sprint 3. Lancer avec : npx tsx test/notifications.ts
//   1. Textes des notifications (lib/data/notifications.ts) : mention, commentaire, étape, statut, rejoint.
//   2. Mail rapide : objet, texte, HTML échappé, liens absolus, rien du commentaire.
//   3. Route des mails rapides (lib/serveur/mailsRapides.ts) : secret à temps constant, plage horaire de Paris,
//      un mail par personne, marquage des envois et des échecs, clé d'idempotence stable.
// Aucun accès à la base ni au réseau : les dépendances sont simulées.

import {
  dossierNotification, mailNotifications, texteNotification, type NotificationATexte,
} from '../lib/data/notifications'
import { secretValide, type MailAEnvoyer } from '../lib/serveur/envoi'
import { cleLot, dansLaPlage, dispenseMailsRapides, traiterMailsRapides, type DependancesMails, type LigneReservee } from '../lib/serveur/mailsRapides'
import { incidentsRecents, mailsReels } from '../lib/supabase/notifications'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications += 1
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a === b) return
  echecs += 1
  console.log(`✗ ${libelle}\n    obtenu  : ${a}\n    attendu : ${b}`)
}

const ELOISE = '0a000000-0000-4000-8000-000000000004'
const QUENTIN = '0a000000-0000-4000-8000-000000000003'
const LUCAS = '0a000000-0000-4000-8000-000000000002'
const noms: Record<string, string> = { [ELOISE]: 'Eloïse MARTIN', [QUENTIN]: 'Quentin LEROY', [LUCAS]: 'Lucas ULMANN' }
const nomCompte = (id: string) => noms[id] ?? null
const n = (type: string, donnees: Record<string, unknown>, operation = true): NotificationATexte => ({
  type, donnees, clientNom: 'Martin Exemple', operationAdresse: operation ? '5 rue de la Recette' : null,
})

// 1. Textes --------------------------------------------------------------------------------------------------
verifier('Mention', texteNotification(n('mention', { auteur: ELOISE }), nomCompte), 'Eloïse MARTIN vous a mentionné')
verifier('Commentaire sur une opération', texteNotification(n('commentaire', { auteur: QUENTIN }), nomCompte), 'Quentin LEROY a commenté l’opération')
verifier('Commentaire sur le client', texteNotification(n('commentaire', { auteur: QUENTIN }, false), nomCompte), 'Quentin LEROY a écrit sur le client')
verifier('Étape', texteNotification(n('etape', { auteur: LUCAS, etape: ['compromis', 'acte_authentique'] }), nomCompte),
  'Lucas ULMANN a passé l’opération en Acte authentique')
verifier('Statut : standby', texteNotification(n('etape', { auteur: LUCAS, statut: ['en_cours', 'standby'] }), nomCompte),
  'Lucas ULMANN a mis l’opération en standby')
verifier('Statut : abandon avec motif', texteNotification(n('etape', { auteur: LUCAS, statut: ['en_cours', 'abandonnee'], motif: 'doublon' }), nomCompte),
  'Lucas ULMANN a abandonné l’opération (Doublon)')
verifier('Changement sans auteur (automatisme)', texteNotification(n('etape', { etape: ['travaux', 'decoration'] }), nomCompte),
  'Studio a passé l’opération en Décoration')
verifier('Rejoint', texteNotification(n('rejoint', { user_id: QUENTIN, role: 'suivi', auteur: QUENTIN }), nomCompte),
  'Quentin LEROY a rejoint l’opération (Suivi)')
verifier('Ajouté par un autre', texteNotification(n('rejoint', { user_id: QUENTIN, role: 'travaux', auteur: LUCAS }), nomCompte),
  'Lucas ULMANN a ajouté Quentin LEROY à l’opération (Travaux)')
verifier('Auteur disparu', texteNotification(n('mention', { auteur: '0a000000-0000-4000-8000-0000000000ff' }), nomCompte),
  'Un ancien compte vous a mentionné')
verifier('Tâche confiée, avec son titre', texteNotification(n('tache_attribuee', { auteur: ELOISE, titre: 'Rappeler le syndic' }), nomCompte),
  'Eloïse MARTIN vous a confié une tâche : Rappeler le syndic')
verifier('Tâche confiée sans titre', texteNotification(n('tache_attribuee', { auteur: ELOISE }), nomCompte), 'Eloïse MARTIN vous a confié une tâche')
verifier('Tâches d’une étape', [texteNotification(n('taches_etape', { auteur: LUCAS, nb: 4 }), nomCompte), texteNotification(n('taches_etape', { nb: 1 }), nomCompte)],
  ['4 tâches vous attendent', 'Une tâche vous attend'])
verifier('Tâches du jour', [[1, 0], [1, 1], [3, 0], [3, 1], [2, 2]].map(([nb, retard]) => texteNotification(n('taches_du_jour', { nb, retard, jour: '2026-12-23' }), nomCompte)),
  ['Une tâche à faire aujourd’hui', 'Une tâche en retard', '3 tâches à faire aujourd’hui', '3 tâches à faire aujourd’hui, dont 1 en retard', '2 tâches en retard'])
verifier('Rappels d’un jalon : la date, vraie quand on la lit plus tard', ['compromis', 'limite_pret', 'acte', 'debut_travaux', 'livraison', 'inconnu'].map((jalon) => texteNotification(n('echeance', { jalon, date: '2031-01-12' }), nomCompte)),
  ['Compromis prévu le 12 janvier 2031', 'Limite de prêt le 12 janvier 2031, accord pas encore saisi', 'Acte prévu le 12 janvier 2031', 'Début des travaux le 12 janvier 2031', 'Livraison prévue le 12 janvier 2031', 'Une échéance de dossier approche'])
verifier('Dossier : opération et client', dossierNotification(n('mention', {})), '5 rue de la Recette, Martin Exemple')
verifier('Dossier : client seul', dossierNotification(n('mention', {}, false)), 'Martin Exemple')

// 2. Mail rapide ---------------------------------------------------------------------------------------------
const une = mailNotifications({ nom: 'Quentin LEROY' },
  [{ ...n('mention', { auteur: ELOISE }), lien: '/operations/abc?activite=12' }], nomCompte, 'https://studio.capsul-france.com/')
verifier('Un seul élément : objet = la notification et le dossier', une.objet, 'Eloïse MARTIN vous a mentionné · 5 rue de la Recette, Martin Exemple')
verifier('Texte : prénom, phrase, lien absolu, lien vers toutes',
  une.texte.split('\n'),
  ['Bonjour Quentin,', '', 'Eloïse MARTIN vous a mentionné · 5 rue de la Recette, Martin Exemple',
    'https://studio.capsul-france.com/operations/abc?activite=12', '', 'Toutes vos notifications : https://studio.capsul-france.com/notifications'])
const piege = mailNotifications({ nom: null },
  [{ ...n('mention', { auteur: ELOISE }), clientNom: '<script>alert(1)</script>', lien: '/clients/x' },
    { ...n('commentaire', { auteur: QUENTIN }), lien: '/operations/y' }], nomCompte, 'https://recette.example')
verifier('Plusieurs éléments : objet qui les compte', piege.objet, '2 notifications dans Capsul Studio')
verifier('HTML : noms échappés', [piege.html.includes('<script>'), piege.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;')], [false, true])
verifier('Bonjour sans nom', piege.texte.startsWith('Bonjour,\n'), true)

// 3. Route des mails rapides ---------------------------------------------------------------------------------
verifier('Secret : bon', secretValide('Bearer s3cret', 's3cret'), true)
verifier('Secret : mauvais, absent, sans Bearer, vide', [secretValide('Bearer autre', 's3cret'), secretValide(null, 's3cret'),
  secretValide('s3cret', 's3cret'), secretValide('Bearer ', '')], [false, false, false, false])
// 22 décembre 2026 : heure d'hiver, Paris = UTC + 1
verifier('Plage horaire de Paris (hiver)', [5, 6, 18, 19].map((h) => dansLaPlage(new Date(Date.UTC(2026, 11, 22, h, 30)))), [false, true, true, false])
// 22 juin 2026 : heure d'été, Paris = UTC + 2
verifier('Mails rapides : aucun tant que le suivi est éteint, même en pleine journée', [
  dispenseMailsRapides(false, new Date(Date.UTC(2026, 11, 22, 10))), dispenseMailsRapides(true, new Date(Date.UTC(2026, 11, 22, 10))), dispenseMailsRapides(true, new Date(Date.UTC(2026, 11, 22, 22))),
], ['suivi éteint', null, 'hors de 7 h à 20 h'])
verifier('Plage horaire de Paris (été)', [4, 5, 17, 18].map((h) => dansLaPlage(new Date(Date.UTC(2026, 5, 22, h, 30)))), [false, true, true, false])
verifier('Clé d’idempotence : stable, indépendante de l’ordre', cleLot([3, 1, 2]) === cleLot([1, 2, 3]) && cleLot([1, 2]) !== cleLot([1, 2, 3]), true)

const reservees: LigneReservee[] = [
  { id: 1, destinataire_id: QUENTIN, email: 'quentin.test@capsul-france.com', nom: 'Quentin LEROY', type: 'mention', client_id: 'c', client_nom: 'Martin Exemple',
    operation_id: 'o', operation_adresse: '5 rue de la Recette', donnees: { auteur: ELOISE }, lien: '/operations/o?activite=1', created_at: '2026-12-22T09:00:00Z' },
  { id: 2, destinataire_id: QUENTIN, email: 'quentin.test@capsul-france.com', nom: 'Quentin LEROY', type: 'mention', client_id: 'c', client_nom: 'Martin Exemple',
    operation_id: 'o', operation_adresse: '5 rue de la Recette', donnees: { auteur: LUCAS }, lien: '/operations/o?activite=2', created_at: '2026-12-22T09:04:00Z' },
  { id: 3, destinataire_id: LUCAS, email: 'lucas.test@capsul-france.com', nom: 'Lucas ULMANN', type: 'mention', client_id: 'c', client_nom: 'Martin Exemple',
    operation_id: null, operation_adresse: null, donnees: { auteur: ELOISE }, lien: '/clients/c?activite=3', created_at: '2026-12-22T09:01:00Z' },
]
async function scenario(echecPour: string | null) {
  const envoyes: MailAEnvoyer[] = []
  const marques: [number[], boolean][] = []
  const dep: DependancesMails = {
    reserver: async () => reservees,
    marquer: async (ids, ok) => { marques.push([ids, ok]) },
    nomsComptes: async () => new Map(Object.entries(noms)),
    envoyer: async (mail) => {
      if (mail.a === echecPour) throw new Error('Resend 500')
      envoyes.push(mail)
    },
  }
  const bilan = await traiterMailsRapides(dep, { origine: 'https://studio.example', simule: true })
  return { bilan, envoyes, marques }
}

async function principal() {
  const ok = await scenario(null)
  verifier('Un mail par personne, deux personnes', ok.envoyes.map((m) => m.a), ['quentin.test@capsul-france.com', 'lucas.test@capsul-france.com'])
  verifier('Le mail de Quentin regroupe ses deux mentions', ok.envoyes[0].objet, '2 notifications dans Capsul Studio')
  verifier('Envois notés, par personne', ok.marques, [[[1, 2], true], [[3], true]])
  verifier('Bilan', [ok.bilan.reservees, ok.bilan.destinataires, ok.bilan.envoyes, ok.bilan.echecs.length, ok.bilan.simule], [3, 2, 2, 0, true])
  verifier('Clé d’idempotence du lot de Quentin', ok.envoyes[0].cle, cleLot([1, 2]))
  const ko = await scenario('lucas.test@capsul-france.com')
  verifier('Échec chez Lucas : noté comme échec (verrou levé), Quentin envoyé', ko.marques, [[[1, 2], true], [[3], false]])
  verifier('Échec dans le bilan', ko.bilan.echecs.map((e) => e.erreur), ['Resend 500'])
  const rien = await traiterMailsRapides({ ...{ reserver: async () => [], marquer: async () => undefined, nomsComptes: async () => new Map(), envoyer: async () => undefined } },
    { origine: 'https://studio.example', simule: false })
  verifier('Rien à envoyer', [rien.reservees, rien.envoyes], [0, 0])

  // Bandeau des admins et mails simulés
  const maintenant = Date.UTC(2026, 11, 22, 12)
  verifier('Incidents de moins de 24 h seulement', incidentsRecents([
    { survenuLe: new Date(maintenant - 3600e3).toISOString(), statut: 401, detail: 'a' },
    { survenuLe: new Date(maintenant - 25 * 3600e3).toISOString(), statut: null, detail: 'b' },
  ], maintenant).map((i) => i.detail), ['a'])
  verifier('Mails réels sur studio.capsul-france.com seulement', [mailsReels('studio.capsul-france.com'), mailsReels('capsul-studio-git-x.vercel.app'), mailsReels('localhost')], [true, false, false])

  console.log(`${verifications} vérifications, ${echecs} échec(s)`)
  if (echecs > 0) process.exit(1)
}
void principal()
