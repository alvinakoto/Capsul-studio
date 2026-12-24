// « Aujourd'hui » et la recherche unique (lot 3 de la reprise de l'interface). Lancer avec : npx tsx test/aujourdhui.ts
//   1. Dossiers du jour (lib/data/aujourdhui.ts) : en retard, dans les 15 jours, dates à compléter, selon le rôle.
//   2. Pastille du menu et date du jour.
//   3. Recherche unique (lib/data/rechercheGlobale.ts) : rang, groupes, téléphone, limite.
//   4. Derniers dossiers (lib/data/recents.ts) : ordre, doublons, nom à jour, valeur illisible écartée.
// Données inventées, aucun accès à la base.

import { JOURS_A_VENIR, dossiersDuJour, jourDeLaSemaine, texteAttente } from '../lib/data/aujourdhui'
import { chercherPartout, indexer, lienTrouvable, premiers, type Trouvable } from '../lib/data/rechercheGlobale'
import { MAX_RECENTS, noter, oublier, validerRecents, type Recent } from '../lib/data/recents'
import type { RoleIntervenant } from '../lib/data/suivi'
import type { LigneTableau } from '../lib/supabase/operations'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}

// ─── 1. Dossiers du jour ──────────────────────────────────────────────────────

const AUJ = '2026-12-23'
const ligne = (id: string, d: Partial<LigneTableau>): LigneTableau => ({
  id, clientId: 'c', clientNom: 'Client', adresse: `${id} rue A`, villeId: null, villeNom: 'Reims', typeBien: null, nature: 'locatif',
  exploitations: [], projetSupp: false, etape: 'travaux', statut: 'en_cours', motifAbandon: null, chargeId: 'q',
  dateOffreValidee: null, dateCompromis: null, dateCompromisPrevue: null, dateLimitePret: null, dateAccordPret: null,
  dateActePrevue: null, dateActe: null, dateFinTravauxPrevue: null, dateLivraisonPrevue: null, dateCloture: null,
  dateDebutTravaux: null, comptant: false, repriseNotion: false, tachesOuvertes: 0, tachesAPreparer: false,
  derniereActivite: null, creeLe: '2026-06-01T10:00:00Z', modifieLe: '2026-12-01T10:00:00Z', ...d,
} as LigneTableau)

const OPS = [
  ligne('1', { etape: 'travaux', dateFinTravauxPrevue: '2026-11-29', dateLivraisonPrevue: '2027-02-01' }),                   // retard 24 j
  ligne('2', { etape: 'travaux', dateFinTravauxPrevue: '2026-12-16', dateLivraisonPrevue: '2027-02-01' }),                   // retard 7 j
  ligne('3', { etape: 'travaux', dateFinTravauxPrevue: '2026-12-26', dateLivraisonPrevue: '2027-02-01' }),                   // dans 3 j
  ligne('4', { etape: 'decoration', dateLivraisonPrevue: '2026-12-19' }),                                                     // retard 4 j
  ligne('5', { etape: 'decoration', dateLivraisonPrevue: '2027-01-07' }),                                                     // dans 15 j
  ligne('6', { etape: 'decoration', dateLivraisonPrevue: '2027-01-08' }),                                                     // dans 16 j
  ligne('7', { etape: 'decoration' }),                                                                                        // livraison à compléter
  ligne('8', { etape: 'compromis', dateLimitePret: '2026-12-23', dateActePrevue: '2027-02-10' }),                             // prêt aujourd'hui
  ligne('9', { etape: 'compromis', dateActePrevue: '2027-02-10', dateAccordPret: '2026-12-01' }),                             // rien
  ligne('10', { etape: 'offre_validee' }),                                                                                    // compromis à compléter
  ligne('11', { etape: 'terminee', statut: 'terminee', dateLivraisonPrevue: '2026-01-01' }),
  ligne('12', { etape: 'travaux', statut: 'abandonnee', dateFinTravauxPrevue: '2026-01-01' }),
  ligne('13', { etape: 'travaux', statut: 'standby', dateFinTravauxPrevue: '2026-12-01', dateLivraisonPrevue: '2027-02-01' }), // standby, retard 22 j
  ligne('14', { etape: 'acte_authentique', dateDebutTravaux: '2026-12-28' }),                                                 // début dans 5 j
]
const ids = (l: LigneTableau[]) => l.map((o) => o.id)
const pour = (role: RoleIntervenant, liste = OPS) => dossiersDuJour(OPS, new Map(liste.map((o) => [o.id, role])), AUJ)

const equipe = dossiersDuJour(OPS, null, AUJ)
verifier('Équipe : en retard, le plus ancien d’abord, standby compris', ids(equipe.retard), ['1', '13', '2', '4'])
verifier('Équipe : dans les 15 jours, aujourd’hui et le 15e jour compris, le 16e non', ids(equipe.venir), ['8', '3', '14', '5'])
verifier('… 15 jours', JOURS_A_VENIR, 15)
verifier('Équipe : dates à compléter, les dossiers les plus avancés d’abord', ids(equipe.dates), ['7', '10'])
const sansListe = OPS.map((o) => ({ ...o, tachesAPreparer: ['2', '6', '8', '11'].includes(o.id) }))
verifier('Listes à préparer : dossiers ouverts, les plus pressés d’abord', ids(dossiersDuJour(sansListe, null, AUJ).aPreparer), ['2', '8', '6'])
verifier('… chacun, ceux dont il est le référent', ids(dossiersDuJour(sansListe, new Map([['2', 'suivi'], ['6', 'charge'], ['8', 'deco']]), AUJ).aPreparer), ['6'])
verifier('Terminée et abandonnée : jamais', [...equipe.retard, ...equipe.venir, ...equipe.dates].some((o) => o.id === '11' || o.id === '12'), false)

const charge = pour('charge')
verifier('Référent de tout : comme l’équipe', [ids(charge.retard), ids(charge.venir), ids(charge.dates)], [ids(equipe.retard), ids(equipe.venir), ids(equipe.dates)])
verifier('Qui suit un dossier voit la même chose que le référent', ids(pour('suivi').retard), ids(equipe.retard))
verifier('Seulement les dossiers où j’interviens', ids(pour('charge', [OPS[1], OPS[2]]).retard), ['2'])
verifier('Aucun dossier : rien', pour('charge', []), { aPreparer: [], retard: [], venir: [], dates: [] })

const deco = pour('deco')
verifier('Déco : en retard, ses dossiers en déco seulement', ids(deco.retard), ['4'])
verifier('Déco : dans les 15 jours, ses livraisons et les travaux qui finissent', ids(deco.venir), ['3', '5'])
verifier('Déco : à compléter, la livraison seulement', ids(deco.dates), ['7'])

const travaux = pour('travaux')
verifier('Travaux : en retard, les chantiers', ids(travaux.retard), ['1', '13', '2'])
verifier('Travaux : dans les 15 jours, début et fin de chantier', ids(travaux.venir), ['3', '14'])
verifier('Travaux : pas les dates des autres étapes', ids(travaux.dates), [])

// ─── 2. Pastille et date ──────────────────────────────────────────────────────

verifier('Pastille : mentions et retards', texteAttente(2, 0, 1), '2 mentions, 1 dossier en retard')
verifier('Pastille : tâches comprises', [texteAttente(1, 3, 2), texteAttente(0, 1, 0)], ['1 mention, 3 tâches à faire, 2 dossiers en retard', '1 tâche à faire'])
verifier('Pastille : une mention seule', texteAttente(1, 0, 0), '1 mention')
verifier('Pastille : rien n’attend', texteAttente(0, 0, 0), null)
verifier('Date du jour', jourDeLaSemaine(AUJ), 'Mercredi 23 décembre')
verifier('Date du jour, le 1er', jourDeLaSemaine('2027-01-01'), 'Vendredi 1er janvier')

// ─── 3. Recherche unique ──────────────────────────────────────────────────────

const T: Trouvable[] = [
  { type: 'operation', id: 'o1', titre: '76 boulevard Pasteur', detail: 'Mélanie Lamotte · Toulouse' },
  { type: 'operation', id: 'o2', titre: '12 rue Pasteur', detail: 'Karim Fleury · Reims', ancien: true },
  { type: 'operation', id: 'o3', titre: '4 rue des Capucins', detail: 'Élodie Renaudin · Toulouse' },
  { type: 'client', id: 'c1', titre: 'Mélanie Lamotte', detail: null, autres: 'Mélanie Lamotte melanie@exemple.fr', telephones: ['33617353332', '0617353332'] },
  { type: 'client', id: 'c2', titre: 'Hugo et Katelyne', detail: null, autres: 'Hugo Martin Katelyne Morel', ancien: true },
  { type: 'fiche', id: 'f1', titre: 'Pasteur T2', detail: 'Reims' },
  { type: 'partenaire', id: 'p1', titre: 'Toulouse Clés Services', detail: 'Gestion locative' },
  { type: 'partenaire', id: 'p2', titre: 'Bail Serein', detail: 'Gestion locative' },
]
const index = indexer(T)
const trouve = (r: string) => chercherPartout(index, r).map((g) => [g.type, g.resultats.map((x) => x.id)])

verifier('Rien de tapé : rien', trouve('  '), [])
verifier('Une adresse : le titre qui commence par elle d’abord, l’opération terminée en dernier', trouve('pasteur'), [['fiche', ['f1']], ['operation', ['o1', 'o2']]])
verifier('Plusieurs mots, dans le désordre, sans accent', trouve('pasteur 76'), [['operation', ['o1']]])
verifier('Un nom : le client avant son opération', trouve('lamotte'), [['client', ['c1']], ['operation', ['o1']]])
verifier('Accents et casse ignorés', trouve('ÉLODIE'), [['operation', ['o3']]])
verifier('Une ville : opérations et partenaire', trouve('toulouse'), [['partenaire', ['p1']], ['operation', ['o3', 'o1']]])
verifier('Le début d’un mot, même à côté du titre, avant le milieu d’un mot', trouve('rei'), [['operation', ['o2']], ['fiche', ['f1']], ['partenaire', ['p2']]])
verifier('Le milieu d’un mot trouve encore', trouve('erein'), [['partenaire', ['p2']]])
verifier('Une personne du client, qui n’est pas dans son nom', trouve('morel'), [['client', ['c2']]])
verifier('Un mail', trouve('melanie@exemple'), [['client', ['c1']]])
verifier('Un numéro, au format national', trouve('06 17 35'), [['client', ['c1']]])
verifier('Un numéro, au format international', trouve('+33 6 17'), [['client', ['c1']]])
verifier('Trois chiffres ne suffisent pas pour un numéro', trouve('061'), [])
verifier('Un nombre dans une adresse n’est pas un numéro', trouve('76'), [['operation', ['o1']]])
verifier('Longue liste : les 5 premiers, et le nombre des autres', premiers([1, 2, 3, 4, 5, 6, 7], false), { montres: [1, 2, 3, 4, 5], autres: 2 })
verifier('… dépliée : tous', premiers([1, 2, 3, 4, 5, 6, 7], true), { montres: [1, 2, 3, 4, 5, 6, 7], autres: 0 })
verifier('… un seul de plus : montré, sans bouton', premiers([1, 2, 3, 4, 5, 6], false).autres, 0)
verifier('Aucun résultat', trouve('zzz'), [])
verifier('Adresse d’une fiche', lienTrouvable('fiche', 'x'), '/projets/x')
verifier('Adresse d’une opération', lienTrouvable('operation', 'x'), '/operations/x')

// ─── 4. Derniers dossiers ─────────────────────────────────────────────────────

const R = (id: string, titre = id, type: Recent['type'] = 'operation'): Recent => ({ type, id, titre, detail: null })
verifier('Le dernier ouvert passe en tête', noter([R('a'), R('b')], R('c')).map((r) => r.id), ['c', 'a', 'b'])
verifier('Rouvert : en tête, sans doublon', noter([R('a'), R('b')], R('b')).map((r) => r.id), ['b', 'a'])
verifier('Renommé : son nouveau nom', noter([R('a', 'Ancien')], R('a', 'Nouveau')), [R('a', 'Nouveau')])
verifier('Même identifiant, autre type : deux entrées', noter([R('a')], R('a', 'a', 'client')).length, 2)
verifier('Déjà en tête et inchangé : la même liste', (() => { const l = [R('a'), R('b')]; return noter(l, R('a')) === l })(), true)
verifier('Nombre limité', noter(Array.from({ length: MAX_RECENTS }, (_, i) => R(`x${i}`)), R('n')).length, MAX_RECENTS)
verifier('Oublié : introuvable, il sort de la liste', oublier([R('a'), R('b')], 'operation', 'a').map((r) => r.id), ['b'])
verifier('Valeur gardée illisible : écartée', validerRecents('x'), undefined)
verifier('Entrées abîmées : retirées', validerRecents([R('a'), { type: 'autre', id: 'b', titre: 'b' }, { type: 'client', id: 3 }, null]), [R('a')])

console.log(`${echecs ? '❌' : '✅'} Aujourd’hui, recherche unique et derniers dossiers : ${verifications} vérifications, ${echecs} échec${echecs > 1 ? 's' : ''}`)
if (echecs) process.exit(1)
