// Opérations (v2, sprint 2). Lancer avec : npx tsx test/operations.ts
//   1. Les codes des opérations suivent les contraintes CHECK des migrations (statuts, motifs, natures, rôles,
//      financement), les dates et montants suivent les colonnes de la table, et les champs d'une ligne
//      « modification » du fil suivent le trigger c_operations_apres.
//   2. Feuille de changement d'étape : jalons et étape suivante.
//   3. Prochaine échéance d'un dossier et ses textes.
//   4. Textes du fil (lib/data/activites.ts).
//   5. Liens « Écrire », initiales, droits prévus, traduction des erreurs.
//   6. Modification rapide de la liste : contrôles de l'adresse et de la ville, report des colonnes écrites.
//   7. Liste des opérations (lib/data/listeOperations.ts) : recherche, tri par urgence, sections, dates à compléter.
// Lit les fichiers de supabase/migrations par leur nom : aucun accès à la base.

import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import {
  DATES_OPERATION, ETAPES, LIBELLES_DATE, LIBELLES_MONTANT, LIBELLES_MOTIF_ABANDON, LIBELLES_NATURE, LIBELLES_ROLE_INTERVENANT,
  LIBELLES_ROLE_PARTENAIRE, LIBELLES_STATUT_OPERATION, MODES_FINANCEMENT, MONTANTS_OPERATION, MOTIFS_ABANDON, MOTIFS_ABANDON_SAISIS,
  NATURES_OPERATION, ROLES_INTERVENANT, ROLES_INTERVENANT_SAISIS, ROLES_PARTENAIRE_OPERATION, STATUTS_OPERATION, etapeSuivante, jalon,
} from '../lib/data/suivi'
import { CHAMPS_MODIFICATION, dateCourte, texteEvenement, type ContexteFil } from '../lib/data/activites'
import {
  dateDeLaLigne, erreurAdresseOperation, erreurVilleAutre, fusionnerColonnes,
  initiales, joursEntre, liensEcrire, messageErreurOperation, peutChangerReferent, peutModifierOperation, prochaineEcheance,
  texteDerniereActivite, texteEcheance, type LigneTableau,
} from '../lib/supabase/operations'
import {
  AJOUTER_DATE, correspondOperation, datesACompleter, estEnRetard, sectionsUrgence, texteEcheanceCourt, trierParCloture, trierParUrgence,
} from '../lib/data/listeOperations'
import { EcritureRefusee } from '../lib/supabase/ecriture'
import type { Compte } from '../lib/supabase/charge'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}

// ─── 1. Codes, colonnes et champs du fil ──────────────────────────────────────

const DOSSIER = join(__dirname, '..', 'supabase', 'migrations')
function migration(suffixe: string): string {
  const fichiers = readdirSync(DOSSIER).filter((f) => f.endsWith(suffixe))
  if (fichiers.length !== 1) throw new Error(`${fichiers.length} fichier(s) *${suffixe} dans supabase/migrations`)
  return readFileSync(join(DOSSIER, fichiers[0]), 'utf8')
}
function table(sql: string, nom: string): string {
  const debut = sql.indexOf(`create table ${nom} (`)
  if (debut < 0) throw new Error(`table ${nom} introuvable`)
  return sql.slice(debut, sql.indexOf('\n);', debut))
}
const valeurs = (liste: string) => [...liste.matchAll(/'([^']*)'/g)].map((m) => m[1])
function codes(texte: string, colonne: string): string[] {
  const trouve = texte.match(new RegExp(`check \\(${colonne} in \\(([^)]*)\\)`))
  if (!trouve) throw new Error(`contrainte de ${colonne} introuvable`)
  return valeurs(trouve[1])
}

const squelette = migration('_v2_squelette.sql')
// Définition en vigueur du trigger du fil : la dernière migration qui le remplace
const derniereDefinitionTrigger = readdirSync(DOSSIER).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()
  .map((f) => readFileSync(join(DOSSIER, f), 'utf8')).filter((t) => t.includes('function private.operations_apres()')).pop() ?? ''
// Colonnes date ajoutées à operations après le squelette (alter table ... add column ... date)
const datesAjoutees = readdirSync(DOSSIER).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()
  .flatMap((f) => [...readFileSync(join(DOSSIER, f), 'utf8').matchAll(/alter table public\.operations add column ([a-z_0-9]+) date;/g)].map((m) => m[1]))
const operations = table(squelette, 'public.operations')
const membres = table(squelette, 'public.operation_membres')
const partenaires = table(squelette, 'public.operation_partenaires')
const activites = table(squelette, 'public.activites')

verifier('Statuts : contrainte operations.statut', [...STATUTS_OPERATION], codes(operations, 'statut'))
verifier('Libellés des statuts', Object.keys(LIBELLES_STATUT_OPERATION), [...STATUTS_OPERATION])
verifier('Motifs : contrainte operations.motif_abandon', [...MOTIFS_ABANDON], codes(operations, 'motif_abandon'))
verifier('Motifs saisis : sans « archivé dans Notion »', MOTIFS_ABANDON_SAISIS, MOTIFS_ABANDON.filter((m) => m !== 'archive_notion'))
verifier('Libellés des motifs', Object.keys(LIBELLES_MOTIF_ABANDON), [...MOTIFS_ABANDON])
verifier('Natures : contrainte operations.nature', [...NATURES_OPERATION], codes(operations, 'nature'))
verifier('Libellés des natures', Object.keys(LIBELLES_NATURE), [...NATURES_OPERATION])
verifier('Financement : contrainte operations.financement_mode', [...MODES_FINANCEMENT], codes(operations, 'financement_mode'))
verifier('Rôles des intervenants : contrainte operation_membres.role', [...ROLES_INTERVENANT], codes(membres, 'role'))
verifier('Rôles saisis : sans le référent', ROLES_INTERVENANT_SAISIS.includes('charge' as never), false)
verifier('Libellés des rôles des intervenants', Object.keys(LIBELLES_ROLE_INTERVENANT), [...ROLES_INTERVENANT])
verifier('Rôles des partenaires : contrainte operation_partenaires.role', [...ROLES_PARTENAIRE_OPERATION], codes(partenaires, 'role'))
verifier('Libellés des rôles des partenaires', Object.keys(LIBELLES_ROLE_PARTENAIRE), [...ROLES_PARTENAIRE_OPERATION])

const colonnes = [...operations.matchAll(/^\s+([a-z_0-9]+) (date|numeric\(12,2\))/gm)]
verifier('Dates : colonnes date de operations, squelette et migrations suivantes (sans date_cloture)',
  [...DATES_OPERATION].sort(), [...colonnes.filter((c) => c[2] === 'date' && c[1] !== 'date_cloture').map((c) => c[1]), ...datesAjoutees].sort())
verifier('Dates ajoutées après le squelette', datesAjoutees, ['date_compromis_prevue'])
verifier('Montants : colonnes numeric(12,2) de operations, dans l’ordre', [...MONTANTS_OPERATION],
  colonnes.filter((c) => c[2] !== 'date').map((c) => c[1]))
verifier('Libellés des dates', Object.keys(LIBELLES_DATE), [...DATES_OPERATION])
verifier('Libellés des montants', Object.keys(LIBELLES_MONTANT), [...MONTANTS_OPERATION])

const tableauTrigger = derniereDefinitionTrigger.match(/where n\.key = any \(array\[([\s\S]*?)\]\)/)
verifier('Champs d’une ligne « modification » : ceux du trigger, dans l’ordre', [...CHAMPS_MODIFICATION],
  tableauTrigger ? valeurs(tableauTrigger[1]) : null)

// Chaque événement écrit par la base a un texte (sauf le titre générique)
const evenements = codes(activites, 'evenement')
const ctxVide: ContexteFil = { nomCompte: () => null, nomPartenaire: () => null, nomVille: () => null, nomFiche: () => null, nomClient: () => null }
verifier('Tous les événements de la base ont un texte',
  evenements.filter((e) => texteEvenement({ evenement: e, auteurId: null, donnees: {} }, ctxVide).titre === 'Événement'), [])

// ─── 2. Feuille de changement d'étape ─────────────────────────────────────────

verifier('Jalon de Compromis', jalon('compromis', 'locatif'),
  { evenement: 'date_compromis', prevues: ['date_limite_pret', 'date_acte_prevue'] })
verifier('Jalon d’Offre validée', jalon('offre_validee', 'locatif'), { evenement: 'date_offre_validee', prevues: ['date_compromis_prevue'] })
verifier('Jalon d’Acte', jalon('acte_authentique', 'rp'), { evenement: 'date_acte', prevues: ['date_debut_travaux'] })
verifier('Jalon de Travaux', jalon('travaux', 'locatif'), { evenement: 'date_debut_travaux', prevues: ['date_fin_travaux_prevue'] })
verifier('Jalon de Décoration', jalon('decoration', 'locatif'), { evenement: 'date_fin_travaux', prevues: ['date_livraison_prevue'] })
verifier('Terminée, locatif : date de livraison', jalon('terminee', 'locatif').evenement, 'date_livraison')
verifier('Terminée, achat-revente : date de revente', jalon('terminee', 'marchand').evenement, 'date_revente')
verifier('Retour à Sous offre : aucune date', jalon('sous_offre', 'locatif'), { evenement: null, prevues: [] })
verifier('Étape suivante de Compromis', etapeSuivante('compromis'), 'acte_authentique')
verifier('Aucune étape après Terminée', etapeSuivante('terminee'), null)
verifier('Chaque étape sauf la dernière a une suivante', ETAPES.slice(0, -1).every((e) => etapeSuivante(e) !== null), true)

// ─── 3. Échéances ─────────────────────────────────────────────────────────────

const AUJ = '2026-12-05'
const base: Pick<LigneTableau, 'etape' | 'statut' | 'dateLimitePret' | 'dateAccordPret' | 'dateActePrevue' | 'dateActe'
  | 'dateFinTravauxPrevue' | 'dateLivraisonPrevue' | 'prochaineEcheance'> = {
  etape: 'compromis', statut: 'en_cours', dateLimitePret: null, dateAccordPret: null, dateActePrevue: null, dateActe: null,
  dateFinTravauxPrevue: null, dateLivraisonPrevue: null, prochaineEcheance: null,
}
verifier('joursEntre', joursEntre('2026-12-05', '2026-12-14'), 9)
verifier('Prêt dans 9 j', texteEcheance(prochaineEcheance({ ...base, dateLimitePret: '2026-12-14', dateActePrevue: '2027-02-01' }, AUJ)!),
  'Prêt dans 9 j')
verifier('Prêt à moins de 7 jours : en rouge', prochaineEcheance({ ...base, dateLimitePret: '2026-12-10' }, AUJ)?.alerte, true)
verifier('Prêt à 9 jours : pas encore en rouge', prochaineEcheance({ ...base, dateLimitePret: '2026-12-14' }, AUJ)?.alerte, false)
verifier('Prêt accordé : l’acte prévu prend le relais',
  texteEcheance(prochaineEcheance({ ...base, dateLimitePret: '2026-12-14', dateAccordPret: '2026-12-01', dateActePrevue: '2027-01-15' }, AUJ)!),
  'Acte dans 41 j')
verifier('Acte dépassé : en rouge', prochaineEcheance({ ...base, dateActePrevue: '2026-12-02' }, AUJ),
  { libelle: 'Acte', date: '2026-12-02', cle: 'date_acte_prevue', jours: -3, alerte: true })
verifier('Texte d’une échéance dépassée', texteEcheance({ libelle: 'Acte', date: '2026-12-02', cle: 'date_acte_prevue', jours: -3, alerte: true }), 'Acte dépassé de 3 j')
verifier('Texte féminin', texteEcheance({ libelle: 'Livraison', date: '2026-12-02', cle: 'date_livraison_prevue', jours: -1, alerte: true }), 'Livraison dépassée de 1 j')
verifier('Aujourd’hui et demain', [0, 1].map((jours) => texteEcheance({ libelle: 'Prêt', date: AUJ, cle: 'date_limite_pret', jours, alerte: true })),
  ['Prêt aujourd’hui', 'Prêt demain'])
verifier('Après l’acte, la limite de prêt ne compte plus',
  prochaineEcheance({ ...base, etape: 'travaux', dateLimitePret: '2026-12-10', dateFinTravauxPrevue: '2027-03-01' }, AUJ)?.libelle, 'Fin des travaux')
verifier('Décoration : livraison prévue',
  prochaineEcheance({ ...base, etape: 'decoration', dateFinTravauxPrevue: '2026-12-08', dateLivraisonPrevue: '2027-01-10' }, AUJ)?.libelle, 'Livraison')
verifier('Une tâche plus proche passe devant',
  prochaineEcheance({ ...base, dateLimitePret: '2026-12-20', prochaineEcheance: '2026-12-07' }, AUJ)?.libelle, 'Tâche')
verifier('Offre validée : compromis prévu', texteEcheance(prochaineEcheance({ ...base, etape: 'offre_validee', dateCompromisPrevue: '2026-12-11' }, AUJ)!),
  'Compromis dans 6 j')
verifier('Compromis prévu dépassé : en rouge', prochaineEcheance({ ...base, etape: 'offre_validee', dateCompromisPrevue: '2026-12-01' }, AUJ)?.alerte, true)
verifier('Après le compromis, le compromis prévu ne compte plus',
  prochaineEcheance({ ...base, dateCompromisPrevue: '2026-12-06', dateActePrevue: '2027-02-01' }, AUJ)?.libelle, 'Acte')
verifier('Opération terminée : aucune échéance', prochaineEcheance({ ...base, statut: 'terminee', dateLimitePret: '2026-12-10' }, AUJ), null)
verifier('Standby : l’échéance reste visible', prochaineEcheance({ ...base, statut: 'standby', dateLimitePret: '2026-12-10' }, AUJ)?.libelle, 'Prêt')
// Modification rapide : la date modifiée depuis une liste est la colonne qui porte l'échéance
verifier('Colonne de chaque échéance', [
  prochaineEcheance({ ...base, etape: 'offre_validee', dateCompromisPrevue: '2026-12-11' }, AUJ)?.cle,
  prochaineEcheance({ ...base, dateLimitePret: '2026-12-14', dateActePrevue: '2027-02-01' }, AUJ)?.cle,
  prochaineEcheance({ ...base, dateActePrevue: '2027-02-01' }, AUJ)?.cle,
  prochaineEcheance({ ...base, etape: 'travaux', dateFinTravauxPrevue: '2027-03-01' }, AUJ)?.cle,
  prochaineEcheance({ ...base, etape: 'decoration', dateLivraisonPrevue: '2027-01-10' }, AUJ)?.cle,
  prochaineEcheance({ ...base, prochaineEcheance: '2026-12-07' }, AUJ)?.cle,
], ['date_compromis_prevue', 'date_limite_pret', 'date_acte_prevue', 'date_fin_travaux_prevue', 'date_livraison_prevue', null])
verifier('Dernière activité aujourd’hui', texteDerniereActivite('2026-12-05T08:00:00Z', AUJ), 'Dernière activité aujourd’hui')
verifier('Dernière activité il y a 3 j', texteDerniereActivite('2026-12-02T08:00:00Z', AUJ), 'Dernière activité il y a 3 j')
verifier('Dernière activité : heure de Paris (23 h 30 UTC le 4 = le 5 à Paris)', texteDerniereActivite('2026-12-04T23:30:00Z', AUJ),
  'Dernière activité aujourd’hui')
verifier('Sans activité', texteDerniereActivite(null, AUJ), null)

// ─── 4. Textes du fil ─────────────────────────────────────────────────────────

const ctx: ContexteFil = {
  nomCompte: (id) => ({ q: 'Quentin TEST', e: 'Eloïse TEST', f: 'Florian TEST' } as Record<string, string>)[id] ?? null,
  nomPartenaire: (id) => (id === 'vanetys' ? 'VANETYS' : null),
  nomVille: (id) => (id === 'reims' ? 'Reims' : null),
  nomFiche: (id) => (id === 'fiche1' ? '12 rue de l’Essai' : null),
  nomClient: (id) => (id === 'c2' ? 'Martin Exemple' : null),
}
const texte = (evenement: string, donnees: Record<string, unknown>, auteurId: string | null = 'q') =>
  texteEvenement({ evenement, auteurId, donnees }, ctx)
verifier('Opération créée', texte('operation_creee', { etape: 'sous_offre', statut: 'en_cours', charge: 'q' }),
  { titre: 'Opération créée, étape Sous offre', details: ['Référent : Quentin TEST'] })
verifier('Étape', texte('etape', { etape: ['compromis', 'acte_authentique'] }).titre, 'Étape : Compromis → Acte authentique')
verifier('Abandon avec motif', texte('statut', { statut: ['en_cours', 'abandonnee'], motif: 'offre_refusee' }),
  { titre: 'Statut : En cours → Abandonnée', details: ['Motif : Offre refusée'] })
verifier('Référent changé', texte('charge', { charge: ['q', 'e'] }).titre, 'Référent : Quentin TEST → Eloïse TEST')
verifier('Une date modifiée : sur une ligne', texte('modification', { date_acte_prevue: ['2027-03-12', '2027-03-26'] }),
  { titre: 'Acte prévu : 12/03/2027 → 26/03/2027', details: [] })
verifier('Plusieurs champs : dans l’ordre du trigger, montants en euros',
  texte('modification', { prix_achat: [140000, 141000.5], date_compromis: [null, '2026-12-05'], ville_id: [null, 'reims'] }),
  {
    titre: '3 informations modifiées',
    details: ['Ville : vide → Reims', 'Compromis : vide → 05/12/2026', 'Prix d’achat : 140\u202f000 € → 141\u202f001 €'],
  })
verifier('Rattachement à un autre client', texte('modification', { client_id: ['c1', 'c2'] }).titre, 'Client : un autre client → Martin Exemple')
verifier('Exploitations', texte('modification', { exploitations: [[], ['lld', 'lcd']] }).titre, 'Exploitation : aucune → LLD, LCD')
verifier('Fusion', texte('modification', { fusion: { source_id: 'c1', source_nom: 'Mathilde et Paul' } }).titre,
  'Client « Mathilde et Paul » fusionné dans ce client')
verifier('Client créé avec son chargé', texte('client_cree', { statut: 'libre', charge: 'e' }), { titre: 'Client créé', details: ['Chargé : Eloïse TEST'] })
verifier('Statut du client', texte('statut_client', { statut: ['libre', 'sous_proposition'] }).titre, 'Statut du client : Libre → Sous proposition')
verifier('Chargé du client, depuis aucun', texte('client_charge', { charge: [null, 'q'] }).titre, 'Chargé du client : personne → Quentin TEST')
verifier('Rejoindre', texte('membre_ajoute', { user_id: 'f', role: 'suivi' }, 'f').titre, 'A rejoint l’opération (Suivi)')
verifier('Intervenant ajouté par un autre', texte('membre_ajoute', { user_id: 'f', role: 'travaux' }, 'q').titre,
  'Intervenant ajouté : Florian TEST (Travaux)')
verifier('Quitter', texte('membre_retire', { user_id: 'f', role: 'suivi' }, 'f').titre, 'A quitté l’opération (Suivi)')
verifier('Partenaire ajouté', texte('partenaire_ajoute', { partenaire_id: 'vanetys', role: 'courtier' }).titre,
  'Partenaire ajouté : VANETYS (Courtier)')
verifier('Fiche liée', texte('fiche_liee', { fiche_id: 'fiche1', ancien_client: null }), { titre: 'Fiche liée : 12 rue de l’Essai', details: [] })
verifier('Compte disparu', texte('charge', { charge: ['zz', null] }).titre, 'Référent : un ancien compte → personne')
verifier('Opération reprise de Notion : sans détail', texte('import_notion', { notion_ref: 'suivi_projets:x', base: 'suivi_projets' }, null),
  { titre: 'Repris de Notion', details: [] })
verifier('Interaction client reprise : type, texte et auteur dans Notion',
  texteEvenement({ evenement: 'import_notion', auteurId: null, donnees: { type: 'Appel client', cree_par: 'Lucas ULMANN' }, contenu: 'Appel du 3 mars\n\nIl cherche un T3.' }, ctx),
  { titre: 'Repris de Notion : Appel client', details: ['Appel du 3 mars', 'Il cherche un T3.', 'Saisi dans Notion par Lucas ULMANN'] })
verifier('Date courte', dateCourte('2026-03-26'), '26/03/2026')

// ─── 5. Liens, initiales, droits, erreurs ─────────────────────────────────────

verifier('Écrire : mailto et Outlook, adresses dédoublonnées',
  liensEcrire(['a@exemple.fr', 'b@exemple.fr', 'a@exemple.fr'], '12 rue X, Reims'),
  {
    mailto: 'mailto:a@exemple.fr,b@exemple.fr?subject=12%20rue%20X%2C%20Reims',
    outlook: 'https://outlook.office.com/mail/deeplink/compose?to=a%40exemple.fr%2Cb%40exemple.fr&subject=12%20rue%20X%2C%20Reims',
  })
verifier('Écrire : sans adresse, aucun lien', liensEcrire([], 'objet'), null)
verifier('Écrire : sans objet', liensEcrire(['a@exemple.fr'], '')?.mailto, 'mailto:a@exemple.fr')
verifier('Initiales', ['Quentin TEST', 'Eloïse', 'Jean-Marc DURAND', ''].map(initiales), ['QT', 'EL', 'JD', '?'])

const compte = (id: string, role = 'charge', actif = true): Compte => ({ id, nom: id, email: '', role, actif, fonctions: ['charge'], admin: role === 'admin' && actif })
const comptes = [compte('q'), compte('e'), compte('admin', 'admin'), compte('parti', 'charge', false)]
verifier('Le chargé du client modifie', peutModifierOperation('q', comptes[0], comptes, false), true)
verifier('Un collègue ne modifie pas', peutModifierOperation('q', comptes[1], comptes, false), false)
verifier('Un intervenant d’une opération du client modifie', peutModifierOperation('q', comptes[1], comptes, true), true)
verifier('Un admin modifie', peutModifierOperation('q', comptes[2], comptes, false), true)
verifier('Client dont le chargé est parti : tout le monde', peutModifierOperation('parti', comptes[1], comptes, false), true)
verifier('Compte inactif : jamais', peutModifierOperation('parti', compte('x', 'charge', false), comptes, true), false)
verifier('Référent en place : un intervenant ne le remplace pas', peutChangerReferent('q', comptes[1], comptes, true), false)
verifier('Référent : lui-même', peutChangerReferent('q', comptes[0], comptes, true), true)
verifier('Référent parti : qui peut modifier en désigne un', peutChangerReferent('parti', comptes[1], comptes, true), true)

const erreur = (code: string, message: string) => ({ code, message, details: '' })
const cas: [string, unknown, RegExp][] = [
  ['motif réservé', erreur('P0001', 'motif_reserve_reprise'), /réservé à la reprise/],
  ['client changé par un non-admin', erreur('P0001', 'changement_client_reserve'), /Seuls les admins/],
  ['référent inactif', erreur('P0001', 'compte_inactif'), /référent n’a plus de compte actif/],
  ['réattribution', erreur('P0001', 'reattribution_reservee'), /référent en place/],
  ['référent obligatoire', erreur('23514', 'new row for relation "operations" violates check constraint "operations_referent_check"'), /toujours un référent/],
  ['ville en double', erreur('23514', 'violates check constraint "operations_ville_check"'), /pas les deux/],
  ['ville trop courte', erreur('23514', 'violates check constraint "operations_ville_autre_check"'), /La ville fait de 2 à 80/],
  ['lien WhatsApp', erreur('23514', 'violates check constraint "operations_lien_whatsapp_check"'), /chat\.whatsapp\.com/],
  ['déjà intervenant', erreur('23505', 'duplicate key value violates unique constraint "operation_membres_pkey"'), /intervient déjà/],
  ['fiche déjà retenue', erreur('23505', 'violates unique constraint "operations_fiche_id_key"'), /autre opération/],
  ['fiche retenue', erreur('23503', 'violates foreign key constraint "operations_fiche_du_client"'), /ne change pas de client/],
  ['RLS', erreur('42501', 'new row violates row-level security policy for table "operations"'), /Rejoignez-la/],
  ['réseau (repli sur les messages des clients)', erreur('', 'TypeError: Failed to fetch'), /Connexion impossible/],
]
for (const [libelle, err, attendu] of cas) {
  const message = messageErreurOperation(err)
  verifier(`Erreur traduite : ${libelle}`, attendu.test(message) ? 'ok' : message, 'ok')
}
verifier('Écriture refusée : message du module', messageErreurOperation(new EcritureRefusee('Refusée.')), 'Refusée.')

// ─── 6. Modification rapide de la liste (docs/v2/modification-rapide) ─────────

verifier('Adresse : trop courte, trop longue, correcte', [
  erreurAdresseOperation(' 1 '), erreurAdresseOperation('x'.repeat(201)), erreurAdresseOperation('12 rue de Vesle'),
], ['L’adresse fait de 3 à 200 caractères.', 'L’adresse fait de 3 à 200 caractères.', null])
verifier('Ville hors catalogue : trop courte, correcte', [erreurVilleAutre(' A '), erreurVilleAutre('Albi')],
  ['La ville fait de 2 à 80 caractères.', null])
{
  const ligne: LigneTableau = {
    id: 'o1', clientId: 'c1', clientNom: 'Martin', adresse: '12 rue X', villeId: 'reims', villeNom: 'Reims', typeBien: 'T2',
    nature: 'locatif', exploitations: ['lld'], projetSupp: false, etape: 'compromis', statut: 'en_cours', motifAbandon: null,
    chargeId: 'q', dateOffreValidee: '2026-10-01', dateCompromis: '2026-11-02', dateCompromisPrevue: null, dateLimitePret: '2026-12-20',
    dateAccordPret: null, dateActePrevue: '2027-01-15', dateActe: null, dateFinTravauxPrevue: null, dateLivraisonPrevue: null,
    dateCloture: null, repriseNotion: false, prochaineEcheance: null, tachesOuvertes: 0, tachesEnRetard: 0, derniereActivite: null,
    creeLe: '2026-10-01T10:00:00Z', modifieLe: '2026-11-02T10:00:00Z',
  }
  const villes = [{ id: 'reims', nom: 'Reims' }, { id: 'troyes', nom: 'Troyes' }]
  const apres = fusionnerColonnes(ligne, { adresse: '14 rue X', ville_id: 'troyes', ville_autre: null, date_acte_prevue: '2027-02-01', charge_id: 'e' }, villes)
  verifier('Report : adresse, ville du catalogue, acte prévu, référent',
    [apres.adresse, apres.villeId, apres.villeNom, apres.dateActePrevue, apres.chargeId], ['14 rue X', 'troyes', 'Troyes', '2027-02-01', 'e'])
  verifier('Report : le reste ne bouge pas', [apres.dateLimitePret, apres.typeBien, apres.projetSupp], ['2026-12-20', 'T2', false])
  verifier('Report : la ligne d’origine est intacte', ligne.adresse, '12 rue X')
  const horsCatalogue = fusionnerColonnes(ligne, { ville_id: null, ville_autre: 'Albi' }, villes)
  verifier('Report : ville hors catalogue', [horsCatalogue.villeId, horsCatalogue.villeNom], [null, 'Albi'])
  const sansVille = fusionnerColonnes(ligne, { ville_id: null, ville_autre: null }, villes)
  verifier('Report : ville vidée', [sansVille.villeId, sansVille.villeNom], [null, null])
  verifier('Report : date vidée, type et projet supp.', (({ dateLimitePret, typeBien, projetSupp }) => [dateLimitePret, typeBien, projetSupp])(
    fusionnerColonnes(ligne, { date_limite_pret: null, type_bien: null, projet_supp: true }, villes)), [null, null, true])
  verifier('Date de la ligne derrière une échéance', [dateDeLaLigne(ligne, 'date_limite_pret'), dateDeLaLigne(ligne, 'date_acte_prevue'), dateDeLaLigne(ligne, 'date_revente')],
    ['2026-12-20', '2027-01-15', null])
}

// ─── 7. Liste des opérations : recherche, urgences, dates à compléter ─────────

{
  const op = (m: Partial<LigneTableau>): LigneTableau => ({
    id: m.adresse ?? 'x', clientId: 'c1', clientNom: 'Mélanie Exemple', adresse: '1 rue X', villeId: null, villeNom: 'Châlons-en-Champagne',
    typeBien: null, nature: 'locatif', exploitations: [], projetSupp: false, etape: 'compromis', statut: 'en_cours', motifAbandon: null,
    chargeId: null, dateOffreValidee: null, dateCompromis: null, dateCompromisPrevue: null, dateLimitePret: null, dateAccordPret: null,
    dateActePrevue: null, dateActe: null, dateFinTravauxPrevue: null, dateLivraisonPrevue: null, dateCloture: null, dateDebutTravaux: null,
    comptant: false, repriseNotion: false, prochaineEcheance: null, tachesOuvertes: 0, tachesEnRetard: 0, derniereActivite: null,
    creeLe: '2026-10-01T10:00:00Z', modifieLe: '2026-11-02T10:00:00Z', ...m,
  })
  const cherche = (q: string) => correspondOperation(op({ adresse: '76 boulevard Pasteur' }), q)
  verifier('Recherche : adresse, ville et client, sans accents ni casse, mots dans le désordre',
    ['pasteur', 'CHALONS', 'melanie', 'exemple 76', 'champagne pasteur', '  '].map(cherche), [true, true, true, true, true, true])
  verifier('Recherche : un mot qui manque suffit à écarter', ['pasteur dupont', 'troyes'].map(cherche), [false, false])

  const retard = op({ adresse: 'A', etape: 'travaux', dateFinTravauxPrevue: '2026-11-29' })
  const plusEnRetard = op({ adresse: 'B', etape: 'decoration', dateLivraisonPrevue: '2026-11-20', statut: 'standby' })
  const bientot = op({ adresse: 'C', dateLimitePret: '2026-12-14' })
  const loin = op({ adresse: 'D', dateActePrevue: '2027-03-01' })
  const sans = op({ adresse: 'E', etape: 'sous_offre' })
  const tache = op({ adresse: 'F', dateActePrevue: '2027-03-01', tachesEnRetard: 1 })
  const adresses = (l: LigneTableau[]) => l.map((o) => o.adresse).join('')
  verifier('Tri : la plus dépassée d’abord, sans échéance en dernier', adresses(trierParUrgence([sans, loin, bientot, retard, plusEnRetard], AUJ)), 'BACDE')
  verifier('Tri : à échéance égale, par adresse, 2 avant 10',
    trierParUrgence([op({ adresse: '10 rue X' }), op({ adresse: '2 rue X' })], AUJ).map((o) => o.adresse), ['2 rue X', '10 rue X'])
  verifier('En retard : échéance dépassée (standby compris) ou tâche en retard',
    [retard, plusEnRetard, bientot, loin, sans, tache].map((o) => estEnRetard(o, AUJ)), [true, true, false, false, false, true])
  verifier('En retard : pas le jour même', estEnRetard(op({ dateActePrevue: AUJ }), AUJ), false)
  verifier('En retard : jamais une opération terminée', estEnRetard(op({ statut: 'terminee', etape: 'terminee', dateLivraisonPrevue: '2026-01-01' }), AUJ), false)
  verifier('Sections par urgence', sectionsUrgence([sans, loin, bientot, retard, plusEnRetard, tache], AUJ).map((s) => [s.titre, adresses(s.lignes)]),
    [['En retard', 'BAF'], ['Dans les 30 jours', 'C'], ['Plus tard', 'D'], ['Sans échéance', 'E']])
  verifier('Sections : 30 jours compris, 31 non, section vide absente',
    sectionsUrgence([op({ adresse: 'T', dateActePrevue: '2027-01-04' }), op({ adresse: 'U', dateActePrevue: '2027-01-05' })], AUJ).map((s) => [s.cle, adresses(s.lignes)]),
    [['trente_jours', 'T'], ['plus_tard', 'U']])
  verifier('Terminées : la clôture la plus récente d’abord, sinon l’acte, sinon la création', adresses(trierParCloture([
    op({ adresse: 'A', dateCloture: '2026-03-01' }), op({ adresse: 'B', dateActe: '2026-11-01' }), op({ adresse: 'C', creeLe: '2025-01-01T00:00:00Z' }),
  ])), 'BAC')

  verifier('Dates à compléter, étape par étape', ETAPES.map((etape) => datesACompleter(op({ etape, statut: etape === 'terminee' ? 'terminee' : 'en_cours' }))), [
    [], ['date_compromis_prevue'], ['date_limite_pret', 'date_acte_prevue'], ['date_debut_travaux'], ['date_fin_travaux_prevue'], ['date_livraison_prevue'], [],
  ])
  verifier('Dates à compléter : saisies, plus rien', [
    datesACompleter(op({ dateLimitePret: '2026-12-14', dateActePrevue: '2027-02-01' })),
    datesACompleter(op({ etape: 'travaux', dateFinTravauxPrevue: '2027-02-01' })),
    datesACompleter(op({ etape: 'acte_authentique', dateDebutTravaux: '2027-01-10' })),
  ], [[], [], []])
  verifier('Limite de prêt : plus attendue si le prêt est accordé ou l’achat comptant', [
    datesACompleter(op({ dateAccordPret: '2026-12-01' })), datesACompleter(op({ comptant: true })),
  ], [['date_acte_prevue'], ['date_acte_prevue']])
  verifier('Début des travaux inconnu (lecture à part manquante) : rien n’est réclamé', datesACompleter(op({ etape: 'acte_authentique', dateDebutTravaux: undefined })), [])
  verifier('Chaque date réclamée a son bouton', ETAPES.flatMap((e) => jalon(e, 'locatif').prevues).filter((d) => !AJOUTER_DATE[d]), [])
  verifier('Acte signé : le début des travaux devient l’échéance, puis ne compte plus une fois les travaux commencés', [
    prochaineEcheance(op({ etape: 'acte_authentique', dateDebutTravaux: '2026-12-17', dateFinTravauxPrevue: '2027-03-01' }), AUJ)?.cle,
    prochaineEcheance(op({ etape: 'travaux', dateDebutTravaux: '2026-12-01', dateFinTravauxPrevue: '2027-03-01' }), AUJ)?.cle,
  ], ['date_debut_travaux', 'date_fin_travaux_prevue'])
  verifier('Texte court des colonnes', [
    texteEcheanceCourt(prochaineEcheance(retard, AUJ)!), texteEcheanceCourt(prochaineEcheance(bientot, AUJ)!), texteEcheanceCourt(prochaineEcheance(op({ dateActePrevue: AUJ }), AUJ)!),
  ], ['Fin, retard\u00a0de\u00a06\u00a0j', 'Prêt dans\u00a09\u00a0j', 'Acte aujourd’hui'])
}

if (echecs > 0) {
  console.error(`\n${echecs} échec(s) sur ${verifications} vérifications`)
  process.exit(1)
}
console.log(`✅ Opérations : codes, jalons, échéances, fil, liens, droits, erreurs, modification rapide et liste : ${verifications} vérifications, 0 échec`)
