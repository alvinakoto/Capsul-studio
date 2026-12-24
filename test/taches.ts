// Tâches (sprint 4), côté écran. Lancer avec : npx tsx test/taches.ts
//   1. Échéance : ce qu'on dit d'une date, d'une date qui manque, d'où elle vient, dates en un appui.
//   2. Ordre et groupes : la journée, la pastille, une opération, l'équipe.
//   3. « En faire une tâche » : titre, détail et personne d'après un commentaire.
//   4. Aide mise en forme, droits, erreurs.
//   5. Les 46 modèles de la migration : chaque échéance se dit, chaque rôle de partenaire existe.
// Données inventées, aucun accès à la base.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ETAPES, ROLES_PARTENAIRE_OPERATION, type Etape } from '../lib/data/suivi'
import {
  LIMITES_TACHE, blocsAide, choixDeDates, dateTache, dossierTache, jourCourt, nombreAujourdhui, origineEcheance, tacheDepuisCommentaire,
  tachesDuJour, tachesOperation, tachesParPersonne, trierTaches, type Tache, type TacheDossier,
} from '../lib/data/taches'
import type { Compte } from '../lib/supabase/charge'
import { EcritureRefusee } from '../lib/supabase/ecriture'
import { messageErreurTache, peutModifierTache, peutSupprimerTache } from '../lib/supabase/taches'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu), b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}
const NB = '\u00a0'

const JOUR = '2026-12-23'   // un mercredi
const tache = (id: string, m: Partial<TacheDossier> = {}): TacheDossier => ({
  id, clientId: 'c1', operationId: 'o1', modeleId: 'm', etape: 'compromis', titre: `Tâche ${id}`, description: null, roleCible: 'charge', rolePartenaire: null,
  assigneId: 'q', echeance: null, echeanceRef: 'date_etape', echeanceJours: 3, echeanceAuto: true, statut: 'a_faire', traiteeLe: null, traiteePar: null,
  activiteSourceId: null, ordre: 0, creePar: 'q', creeLe: '2026-12-01T10:00:00Z', clientNom: 'Mélanie Exemple', adresse: '1 rue X', operationStatut: 'en_cours', ...m,
})
const ids = (l: { id: string }[]) => l.map((t) => t.id).join('')

// ─── 1. Échéance ──────────────────────────────────────────────────────────────

const dite = (echeance: string | null, m: Partial<Tache> = {}, suspendue = false) => dateTache({ echeance, echeanceRef: null, echeanceJours: null, ...m }, JOUR, suspendue)
verifier('Passée, du jour, à venir', ['2026-12-20', '2026-12-22', JOUR, '2026-12-24', '2026-12-29', '2027-01-01'].map((d) => dite(d)?.texte),
  [`retard de${NB}3${NB}j`, 'hier', 'aujourd’hui', 'demain', 'mar. 29 déc.', 'ven. 1er janv.'])
verifier('En rouge : seulement une date passée', ['2026-12-20', '2026-12-22', JOUR, '2026-12-24'].map((d) => dite(d)?.ton), ['retard', 'retard', 'normal', 'normal'])
verifier('En standby, rien n’est en retard', dite('2026-12-20', {}, true), { texte: 'dim. 20 déc.', ton: 'normal' })
verifier('L’année au-delà de dix mois', [jourCourt('2027-10-10', JOUR), jourCourt('2027-12-10', JOUR)], ['dim. 10 oct.', 'ven. 10 déc. 2027'])
verifier('Sans date : ce qu’elle attend', [
  dite(null, { echeanceRef: 'date_accord_pret', echeanceJours: 11 }), dite(null, { echeanceRef: 'date_fin_travaux_prevue', echeanceJours: -2 }),
  dite(null, { echeanceRef: 'date_livraison_prevue', echeanceJours: 0 }), dite(null),
], [{ texte: 'après l’accord de prêt', ton: 'attente' }, { texte: 'avant la fin des travaux', ton: 'attente' }, { texte: 'avant la livraison', ton: 'attente' }, null])
const origine = (m: Partial<Tache>) => origineEcheance(tache('a', m))
verifier('D’où vient une échéance', [
  origine({}), origine({ echeanceJours: 1, etape: 'client' }), origine({ echeanceRef: 'date_fin_travaux_prevue', echeanceJours: -2 }), origine({ echeanceRef: 'date_livraison_prevue', echeanceJours: 0 }),
], ['3 jours après le compromis', '1 jour après la signature du contrat', '2 jours avant la fin des travaux', 'le même jour que la livraison'])
verifier('Changée à la main, ou libre : elle ne vient plus de rien', [origine({ echeanceAuto: false }), origine({ echeanceRef: null, etape: null })], [null, null])
verifier('Dates en un appui, un mercredi', choixDeDates(JOUR).map((c) => `${c.libelle} ${c.date}`), ['Aujourd’hui 2026-12-23', 'Demain 2026-12-24', 'Lundi 28 2026-12-28'])
verifier('… un lundi : celui d’après ; un dimanche : pas celui de demain ; le premier du mois',
  ['2026-12-28', '2026-12-27', '2027-01-29'].map((j) => choixDeDates(j)[2]), [{ libelle: 'Lundi 4', date: '2027-01-04' }, { libelle: 'Lundi 4', date: '2027-01-04' }, { libelle: 'Lundi 1er', date: '2027-02-01' }])

// ─── 2. Ordre et groupes ──────────────────────────────────────────────────────

verifier('Tri : échéance, puis la liste, puis l’ancienneté ; sans date en dernier', ids(trierTaches([
  tache('e'), tache('d', { echeance: '2026-12-30', ordre: 20 }), tache('c', { echeance: '2026-12-30', ordre: 16, creeLe: '2026-12-02T10:00:00Z' }),
  tache('b', { echeance: '2026-12-30', ordre: 16 }), tache('a', { echeance: '2026-12-01', ordre: 40 }),
])), 'abcde')
const JOURNEE = [
  tache('f'), tache('a', { echeance: '2026-12-20' }), tache('b', { echeance: JOUR }), tache('c', { echeance: '2026-12-24' }), tache('d', { echeance: '2026-12-30' }),
  tache('e', { echeance: '2026-12-31' }), tache('s', { echeance: '2026-12-01', operationStatut: 'standby' }), tache('t', { echeance: '2026-12-22', operationId: null, adresse: null, operationStatut: null }),
]
const g = tachesDuJour(JOURNEE, JOUR)
verifier('Journée : en retard, du jour, 7 jours compris, plus tard (standby et sans date compris)', [ids(g.retard), ids(g.jour), ids(g.semaine), ids(g.plusTard)], ['at', 'b', 'cd', 'sef'])
verifier('Pastille : en retard ou du jour, hors standby', nombreAujourdhui([...JOURNEE, tache('z', { echeance: JOUR, statut: 'faite' })], JOUR), 3)
verifier('Dossier d’une tâche', [dossierTache(tache('a')), dossierTache(tache('a', { adresse: null }))], ['1 rue X · Mélanie Exemple', 'Mélanie Exemple'])

const OP = [
  tache('a', { ordre: 16, echeance: '2026-12-26' }), tache('b', { ordre: 18, echeance: '2026-12-24' }), tache('c', { modeleId: null, etape: null, echeance: '2026-12-25' }),
  tache('d', { etape: 'offre_validee', ordre: 8 }), tache('e', { etape: 'sous_offre', ordre: 3 }), tache('f', { etape: 'travaux', ordre: 28 }),
  tache('g', { ordre: 17, statut: 'faite', traiteeLe: '2026-12-20T10:00:00Z' }), tache('h', { etape: 'offre_validee', ordre: 7, statut: 'sans_objet', traiteeLe: '2026-12-22T10:00:00Z' }),
]
const o = tachesOperation(OP, 'compromis')
verifier('Opération : l’étape en cours et les tâches libres d’abord', ids(o.aFaire), 'bca')
verifier('… le reste des autres étapes, dans l’ordre du dossier (passées et suivantes)', o.autres.map((x) => `${x.etape}:${ids(x.taches)}`), ['sous_offre:e', 'offre_validee:d', 'travaux:f'])
verifier('… les faites, les dernières d’abord', ids(o.traitees), 'hg')
verifier('Client : ses tâches n’ont pas d’étape d’opération', ids(tachesOperation([tache('x', { etape: 'client' })], 'compromis').aFaire), 'x')

const compte = (id: string, nom: string, actif = true, admin = false): Compte => ({ id, nom, email: '', role: admin ? 'admin' : 'charge', actif, fonctions: ['charge'], admin: admin && actif })
const EQUIPE = [compte('q', 'Quentin LEGRAND'), compte('e', 'Eloïse PERRIN'), compte('z', 'Enzo MARCHAND'), compte('v', 'Ancien TEST', false)]
const parPersonne = tachesParPersonne([
  tache('1', { echeance: JOUR }), tache('2', { assigneId: 'e', echeance: '2026-12-20' }), tache('3', { assigneId: null }), tache('4', { assigneId: 'v', echeance: JOUR }),
  tache('5', { assigneId: 'z', echeance: '2026-12-26' }), tache('6', { assigneId: 'z', statut: 'faite', echeance: '2026-12-01' }),
], EQUIPE, JOUR)
verifier('Équipe : à attribuer d’abord (ancien compte compris), puis qui a le plus de retard', parPersonne.map((p) => p.compte?.nom ?? 'à attribuer'),
  ['à attribuer', 'Eloïse PERRIN', 'Quentin LEGRAND', 'Enzo MARCHAND'])
verifier('… ses nombres', parPersonne.map((p) => [p.groupes.retard, p.groupes.jour, p.groupes.semaine, p.groupes.plusTard].map((l) => l.length).join('')), ['0101', '1000', '0100', '0010'])

// ─── 3. « En faire une tâche » ────────────────────────────────────────────────

const Q = '0a000000-0000-4000-8000-000000000003', E = '0a000000-0000-4000-8000-000000000005'
const COMPTES = [{ id: Q, nom: 'Quentin LEGRAND', actif: true }, { id: E, nom: 'Enzo MARCHAND', actif: true }]
verifier('Commentaire court : la mention du début devient la personne', tacheDepuisCommentaire(`<@${E}> peux-tu rappeler le syndic ?`, COMPTES),
  { titre: 'Peux-tu rappeler le syndic ?', description: '', assigneId: E })
verifier('Une mention au milieu garde le nom', tacheDepuisCommentaire(`Voir avec <@${E}> pour les cotes`, COMPTES), { titre: 'Voir avec Enzo pour les cotes', description: '', assigneId: E })
verifier('Sans mention : personne', tacheDepuisCommentaire('Clés à récupérer', COMPTES), { titre: 'Clés à récupérer', description: '', assigneId: null })
verifier('Plusieurs lignes : la première en titre, tout en détail', tacheDepuisCommentaire(`<@${Q}>,\n\nrappeler le notaire\nIl attend les pièces.`, COMPTES),
  { titre: 'Rappeler le notaire', description: 'rappeler le notaire\nIl attend les pièces.', assigneId: Q })
const long = tacheDepuisCommentaire(`Le client ${'demande encore une précision '.repeat(12)}`, COMPTES)
verifier('Texte long : titre coupé entre deux mots, texte entier en détail', [long.titre.length <= 121, long.titre.endsWith('…'), /\s…$/.test(long.titre), long.description.length > 200], [true, true, false, true])
verifier('Rien d’autre qu’une mention : titre à écrire', tacheDepuisCommentaire(`<@${Q}>`, COMPTES), { titre: '', description: '', assigneId: Q })

// ─── 4. Aide, droits, erreurs ─────────────────────────────────────────────────

verifier('Aide : liste numérotée, début en gras, puis texte', blocsAide('1. Prêt : la condition.\n2. Sans titre\nÀ J+2, tout est demandé.'), [
  { type: 'liste', points: [{ titre: 'Prêt', texte: 'la condition.' }, { titre: null, texte: 'Sans titre' }] }, { type: 'texte', texte: 'À J+2, tout est demandé.' },
])
verifier('Aide : texte simple, retours à la ligne gardés', blocsAide('Un.\nDeux.'), [{ type: 'texte', texte: 'Un.\nDeux.' }])
const [q, e] = [compte('q', 'Q'), compte('e', 'E')]
verifier('Modifier : responsable, auteur, ou droit sur le dossier', [
  peutModifierTache({ assigneId: 'q', creePar: 'x' }, q, false), peutModifierTache({ assigneId: 'x', creePar: 'q' }, q, false), peutModifierTache({ assigneId: 'x', creePar: 'x' }, q, false),
  peutModifierTache({ assigneId: 'x', creePar: 'x' }, q, true), peutModifierTache({ assigneId: 'v', creePar: 'v' }, compte('v', 'V', false), true), peutModifierTache({ assigneId: 'q', creePar: 'q' }, null, true),
], [true, true, false, true, false, false])
verifier('Supprimer : une tâche libre, son auteur ou un admin', [
  peutSupprimerTache({ modeleId: null, creePar: 'e' }, e), peutSupprimerTache({ modeleId: null, creePar: 'e' }, q), peutSupprimerTache({ modeleId: null, creePar: 'e' }, compte('a', 'A', true, true)),
  peutSupprimerTache({ modeleId: 'm', creePar: 'e' }, compte('a', 'A', true, true)),
], [true, false, true, false])
verifier('Erreurs en français', [
  messageErreurTache({ code: 'P0001', message: 'compte_inactif' }), messageErreurTache({ code: '23514', message: 'violates check constraint "taches_titre_check"' }),
  messageErreurTache(new EcritureRefusee('Refus dit par l’écran.')), messageErreurTache({ code: '42501', message: 'acces_refuse' }),
], ['Cette personne n’a plus de compte actif : choisissez quelqu’un d’autre.', `La tâche fait de 1 à ${LIMITES_TACHE.titre} caractères.`, 'Refus dit par l’écran.',
  'Seuls ceux qui interviennent sur ce dossier et les admins préparent ses tâches. Rejoignez l’opération d’abord.'])

// ─── 5. Modèles de la migration ───────────────────────────────────────────────

const dossier = join(__dirname, '../supabase/migrations')
const sql = readFileSync(join(dossier, readdirSync(dossier).find((f) => f.endsWith('_v2_taches.sql'))!), 'utf8')
const modeles = [...sql.matchAll(/\('7ac4e000-[0-9a-f-]+', '([a-z_]+)\.([a-z0-9_]+)', '([a-z_]+)', (\d+),([\s\S]*?)'(charge|deco|travaux|gestion)', '(date_[a-z_]+)', (-?\d+), '\{([a-z,]+)\}', (true|false), (true|false), (null|'[a-z_]+')\)/g)]
  .map((m) => ({ etape: m[3] as Etape | 'client', ordre: Number(m[4]), ref: m[7], jours: Number(m[8]), partenaire: m[12].replace(/'/g, '') }))
verifier('Les 46 modèles, numérotés de 1 à 46', modeles.map((m) => m.ordre), Array.from({ length: 46 }, (_, i) => i + 1))
verifier('Leur étape existe', modeles.filter((m) => m.etape !== 'client' && !ETAPES.includes(m.etape)).length, 0)
verifier('Chaque échéance se dit', modeles.filter((m) => !origine({ etape: m.etape, echeanceRef: m.ref, echeanceJours: m.jours })), [])
verifier('Chaque échéance qui peut manquer dit ce qu’elle attend', modeles.filter((m) => m.ref !== 'date_etape' && !dite(null, { echeanceRef: m.ref, echeanceJours: m.jours })), [])
verifier('Les partenaires proposés sont des rôles connus', modeles.filter((m) => m.partenaire !== 'null' && !(ROLES_PARTENAIRE_OPERATION as readonly string[]).includes(m.partenaire)), [])

if (echecs) { console.error(`\n${echecs} échec(s) sur ${verifications} vérifications`); process.exit(1) }
console.log(`✅ Tâches : échéances, groupes, équipe, commentaire, droits, erreurs et modèles : ${verifications} vérifications, 0 échec`)
