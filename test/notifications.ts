// Notifications, sprint 3. Lancer avec : npx tsx test/notifications.ts
//   1. Textes des notifications (lib/data/notifications.ts) : mention, commentaire, étape, statut, rejoint, échéances et
//      tâches. Chacune dit ce qui arrive sans qu'on l'ouvre : quelle échéance et quand, quelles tâches, ce qui s'est passé depuis.
//   2. Mail rapide : objet, texte, HTML échappé, liens absolus, rien du commentaire, aucune date relative.
//   3. Route des mails rapides (lib/serveur/mailsRapides.ts) : secret à temps constant, plage horaire de Paris,
//      un mail par personne, marquage des envois et des échecs, clé d'idempotence stable.
// Aucun accès à la base ni au réseau : les dépendances sont simulées.

import {
  contenuNotification, dossierNotification, lignesDeSuite, mailNotifications, tachesCitees, texteNotification, type NotificationATexte,
  type OperationRappelee,
} from '../lib/data/notifications'
import type { TacheDossier } from '../lib/data/taches'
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
  'Lucas ULMANN a passé l’opération de Compromis à Acte authentique')
verifier('Statut : standby', texteNotification(n('etape', { auteur: LUCAS, statut: ['en_cours', 'standby'] }), nomCompte),
  'Lucas ULMANN a mis l’opération en standby')
verifier('Statut : abandon avec motif', texteNotification(n('etape', { auteur: LUCAS, statut: ['en_cours', 'abandonnee'], motif: 'doublon' }), nomCompte),
  'Lucas ULMANN a abandonné l’opération (Doublon)')
verifier('Changement sans auteur (automatisme)', texteNotification(n('etape', { etape: ['travaux', 'decoration'] }), nomCompte),
  'Studio a passé l’opération de Travaux à Décoration')
verifier('Étape : « d’ » devant une voyelle', texteNotification(n('etape', { auteur: LUCAS, etape: ['offre_validee', 'compromis'] }), nomCompte),
  'Lucas ULMANN a passé l’opération d’Offre validée à Compromis')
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
  ['4 nouvelles tâches à faire', 'Une nouvelle tâche à faire'])
const JOUR = '2026-12-31'   // un jeudi
verifier('Tâches du jour', [[1, 0], [1, 1], [3, 0], [3, 1], [2, 2]].map(([nb, retard]) => texteNotification(n('taches_du_jour', { nb, retard, jour: JOUR }), nomCompte, { jour: JOUR })),
  ['Une tâche à faire aujourd’hui', 'Une tâche en retard', '3 tâches à faire aujourd’hui', '3 tâches à faire aujourd’hui, dont 1 en retard', '2 tâches en retard'])
verifier('Tâches du jour, lues le lendemain : plus « aujourd’hui »', [[3, 0], [3, 1], [2, 2]].map(([nb, retard]) => texteNotification(n('taches_du_jour', { nb, retard, jour: '2026-12-30' }), nomCompte, { jour: JOUR })),
  ['3 tâches à faire le mercredi 30 décembre', '3 tâches à faire le mercredi 30 décembre, dont 1 en retard', '2 tâches en retard le mercredi 30 décembre'])

// Échéances : laquelle, quel jour, dans combien de temps
const echeance = (jalon: string, date: unknown, operation: Partial<OperationRappelee> | null = null) => texteNotification({
  ...n('echeance', { jalon, date }), operation: operation && { etape: 'compromis', statut: 'en_cours', chargeId: QUENTIN, dates: {}, ...operation },
}, nomCompte, { jour: JOUR })
verifier('Rappel de chaque jalon', ['compromis', 'limite_pret', 'acte', 'debut_travaux', 'livraison'].map((j) => echeance(j, '2027-01-04')), [
  'Compromis prévu le lundi 4 janvier, dans 4\u00a0jours', 'Limite de prêt le lundi 4 janvier, dans 4\u00a0jours : accord pas encore saisi', 'Acte prévu le lundi 4 janvier, dans 4\u00a0jours',
  'Début des travaux le lundi 4 janvier, dans 4\u00a0jours', 'Livraison prévue le lundi 4 janvier, dans 4\u00a0jours'])
verifier('Aujourd’hui, demain, hier, passé', ['2026-12-31', '2027-01-01', '2026-12-30', '2026-12-28'].map((d) => echeance('acte', d)), [
  'Acte prévu aujourd’hui, jeudi 31 décembre', 'Acte prévu demain, vendredi 1er janvier', 'Acte prévu hier, mercredi 30 décembre', 'Acte prévu le lundi 28 décembre, il y a 3\u00a0jours'])
verifier('L’année au-delà de dix mois', echeance('acte', '2027-12-06'), 'Acte prévu le lundi 6 décembre 2027, dans 340\u00a0jours')
verifier('Encore vrai : la date de l’opération n’a pas bougé', echeance('acte', '2027-01-04', { dates: { date_acte_prevue: '2027-01-04' } }), 'Acte prévu le lundi 4 janvier, dans 4\u00a0jours')
verifier('Réglé depuis', [
  echeance('acte', '2027-01-04', { dates: { date_acte_prevue: '2027-01-04', date_acte: '2026-12-30' } }), echeance('acte', '2027-01-04', { etape: 'travaux' }),
  echeance('limite_pret', '2027-01-04', { dates: { date_limite_pret: '2027-01-04', date_accord_pret: '2026-12-30' } }), echeance('compromis', '2027-01-04', {}),
  echeance('debut_travaux', '2027-01-04', { etape: 'travaux' }), echeance('livraison', '2027-01-04', { etape: 'terminee', statut: 'terminee' }),
], ['Acte prévu le lundi 4 janvier, signé depuis', 'Acte prévu le lundi 4 janvier, signé depuis', 'Limite de prêt le lundi 4 janvier, accord saisi depuis', 'Compromis prévu le lundi 4 janvier, signé depuis',
  'Début des travaux le lundi 4 janvier, commencés depuis', 'Livraison prévue le lundi 4 janvier, faite depuis'])
verifier('Date déplacée, retirée, opération abandonnée', [
  echeance('acte', '2027-01-04', { dates: { date_acte_prevue: '2027-01-22' } }), echeance('acte', '2027-01-04', { dates: { date_acte_prevue: null } }),
  echeance('acte', '2027-01-04', { statut: 'abandonnee', dates: { date_acte_prevue: '2027-01-04' } }),
], ['Acte prévu le lundi 4 janvier, nouvelle date : vendredi 22 janvier', 'Acte prévu le lundi 4 janvier, date retirée depuis', 'Acte prévu le lundi 4 janvier, opération abandonnée depuis'])
verifier('Jalon inconnu, date illisible : pas de page en panne', [echeance('autre', '2027-01-04'), echeance('acte', 'bientôt'), echeance('acte', null)],
  Array(3).fill('Une échéance de dossier approche'))
const suivie = (chargeId: string | null) => contenuNotification({
  ...n('echeance', { jalon: 'acte', date: '2027-01-04' }), destinataireId: LUCAS, operation: { etape: 'compromis', statut: 'en_cours', chargeId, dates: { date_acte_prevue: '2027-01-04' } },
}, nomCompte, { jour: JOUR }).precision
verifier('Dossier d’un collègue : qui le suit ; le sien : rien', [suivie(QUENTIN), suivie(LUCAS), suivie(null)], [{ texte: 'Suivi par Quentin LEROY', alerte: false }, null, null])

// Tâches : lesquelles, pour quand, et ce qu'elles sont devenues
const tache = (i: number, t: Partial<TacheDossier> = {}): TacheDossier => ({
  id: `7a000000-0000-4000-8000-00000000000${i}`, clientId: 'c', operationId: 'o', modeleId: null, etape: 'compromis', titre: `Tâche ${i}`, description: null, roleCible: 'charge',
  rolePartenaire: null, assigneId: QUENTIN, echeance: '2027-01-08', echeanceRef: null, echeanceJours: null, echeanceAuto: true, statut: 'a_faire', traiteeLe: null, traiteePar: null,
  activiteSourceId: null, ordre: i, creePar: null, creeLe: '2026-12-31T08:00:00Z', clientNom: 'Martin Exemple', adresse: '5 rue de la Recette', operationStatut: 'en_cours', ...t,
})
const avecTaches = (type: string, donnees: Record<string, unknown>, taches: TacheDossier[], operation = true) =>
  ({ ...n(type, { taches: taches.map((t) => t.id), ...donnees }, operation), destinataireId: QUENTIN, taches })
const dire = (notification: NotificationATexte) => contenuNotification(notification, nomCompte, { jour: JOUR })
const confiee = (t: Partial<TacheDossier>) => dire(avecTaches('tache_attribuee', { auteur: ELOISE, titre: 'Ancien titre' }, [tache(1, { titre: 'Rappeler le syndic', ...t })]))
verifier('Tâche confiée : son titre d’aujourd’hui, et pour quand', [confiee({}).titre, confiee({}).precision],
  ['Eloïse MARTIN vous a confié une tâche : Rappeler le syndic', { texte: 'À faire pour le vendredi 8 janvier, dans 8\u00a0jours', alerte: false }])
verifier('… dépassée, sans date, qui attend une date du dossier', [confiee({ echeance: '2026-12-28' }), confiee({ echeance: null }), confiee({ echeance: null, echeanceRef: 'date_accord_pret', echeanceJours: 11 })].map((c) => c.precision),
  [{ texte: 'C’était pour le lundi 28 décembre, il y a 3\u00a0jours', alerte: true }, null, { texte: 'À faire après l’accord de prêt', alerte: false }])
verifier('… en standby : jamais en retard', confiee({ echeance: '2026-12-28', operationStatut: 'standby' }).precision, { texte: 'À faire pour le lundi 28 décembre, il y a 3\u00a0jours', alerte: false })
verifier('… faite, sans objet, passée à quelqu’un d’autre, retirée', [{ statut: 'faite' as const }, { statut: 'sans_objet' as const }, { assigneId: LUCAS }, { assigneId: null }].map((t) => confiee(t).precision?.texte),
  ['Faite depuis', 'Sans objet depuis', 'Confiée à Lucas ULMANN depuis', 'Retirée depuis'])
verifier('Tâche confiée, supprimée ou pas lue : le titre d’alors', dire({ ...n('tache_attribuee', { auteur: ELOISE, titre: 'Rappeler le syndic' }), destinataireId: QUENTIN, taches: [] }),
  { titre: 'Eloïse MARTIN vous a confié une tâche : Rappeler le syndic', dossier: '5 rue de la Recette, Martin Exemple', precision: null, taches: [], autres: 0 })
const lot = dire(avecTaches('taches_etape', { auteur: LUCAS, nb: 7 }, [
  tache(1, { echeance: '2026-12-28' }), tache(2), tache(3, { statut: 'faite' }), tache(4, { assigneId: ELOISE }), tache(5, { echeance: null, echeanceRef: 'date_accord_pret', echeanceJours: 3 })]))
verifier('Lot : le nombre et l’étape', lot.titre, '7 nouvelles tâches à faire (étape Compromis)')
verifier('Lot : chaque tâche, sa date ou ce qu’elle est devenue', lot.taches.map((t) => [t.titre, t.quand, t.ton, t.dossier]), [
  ['Tâche 1', 'retard de\u00a03\u00a0j', 'retard', null], ['Tâche 2', 'ven. 8 janv.', 'normal', null], ['Tâche 3', 'faite', 'reglee', null],
  ['Tâche 4', 'confiée à Eloïse MARTIN', 'reglee', null], ['Tâche 5', 'après l’accord de prêt', 'attente', null]])
verifier('Lot : les autres se comptent', lot.autres, 2)
verifier('Lot de plusieurs étapes, ou d’un client : pas d’étape', [
  dire(avecTaches('taches_etape', { nb: 2 }, [tache(1), tache(2, { etape: 'travaux' })])).titre, dire(avecTaches('taches_etape', { nb: 2 }, [tache(1, { etape: 'client' }), tache(2, { etape: 'client' })], false)).titre],
  ['2 nouvelles tâches à faire', '2 nouvelles tâches à faire'])
const seule = dire(avecTaches('taches_etape', { nb: 1 }, [tache(1, { titre: 'Relancer le notaire' })]))
verifier('Lot d’une seule tâche : son titre dans la phrase', [seule.titre, seule.precision?.texte, seule.taches], ['Nouvelle tâche à faire : Relancer le notaire', 'À faire pour le vendredi 8 janvier, dans 8\u00a0jours', []])
const duJour = dire({ ...avecTaches('taches_du_jour', { nb: 2, retard: 1, jour: JOUR }, [tache(1, { echeance: '2026-12-30' }), tache(2, { echeance: JOUR, adresse: null, operationId: null })], false), clientNom: null })
verifier('Tâches du jour : chacune avec son dossier', [duJour.titre, duJour.dossier, ...duJour.taches.map((t) => [t.titre, t.dossier, t.quand])],
  ['2 tâches à faire aujourd’hui, dont 1 en retard', null, ['Tâche 1', '5 rue de la Recette · Martin Exemple', 'hier'], ['Tâche 2', 'Martin Exemple', 'aujourd’hui']])
const uneDuJour = (t: Partial<TacheDossier>, retard: number) => {
  const c = dire({ ...avecTaches('taches_du_jour', { nb: 1, retard, jour: JOUR }, [tache(1, { titre: 'Relancer le notaire', ...t })], false), clientNom: null })
  return [c.titre, c.dossier, c.precision?.texte ?? null]
}
verifier('Une seule tâche du jour : titre, dossier, et la date si elle apprend quelque chose', [uneDuJour({ echeance: JOUR }, 0), uneDuJour({ echeance: '2026-12-28' }, 1), uneDuJour({ echeance: JOUR, statut: 'faite' }, 0)], [
  ['Tâche à faire aujourd’hui : Relancer le notaire', '5 rue de la Recette, Martin Exemple', null],
  ['Tâche en retard : Relancer le notaire', '5 rue de la Recette, Martin Exemple', 'C’était pour le lundi 28 décembre, il y a 3\u00a0jours'],
  ['Tâche à faire aujourd’hui : Relancer le notaire', '5 rue de la Recette, Martin Exemple', 'Faite depuis']])
verifier('Tâches citées : cinq au plus, identifiants seulement', [tachesCitees({ taches: [1, 2, 3, 4, 5, 6, 7].map((i) => tache(i).id) }).length, tachesCitees({ taches: ['x', 3, null, tache(1).id] }), tachesCitees({ taches: 'x' }), tachesCitees({})],
  [5, [tache(1).id], [], []])
verifier('Message à l’écran : trois tâches et leur date, les autres se comptent', [lignesDeSuite(lot, 3), lignesDeSuite(seule), lignesDeSuite(dire(n('mention', { auteur: ELOISE })))], [
  ['–\u00a0Tâche 1, retard\u00a0de\u00a03\u00a0j', '–\u00a0Tâche 2, ven.\u00a08\u00a0janv.', '–\u00a0Tâche 3, faite', 'Et 4 autres tâches'], ['À faire pour le vendredi 8 janvier, dans 8\u00a0jours'], []])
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
const complet = mailNotifications({ nom: 'Quentin LEROY' }, [
  { ...avecTaches('tache_attribuee', { auteur: ELOISE }, [tache(1, { titre: 'Rappeler le syndic', echeance: '2031-01-10' })]), lien: '/operations/o?tache=1' },
  { ...avecTaches('taches_etape', { nb: 7 }, [tache(1, { titre: '<b>Notaire</b>', echeance: '2031-01-10' }), tache(2, { echeance: null }), tache(3, { statut: 'faite' })]), lien: '/operations/o?onglet=a-faire' },
  { ...n('echeance', { jalon: 'limite_pret', date: '2031-01-10' }), destinataireId: LUCAS, operation: { etape: 'compromis', statut: 'en_cours', chargeId: QUENTIN, dates: { date_limite_pret: '2031-01-10' } }, lien: '/operations/o' },
], nomCompte, 'https://recette.example')
verifier('Mail : la tâche et sa date, la liste, l’échéance et qui la suit ; aucune date relative', complet.texte.split('\n').slice(2, -1), [
  'Eloïse MARTIN vous a confié une tâche : Rappeler le syndic · 5 rue de la Recette, Martin Exemple', 'À faire pour le vendredi 10 janvier 2031', 'https://recette.example/operations/o?tache=1', '',
  '7 nouvelles tâches à faire (étape Compromis) · 5 rue de la Recette, Martin Exemple', '–\u00a0<b>Notaire</b>, ven.\u00a010\u00a0janv.\u00a02031', '–\u00a0Tâche 2', '–\u00a0Tâche 3, faite', 'Et 4 autres tâches', 'https://recette.example/operations/o?onglet=a-faire', '',
  'Limite de prêt le vendredi 10 janvier 2031 : accord pas encore saisi · 5 rue de la Recette, Martin Exemple', 'Suivi par Quentin LEROY', 'https://recette.example/operations/o', ''])
verifier('Mail : titres des tâches échappés', [complet.html.includes('<b>Notaire'), complet.html.includes('–\u00a0&lt;b&gt;Notaire&lt;/b&gt;, ven.\u00a010\u00a0janv.\u00a02031')], [false, true])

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
    completer: async (notifications) => notifications.map((x) => (x.id === 3 ? { ...x, clientNom: 'Complété' } : x)),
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
  verifier('Celui de Lucas dit ce que la lecture complémentaire a rapporté', ok.envoyes[1].objet, 'Eloïse MARTIN vous a mentionné · Complété')
  verifier('Envois notés, par personne', ok.marques, [[[1, 2], true], [[3], true]])
  verifier('Bilan', [ok.bilan.reservees, ok.bilan.destinataires, ok.bilan.envoyes, ok.bilan.echecs.length, ok.bilan.simule], [3, 2, 2, 0, true])
  verifier('Clé d’idempotence du lot de Quentin', ok.envoyes[0].cle, cleLot([1, 2]))
  const ko = await scenario('lucas.test@capsul-france.com')
  verifier('Échec chez Lucas : noté comme échec (verrou levé), Quentin envoyé', ko.marques, [[[1, 2], true], [[3], false]])
  verifier('Échec dans le bilan', ko.bilan.echecs.map((e) => e.erreur), ['Resend 500'])
  const rien = await traiterMailsRapides({ ...{ reserver: async () => [], completer: async () => [], marquer: async () => undefined, nomsComptes: async () => new Map(), envoyer: async () => undefined } },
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
