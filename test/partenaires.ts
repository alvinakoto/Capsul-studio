// Partenaires (écran Partenaires, docs/v2/partenaires/README.md). Lancer avec : npx tsx test/partenaires.ts
//   1. Les catégories et les rôles suivent les contraintes de la migration v2_squelette, les limites de saisie
//      celles de la table partenaires.
//   2. Rôle proposé selon la catégorie, apporteurs, contrôles de saisie.
//   3. Récapitulatif d'un partenaire.
// Lit les migrations par leur nom : aucun accès à la base.

import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { CATEGORIES_PARTENAIRE, ROLES_PARTENAIRE_OPERATION } from '../lib/data/suivi'
import {
  CATEGORIES_APPORTEUR, LIMITES_PARTENAIRE, apporteDesClients, erreurLienConvention, erreurNomPartenaire, erreurNotesPartenaire,
  intervientSurDesOperations, recapitulatif, roleParDefaut, type LienOperation, type OperationRecap,
} from '../lib/data/partenaires'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}

// ─── 1. Base ──────────────────────────────────────────────────────────────────

const DOSSIER = join(__dirname, '..', 'supabase', 'migrations')
const squelette = readFileSync(join(DOSSIER, readdirSync(DOSSIER).find((f) => f.endsWith('_v2_squelette.sql'))!), 'utf8')
const table = (nom: string) => squelette.slice(squelette.indexOf(`create table public.${nom} (`), squelette.indexOf('\n);', squelette.indexOf(`create table public.${nom} (`)))
const codes = (sql: string, avant: string) => [...sql.slice(sql.indexOf(avant)).split(']')[0].split(')')[0].matchAll(/'([a-z_]+)'/g)].map((m) => m[1])

const partenaires = table('partenaires')
verifier('Catégories = contrainte de partenaires.categories', codes(partenaires, 'categories <@ array['), [...CATEGORIES_PARTENAIRE])
verifier('Rôles = contrainte de operation_partenaires.role', codes(table('operation_partenaires'), 'role in ('), [...ROLES_PARTENAIRE_OPERATION])
verifier('Nom de 2 à 120 caractères, comme la table', /between (\d+) and (\d+)/.exec(partenaires)?.slice(1).map(Number), [LIMITES_PARTENAIRE.nomMin, LIMITES_PARTENAIRE.nom])
verifier('Notes de 2 000 caractères au plus, comme la table', Number(/char_length\(notes\) <= (\d+)/.exec(partenaires)?.[1]), LIMITES_PARTENAIRE.notes)
verifier('Lien de convention en https, comme la table', partenaires.includes("lien_convention ~ '^https://'"), true)
verifier('Catégories des apporteurs connues', CATEGORIES_APPORTEUR.every((c) => (CATEGORIES_PARTENAIRE as readonly string[]).includes(c)), true)

// ─── 2. Rôles, apporteurs, saisie ─────────────────────────────────────────────

verifier('Courtier → courtier', roleParDefaut(['courtier']), 'courtier')
verifier('Assurance → assurance emprunteur', roleParDefaut(['assurance']), 'assurance_emprunteur')
verifier('CGP puis courtier → courtier (première catégorie qui a un rôle)', roleParDefaut(['cgp', 'courtier']), 'courtier')
verifier('Ameublement → autre', roleParDefaut(['ameublement']), 'autre')
verifier('Sans catégorie → autre', roleParDefaut([]), 'autre')
verifier('Chaque rôle proposé existe', CATEGORIES_PARTENAIRE.every((c) => (ROLES_PARTENAIRE_OPERATION as readonly string[]).includes(roleParDefaut([c]))), true)
verifier('CGP : apporte des clients, n’intervient pas', [apporteDesClients(['cgp']), intervientSurDesOperations(['cgp'])], [true, false])
verifier('CGP et courtier : les deux', [apporteDesClients(['cgp', 'courtier']), intervientSurDesOperations(['cgp', 'courtier'])], [true, true])
verifier('Sans catégorie : opérations seulement', [apporteDesClients([]), intervientSurDesOperations([])], [false, true])

verifier('Nom vide refusé', erreurNomPartenaire('   ') !== null, true)
verifier('Nom d’un caractère refusé', erreurNomPartenaire(' A ') !== null, true)
verifier('Nom de 2 caractères accepté', erreurNomPartenaire('AB'), null)
verifier('Nom de 121 caractères refusé', erreurNomPartenaire('x'.repeat(121)) !== null, true)
verifier('Lien vide accepté', erreurLienConvention('  '), null)
verifier('Lien https accepté', erreurLienConvention(' https://capsulfrance.sharepoint.com/:b:/s/x '), null)
verifier('Lien http refusé', erreurLienConvention('http://exemple.fr') !== null, true)
verifier('Lien avec une espace refusé', erreurLienConvention('https://exemple.fr/a b') !== null, true)
verifier('Notes de 2 001 caractères refusées', erreurNotesPartenaire('x'.repeat(2001)) !== null, true)

// ─── 3. Récapitulatif ─────────────────────────────────────────────────────────

const op = (id: string, clientId: string, statut: OperationRecap['statut'], m: Partial<OperationRecap> = {}): OperationRecap =>
  ({ id, clientId, statut, commissionCourtier: null, retroCommissionTravaux: null, montantPret: null, ...m })
const operations = new Map([
  op('o1', 'c1', 'terminee', { commissionCourtier: 2400, montantPret: 180000 }),
  op('o2', 'c2', 'en_cours', { montantPret: 95000.5 }),
  op('o3', 'c3', 'standby'),
  op('o4', 'c4', 'abandonnee', { retroCommissionTravaux: 1200 }),
  op('o5', 'c1', 'en_cours'),
].map((o) => [o.id, o]))
const lien = (operationId: string, partenaireId: string, role: LienOperation['role']): LienOperation => ({ operationId, partenaireId, role, ajouteLe: '2026-12-21T10:00:00Z' })
const liens = [
  lien('o1', 'vanetys', 'courtier'), lien('o2', 'vanetys', 'courtier'), lien('o3', 'vanetys', 'courtier'),
  lien('o3', 'vanetys', 'assurance_emprunteur'), lien('o4', 'travaux', 'entreprise_travaux'),
  lien('invisible', 'vanetys', 'courtier'),
]
const apporteurs = new Map<string, string | null>([['c1', 'cgp'], ['c3', 'cgp'], ['c2', 'autre']])

const v = recapitulatif('vanetys', liens, operations, apporteurs)
verifier('Opérations comptées une fois, invisibles ignorées', v.operations, 3)
verifier('En cours (standby compris), terminées, abandonnées', [v.enCours, v.terminees, v.abandonnees], [2, 1, 0])
verifier('Par rôle, du plus fréquent au moins fréquent', v.parRole, [{ role: 'courtier', n: 3 }, { role: 'assurance_emprunteur', n: 1 }])
verifier('Commission du courtier : total et opérations renseignées', v.commissionCourtier, { total: 2400, renseignes: 1, sur: 3 })
verifier('Montant des prêts au centime', v.montantPrets, { total: 275000.5, renseignes: 2, sur: 3 })
verifier('Pas de rétro-commission sans rôle travaux', v.retroCommissions, null)
verifier('Un courtier n’apporte aucun client ici', [v.clientsApportes, v.operationsApportees], [0, 0])

const t = recapitulatif('travaux', liens, operations, apporteurs)
verifier('Entreprise de travaux : rétro-commissions', t.retroCommissions, { total: 1200, renseignes: 1, sur: 1 })
verifier('Entreprise de travaux : ni commission ni prêts', [t.commissionCourtier, t.montantPrets], [null, null])

const c = recapitulatif('cgp', liens, operations, apporteurs)
verifier('CGP : clients apportés et leurs opérations', [c.clientsApportes, c.operationsApportees], [2, 3])
verifier('CGP : aucune opération en propre', c.operations, 0)

const vide = recapitulatif('inconnu', liens, operations, apporteurs)
verifier('Partenaire sans rien', [vide.operations, vide.clientsApportes, vide.commissionCourtier], [0, 0, null])

if (echecs > 0) {
  console.error(`\n${echecs} échec(s) sur ${verifications} vérifications.`)
  process.exit(1)
}
console.log(`✓ Partenaires : ${verifications} vérifications.`)
