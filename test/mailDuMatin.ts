/**
 * Mail du matin (v2, sprint 4) : lancer avec `npx tsx test/mailDuMatin.ts`.
 *   1. Contenu (lib/data/mailDuMatin.ts) : tâches en retard et du jour, échéances, partie des admins, point du lundi,
 *      objet, rien à dire.
 *   2. Mail : textes, liens absolus, HTML échappé, dix lignes au plus.
 *   3. Envoi (lib/serveur/mailDuMatin.ts) : heure de Paris, une fois par personne, échec retenté, clé d'idempotence.
 * Aucun accès à la base ni au réseau : les dépendances sont simulées.
 */

import { composerMatin, estLundi, mailDuMatin, type DonneesMatin } from '../lib/data/mailDuMatin'
import type { RoleIntervenant } from '../lib/data/suivi'
import type { TacheDossier } from '../lib/data/taches'
import { heureDuMatin, traiterMatin, type DependancesMatin, type LectureMatin } from '../lib/serveur/mailDuMatin'
import type { MailAEnvoyer } from '../lib/serveur/envoi'
import type { LigneTableau } from '../lib/supabase/operations'
import { decalerJours } from '../lib/utils/dates'
import { cheminInterne } from '../lib/utils/suite'

let echecs = 0, verifications = 0
function verifier(libelle: string, obtenu: unknown, attendu: unknown) {
  verifications++
  const a = JSON.stringify(obtenu), b = JSON.stringify(attendu)
  if (a !== b) { echecs++; console.error(`✗ ${libelle}\n    obtenu  : ${a}\n    attendu : ${b}`) }
}

const JOUR = '2026-12-23'   // un mercredi
const dans = (n: number) => decalerJours(JOUR, n)
const op = (id: string, surcharge: Partial<LigneTableau> = {}): LigneTableau => ({
  id, clientId: 'c', clientNom: `Client ${id}`, adresse: `${id} rue X`, villeId: null, villeNom: 'Reims', typeBien: null, nature: 'locatif', exploitations: [], projetSupp: false,
  etape: 'travaux', statut: 'en_cours', motifAbandon: null, chargeId: 'q', dateOffreValidee: null, dateCompromisPrevue: null, dateCompromis: null, dateLimitePret: null,
  dateAccordPret: null, dateActePrevue: null, dateActe: null, dateFinTravauxPrevue: null, dateLivraisonPrevue: null, dateCloture: null, dateDebutTravaux: null, comptant: false,
  repriseNotion: false, tachesOuvertes: 0, tachesAPreparer: false, derniereActivite: `${JOUR}T08:00:00Z`, creeLe: '2026-06-01T08:00:00Z', modifieLe: '2026-06-01T08:00:00Z', ...surcharge,
} as LigneTableau)
const tache = (id: string, echeance: string | null, surcharge: Partial<TacheDossier> = {}): TacheDossier => ({
  id, clientId: 'c', operationId: 'o', modeleId: null, etape: null, titre: `Tâche ${id}`, description: null, roleCible: null, rolePartenaire: null, assigneId: 'q', echeance, echeanceRef: null,
  echeanceJours: null, echeanceAuto: false, statut: 'a_faire', traiteeLe: null, traiteePar: null, activiteSourceId: null, ordre: 0, creePar: null, creeLe: '2026-12-01T08:00:00Z',
  clientNom: 'Mélanie Exemple', adresse: '39 bis quai de la Marne', operationStatut: 'en_cours', ...surcharge,
})
const roles = (...l: [string, RoleIntervenant][]) => new Map(l)
const base: DonneesMatin = { jour: JOUR, operations: [], roles: new Map(), taches: [], equipe: null }

// ─── 1. Contenu ───────────────────────────────────────────────────────────────

const OPS = [op('76', { dateFinTravauxPrevue: dans(-24) }), op('141', { dateFinTravauxPrevue: dans(3) }), op('9', { dateFinTravauxPrevue: dans(16) }), op('95', { dateFinTravauxPrevue: dans(-2), chargeId: 'l' })]
const TACHES = [tache('b', JOUR), tache('a', dans(-1)), tache('c', dans(4)), tache('d', null), tache('s', dans(-9), { operationStatut: 'standby' })]
const moi = composerMatin({ ...base, operations: OPS, roles: roles(['76', 'charge'], ['141', 'charge'], ['9', 'charge']), taches: TACHES })!
verifier('Objet : en retard, puis du jour', moi.objet, 'Votre journée : 1 tâche en retard, 1 pour aujourd’hui')
verifier('À faire : le retard daté, le jour non ; ni standby, ni sans date', moi.sections[0], {
  titre: 'À faire',
  lignes: [
    { titre: 'Tâche a', detail: '39 bis quai de la Marne', quand: 'hier', alerte: true, lien: '/operations/o?tache=a' },
    { titre: 'Tâche b', detail: '39 bis quai de la Marne', quand: null, alerte: false, lien: '/operations/o?tache=b' },
  ],
  suite: '1 tâche dans les 7 jours.',
})
verifier('Échéances : les miennes, dépassées puis dans les 15 jours', moi.sections[1], {
  titre: 'Échéances',
  lignes: [
    { titre: 'Fin des travaux', detail: '76 rue X', quand: 'retard de 24 j', alerte: true, lien: '/operations/76' },
    { titre: 'Fin des travaux', detail: '141 rue X', quand: 'dans 3 j', alerte: false, lien: '/operations/141' },
  ],
})
verifier('Retards et dates, dits de la même façon partout', [
  ...composerMatin({ ...base, taches: [tache('a', dans(-9)), tache('b', dans(-1))] })!.sections[0].lignes, ...composerMatin({ ...base, equipe: null,
    operations: [-2, -1, 0, 1, 2].map((n) => op(`${n}`, { dateFinTravauxPrevue: dans(n) })), roles: roles(...[-2, -1, 0, 1, 2].map((n) => [`${n}`, 'charge'] as [string, RoleIntervenant])) })!.sections[0].lignes,
].map((l) => l.quand), ['retard de 9 j', 'hier', 'retard de 2 j', 'hier', 'aujourd’hui', 'demain', 'dans 2 j'])
verifier('Pas de partie équipe pour un chargé', moi.sections.length, 2)
const objet = (d: Partial<DonneesMatin>) => composerMatin({ ...base, ...d })?.objet ?? null
verifier('Objets', [
  objet({ taches: [tache('a', JOUR), tache('b', JOUR)] }), objet({ taches: [tache('a', dans(-3)), tache('b', dans(-1))] }),
  objet({ operations: OPS, roles: roles(['76', 'charge'], ['141', 'charge']) }), objet({ operations: OPS, roles: roles(['141', 'charge']) }),
], ['Votre journée : 2 tâches pour aujourd’hui', 'Votre journée : 2 tâches en retard', 'Votre journée : 1 échéance dépassée, 1 à venir', 'Votre journée : 1 échéance à venir'])
verifier('Rien à dire : pas de mail (rien du jour, tâches de la semaine seulement, dossiers des autres)', [
  objet({}), objet({ taches: [tache('c', dans(4))] }), objet({ operations: OPS }),
], [null, null, null])
verifier('Tâche d’un client : son nom, et sa fiche', composerMatin({ ...base, taches: [tache('x', JOUR, { operationId: null, adresse: null, operationStatut: null })] })!.sections[0].lignes[0],
  { titre: 'Tâche x', detail: 'Mélanie Exemple', quand: null, alerte: false, lien: '/clients/c?tache=x' })
const beaucoup = composerMatin({ ...base, taches: Array.from({ length: 13 }, (_, i) => tache(`t${i + 10}`, JOUR)) })!
verifier('Dix lignes au plus, le reste se compte', [beaucoup.sections[0].lignes.length, beaucoup.sections[0].suite, beaucoup.objet], [10, 'Et 3 autres.', 'Votre journée : 13 tâches pour aujourd’hui'])

// Admins
const nomCompte = (id: string) => ({ q: 'Quentin LEGRAND', l: 'Lucas FONTAINE' } as Record<string, string>)[id] ?? null
const equipe = { aAttribuer: 0, nomCompte, semaine: null }
const chef = composerMatin({ ...base, operations: OPS, roles: roles(['95', 'charge']), taches: [tache('a', JOUR)], equipe: { ...equipe, aAttribuer: 4 } })!
verifier('Admin : sa journée d’abord, puis l’équipe', chef.sections.map((s) => s.titre), ['À faire', 'Échéances', 'L’équipe', 'Échéances de l’équipe'])
verifier('… l’objet reste le sien', chef.objet, 'Votre journée : 1 tâche pour aujourd’hui')
verifier('… l’équipe : étapes, et ce que personne n’a', chef.sections[2], { titre: 'L’équipe', lignes: [{ titre: '4 tâches à attribuer', lien: '/aujourdhui' }], intro: '4 opérations ouvertes : 4 en Travaux.' })
verifier('… les échéances des autres, avec leur référent, sans répéter les siennes', chef.sections[3].lignes.map((l) => `${l.detail} : ${l.quand}`), ['76 rue X · Quentin LEGRAND : retard de 24 j', '141 rue X · Quentin LEGRAND : dans 3 j'])
verifier('Admin sans rien à lui : l’objet parle de l’équipe', objet({ operations: OPS, equipe: { ...equipe, aAttribuer: 1 } }), 'L’équipe ce matin : 2 échéances dépassées, 1 à venir, 1 tâche à attribuer')
verifier('Admin, rien à signaler : pas de mail, même avec des opérations ouvertes', objet({ operations: [op('1')], equipe }), null)
const lundi = composerMatin({ ...base, operations: [op('1', { derniereActivite: `${dans(-34)}T09:00:00Z` }), op('2', { derniereActivite: `${dans(-20)}T09:00:00Z` }), op('3', { derniereActivite: null, creeLe: `${dans(-21)}T09:00:00Z` }), op('4', { statut: 'standby', derniereActivite: `${dans(-90)}T09:00:00Z` })],
  equipe: { ...equipe, semaine: { clientsSansCharge: 25, clientsACompleter: 1, mailsEnEchec: 1, mailsClients: 1, incidents: 2 } } })!
verifier('Lundi : clients à traiter, mails et incidents', lundi.sections[0].lignes.map((l) => l.titre), ['25 clients sans chargé', '1 client à compléter', 'Un mail à un client n’est peut-être pas parti cette semaine', 'Un mail rapide n’a pas pu partir cette semaine', '2 incidents des automatismes cette semaine'])
verifier('… dossiers sans activité depuis 21 jours, le plus ancien d’abord, hors standby', lundi.sections[1], { titre: 'Sans activité depuis 21 jours', lignes: [
  { titre: '1 rue X', detail: 'Client 1 · Quentin LEGRAND', quand: '34 j', lien: '/operations/1' }, { titre: '3 rue X', detail: 'Client 3 · Quentin LEGRAND', quand: '21 j', lien: '/operations/3' },
] })
verifier('… objet', lundi.objet, 'L’équipe ce matin : 2 dossiers sans activité')
verifier('Lundi sans dossier endormi ni échéance', objet({ operations: [op('1')], equipe: { ...equipe, semaine: { clientsSansCharge: 1, clientsACompleter: 0, mailsEnEchec: 0, mailsClients: 0, incidents: 0 } } }), 'L’équipe ce matin : le point de la semaine')
verifier('Le lundi', [estLundi('2026-12-21'), estLundi(JOUR), estLundi('2026-06-22')], [true, false, true])

// ─── 2. Mail ──────────────────────────────────────────────────────────────────

const mail = mailDuMatin(moi, 'Quentin LEGRAND', 'https://studio.capsul-france.com/')
verifier('Texte', mail.texte.split('\n').slice(0, 9), ['Bonjour Quentin,', '', 'À FAIRE', '- Tâche a, 39 bis quai de la Marne : hier', '  https://studio.capsul-france.com/operations/o?tache=a',
  '- Tâche b, 39 bis quai de la Marne', '  https://studio.capsul-france.com/operations/o?tache=b', '1 tâche dans les 7 jours.', ''])
verifier('Fin du texte', mail.texte.split('\n').slice(-3), ['Ouvrir ma journée : https://studio.capsul-france.com/aujourdhui', '', 'Rien ne part quand il n’y a rien à dire.'])
const piege = mailDuMatin(composerMatin({ ...base, taches: [tache('x', JOUR, { titre: '<img src=x onerror=alert(1)> & "Cie"' })] })!, null, 'https://recette.example')
verifier('HTML : titres échappés, liens absolus', [piege.html.includes('<img'), piege.html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;Cie&quot;'), piege.html.includes('href="https://recette.example/operations/o?tache=x"'), piege.html.includes('<p style="margin:0 0 16px">Bonjour,</p>')], [false, true, true, true])
verifier('Ni montant ni image', [/€|<img/.test(mail.html)], [false])

verifier('Lien ouvert sans session : la connexion y ramène, vers une page de Studio seulement', [
  '/operations/o?tache=a', '/', '//ailleurs.example', '/\\ailleurs.example', 'https://ailleurs.example', 'javascript:alert(1)', '/a\nb', `/${'x'.repeat(600)}`, '', null,
].map(cheminInterne), ['/operations/o?tache=a', '/', null, null, null, null, null, null, null, null])

// ─── 3. Envoi ─────────────────────────────────────────────────────────────────

verifier('Heure : lundi à 7 h 29, 7 h 30, 11 h 59, midi (hiver)', ['06:29', '06:30', '10:59', '11:00'].map((h) => heureDuMatin(new Date(`2026-12-21T${h}:00Z`))), [false, true, true, false])
verifier('Heure d’été', ['05:29', '05:30', '09:59', '10:00'].map((h) => heureDuMatin(new Date(`2026-06-22T${h}:00Z`))), [false, true, true, false])
verifier('Pas le week-end', ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'].map((j) => heureDuMatin(new Date(`${j}T08:00:00Z`))), [true, false, false, true])

const comptes = [['q', 'Quentin LEGRAND', false, true], ['l', 'Lucas FONTAINE', true, true], ['e', 'Eloïse PERRIN', false, true], ['v', 'Ancien TEST', false, false]]
  .map(([id, nom, admin, actif]) => ({ id, nom, email: `${id}@capsul-france.com`, admin, actif })) as LectureMatin['comptes']
async function envoi(servis: string[], echecPour: string | null) {
  const envoyes: MailAEnvoyer[] = []
  const notes: [string, boolean][] = []
  const dep: DependancesMatin = {
    lire: async () => ({ comptes, servis: new Set(servis), operations: OPS, taches: [tache('a', JOUR), tache('n', JOUR, { assigneId: null })], semaine: null,
      intervenants: [{ operationId: '76', compteId: 'q', role: 'charge' }, { operationId: '95', compteId: 'l', role: 'charge' }] }),
    noter: async (compte, vide) => { notes.push([compte, vide]) },
    envoyer: async (m) => { if (m.a === echecPour) throw new Error('Resend 500'); envoyes.push(m) },
  }
  return { bilan: await traiterMatin(dep, { origine: 'https://studio.example', simule: true, jour: JOUR }), envoyes, notes }
}
async function principal() {
  const un = await envoi([], null)
  verifier('Un mail à qui a quelque chose à lire', un.envoyes.map((m) => [m.a, m.objet]), [['q@capsul-france.com', 'Votre journée : 1 tâche pour aujourd’hui'], ['l@capsul-france.com', 'Votre journée : 1 échéance dépassée']])
  verifier('… et l’équipe pour l’admin seulement', un.envoyes.map((m) => m.texte.includes('1 tâche à attribuer')), [false, true])
  verifier('Chacun est noté, Eloïse sans mail ; pas l’ancien compte', un.notes, [['q', false], ['l', false], ['e', true]])
  verifier('Clé d’idempotence : la personne et le jour', un.envoyes[0].cle, 'capsul-matin-2026-12-23-q')
  verifier('Bilan', { ...un.bilan, objets: un.bilan.objets.length }, { aServir: 3, envoyes: 2, vides: 1, echecs: [], simule: true, objets: 2 })
  const deux = await envoi(['q', 'l', 'e'], null)
  verifier('Second passage : personne à servir', [deux.bilan.aServir, deux.envoyes.length, deux.notes.length], [0, 0, 0])
  const rate = await envoi([], 'q@capsul-france.com')
  verifier('Échec : pas noté, donc retenté au passage suivant ; les autres partent', [rate.notes, rate.bilan.echecs], [[['l', false], ['e', true]], [{ destinataire: 'q', erreur: 'Resend 500' }]])
  const suite = await envoi(['l', 'e'], null)
  verifier('Passage suivant : seulement qui n’a rien reçu', suite.envoyes.map((m) => m.a), ['q@capsul-france.com'])

  if (echecs) { console.error(`\n${echecs} échec(s) sur ${verifications} vérifications`); process.exit(1) }
  console.log(`✅ Mail du matin : contenu, équipe, lundi, textes, heures et envoi : ${verifications} vérifications, 0 échec`)
}
void principal()
