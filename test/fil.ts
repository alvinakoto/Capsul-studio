// Fil d'activité, sprint 3. Lancer avec : npx tsx test/fil.ts
//   1. Mentions : nom affiché, saisie ↔ jetons <@uuid> (accents, casse, noms les plus longs, adresses mail),
//      mention en cours de frappe, comptes proposés, insertion.
//   2. Affichage d'un commentaire : mentions au nom actuel, liens (ponctuation de fin, www., parenthèses).
//   3. Fusion du fil : première page relue, ligne reçue en temps réel ; documents ajoutés ensemble, en une ligne.
//   4. Cohérence avec la migration v2_fil_notifications et le squelette : longueur maximale, motif des jetons,
//      types de notification, adresse ?activite= des liens.
//   5. Dates comme on les dit (« il y a 20 min », « hier à 15 h 54 »), à l'heure de Paris.
// Lit les fichiers de supabase/migrations par leur nom : aucun accès à la base.

import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { horodatage } from '../lib/data/activites'
import {
  MAX_COMMENTAIRE, MODELE_POINT_CHANTIER, comptesProposes, contenuAvecJetons, extraitCommentaire, idActivite, idsMentionnes,
  insererMention, mentionEnCours, morceauxCommentaire, nomMention, texteDeSaisie, type CompteMention,
} from '../lib/data/mentions'
import { PAGE_FIL, fusionnerPage, integrer, ordreFil, regrouperDocuments } from '../lib/data/fil'
import { quand } from '../lib/utils/dates'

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

const id = (n: number) => `0a000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const comptes: CompteMention[] = [
  { id: id(1), nom: 'Alvin AKOTO', actif: true },
  { id: id(2), nom: 'Lucas ULMANN', actif: true },
  { id: id(3), nom: 'Eloïse MARTIN', actif: true },
  { id: id(4), nom: 'Florian DUPONT', actif: true },
  { id: id(5), nom: 'Florian MOREAU', actif: false },   // ancien collaborateur, même prénom
  { id: id(6), nom: 'Quentin  LEROY ', actif: true },   // espaces de trop dans full_name
]

// 1. Mentions -------------------------------------------------------------------------------------------------
verifier('Prénom seul quand il est unique', nomMention(comptes[0], comptes), 'Alvin')
verifier('Nom complet quand le prénom est partagé (ancien compte compris)', nomMention(comptes[3], comptes), 'Florian DUPONT')
verifier('Nom complet de l’ancien homonyme', nomMention(comptes[4], comptes), 'Florian MOREAU')
verifier('Espaces de trop ignorés', nomMention(comptes[5], comptes), 'Quentin')

verifier('Saisie → jetons : prénom, accents et casse indifférents',
  contenuAvecJetons('Merci @eloise et @ALVIN !', comptes), `Merci <@${id(3)}> et <@${id(1)}> !`)
verifier('Nom complet d’un homonyme actif', contenuAvecJetons('Voir @Florian DUPONT demain', comptes), `Voir <@${id(4)}> demain`)
verifier('Ancien compte : reste du texte', contenuAvecJetons('Voir @Florian MOREAU', comptes), 'Voir @Florian MOREAU')
verifier('Adresse mail : pas une mention', contenuAvecJetons('Écrire à lucas@capsul-france.com', comptes), 'Écrire à lucas@capsul-france.com')
verifier('Prénom suivi d’une lettre : pas une mention', contenuAvecJetons('@Lucasien', comptes), '@Lucasien')
verifier('En début de ligne, avant une ponctuation', contenuAvecJetons('@Lucas, tu vois ?\n@Quentin.', comptes), `<@${id(2)}>, tu vois ?\n<@${id(6)}>.`)
verifier('Texte décomposé (NFD) reconnu', contenuAvecJetons('@Elo\u0069\u0308se', comptes), `<@${id(3)}>`)
verifier('Jetons → saisie', texteDeSaisie(`Ok <@${id(3)}> et <@${id(4)}>`, comptes), 'Ok @Eloïse et @Florian DUPONT')
verifier('Jeton d’un compte inconnu gardé tel quel', texteDeSaisie('Ok <@0a000000-0000-4000-8000-0000000000ff>', comptes), 'Ok <@0a000000-0000-4000-8000-0000000000ff>')
verifier('Aller-retour saisie ↔ jetons', contenuAvecJetons(texteDeSaisie(`A <@${id(1)}> B <@${id(4)}>`, comptes), comptes), `A <@${id(1)}> B <@${id(4)}>`)
verifier('Extrait pour les notifications : noms des mentions, une seule ligne',
  extraitCommentaire(`<@${id(3)}> tu peux\n\nappeler <@${id(4)}> ?`, comptes), '@Eloïse tu peux appeler @Florian DUPONT ?')
verifier('Extrait : compte inconnu', extraitCommentaire('Ok <@0a000000-0000-4000-8000-0000000000ff>', comptes), 'Ok @ancien compte')
verifier('Extrait coupé à 140 caractères, jamais au milieu d’un jeton',
  extraitCommentaire(`${'a '.repeat(66)}<@${id(3)}> et la suite`, comptes, 140), `${'a '.repeat(66)}@Eloïse…`)
verifier('Extrait coupé entre deux mots', [extraitCommentaire('Le client demande la remise des clés', comptes, 22), extraitCommentaire('Le client demande la remise', comptes, 27), extraitCommentaire('x'.repeat(30), comptes, 10)],
  ['Le client demande la…', 'Le client demande la remise', `${'x'.repeat(9)}…`])
verifier('Extrait : rien', [extraitCommentaire(null, comptes), extraitCommentaire('  ', comptes)], [null, null])
verifier('Identifiants mentionnés, sans doublon, en minuscules',
  idsMentionnes(`<@${id(1)}> <@${id(1).toUpperCase()}> <@${id(2)}>`), [id(1), id(2)])

verifier('Mention en cours : « @Elo| »', mentionEnCours('Bonjour @Elo', 12), { debut: 8, recherche: 'Elo' })
verifier('Mention en cours : « @| » seul', mentionEnCours('@', 1), { debut: 0, recherche: '' })
verifier('Pas dans une adresse mail', mentionEnCours('lucas@cap', 9), null)
verifier('Pas au-delà d’une ligne', mentionEnCours('@Lucas\nsuite', 12), null)
verifier('Pas après deux espaces', mentionEnCours('@Lucas  x', 9), null)
verifier('Nom complet en cours : « @Florian D| »', mentionEnCours('@Florian D', 10), { debut: 0, recherche: 'Florian D' })

verifier('Proposés pour « flo » : actifs seulement, sans soi',
  comptesProposes('flo', comptes, id(1)).map((c) => c.nom), ['Florian DUPONT'])
verifier('Proposés pour « » : tous les actifs sauf soi, triés',
  comptesProposes('', comptes, id(1)).map((c) => c.nom), ['Eloïse', 'Florian DUPONT', 'Lucas', 'Quentin'])
verifier('Proposés par nom de famille, sans accents', comptesProposes('mart', comptes, null).map((c) => c.nom), ['Eloïse'])
verifier('Insertion de la mention et curseur après l’espace',
  insererMention('Vu avec @Elo et toi', 8, 12, 'Eloïse'), { texte: 'Vu avec @Eloïse  et toi', curseur: 16 })

verifier('Point chantier : trois rubriques', MODELE_POINT_CHANTIER.split('\n'), ['Point chantier', 'Avancement : ', 'Observations : ', 'Avis du client : '])
verifier('?activite= : identifiant numérique', [idActivite('123'), idActivite('12a'), idActivite(null), idActivite('-1')], [123, null, null, null])

// 2. Affichage -------------------------------------------------------------------------------------------------
verifier('Morceaux : texte, mention au nom actuel, lien sans le point final',
  morceauxCommentaire(`Plan reçu <@${id(3)}> : https://exemple.fr/plan.pdf.`, comptes),
  [
    { type: 'texte', texte: 'Plan reçu ' },
    { type: 'mention', id: id(3), nom: 'Eloïse' },
    { type: 'texte', texte: ' : ' },
    { type: 'lien', url: 'https://exemple.fr/plan.pdf', texte: 'https://exemple.fr/plan.pdf' },
    { type: 'texte', texte: '.' },
  ])
verifier('Lien www. : adresse en https',
  morceauxCommentaire('(voir www.capsul-france.com)', comptes),
  [{ type: 'texte', texte: '(voir ' }, { type: 'lien', url: 'https://www.capsul-france.com', texte: 'www.capsul-france.com' }, { type: 'texte', texte: ')' }])
verifier('Parenthèses d’un lien gardées',
  morceauxCommentaire('https://fr.wikipedia.org/wiki/Reims_(ville)', comptes).map((m) => m.type === 'lien' ? m.url : ''),
  ['https://fr.wikipedia.org/wiki/Reims_(ville)'])
verifier('Mention d’un compte disparu', morceauxCommentaire('<@0a000000-0000-4000-8000-0000000000ff>', comptes),
  [{ type: 'mention', id: '0a000000-0000-4000-8000-0000000000ff', nom: 'ancien compte' }])
verifier('Texte sans lien ni mention, HTML gardé comme texte', morceauxCommentaire('<b>gras</b>', comptes), [{ type: 'texte', texte: '<b>gras</b>' }])

// 3. Fusion du fil -------------------------------------------------------------------------------------------
const ligne = (n: number, minute: number) => ({ id: n, creeLe: new Date(Date.UTC(2026, 11, 22, 10, minute)).toISOString() })
const page1 = Array.from({ length: PAGE_FIL }, (_, i) => ligne(100 - i, 59 - i))   // 100 (10:59) … 71 (10:30)
const page2 = Array.from({ length: 10 }, (_, i) => ligne(70 - i, 29 - i))           // 70 … 61
const lu = [...page1, ...page2]
const nouvelle = ligne(101, 59)
const relue = [nouvelle, ...page1.slice(0, PAGE_FIL - 1)]                             // 101, 100 … 72
verifier('Première page relue : le début change, les pages plus anciennes restent',
  fusionnerPage(lu, relue).map((x) => x.id), [101, ...Array.from({ length: 29 }, (_, i) => 100 - i), 71, ...page2.map((x) => x.id)].filter((v, i, t) => t.indexOf(v) === i))
verifier('Page relue incomplète : c’est tout le fil', fusionnerPage(lu, [nouvelle]).map((x) => x.id), [101])
verifier('Ligne reçue : nouvelle en tête', integrer(page2, ligne(200, 59), false).map((x) => x.id)[0], 200)
verifier('Ligne reçue : modifiée, remplacée sur place',
  integrer(page2, { ...page2[3], creeLe: page2[3].creeLe }, false).map((x) => x.id), page2.map((x) => x.id))
verifier('Ligne plus ancienne que la dernière lue, fil incomplet : attend la page suivante',
  integrer(page2, ligne(5, 1), false).length, page2.length)
verifier('Même ligne, fil complet : à sa place', integrer(page2, ligne(5, 1), true).map((x) => x.id).at(-1), 5)

{
  const a = (idLigne: number, hhmm: string, m: Partial<{ evenement: string; auteurId: string; operationId: string | null; donnees: Record<string, unknown> }> = {}) =>
    ({ id: idLigne, creeLe: `2026-12-28T${hhmm}:00Z`, evenement: 'document_ajoute', auteurId: 'q', operationId: 'o1', donnees: { document_id: `d${idLigne}` }, ...m })
  const groupes = (l: ReturnType<typeof a>[]) => regrouperDocuments(l).map((g) => g.map((x) => x.id).join(','))
  verifier('Ajoutés ensemble : une ligne, du premier au dernier', groupes([a(4, '10:03'), a(3, '10:02'), a(2, '10:02'), a(1, '09:00', { evenement: 'etape' })]), ['2,3,4', '1'])
  verifier('… pas par une autre personne, ni sur une autre opération', groupes([a(3, '10:02'), a(2, '10:01', { auteurId: 'e' }), a(1, '10:00', { auteurId: 'e', operationId: null })]), ['3', '2', '1'])
  verifier('… pas au-delà de dix minutes, ni séparés par autre chose', groupes([a(5, '10:20'), a(4, '10:12'), a(3, '10:09'), a(2, '10:08', { evenement: 'commentaire' }), a(1, '10:07')]), ['4,5', '3', '2', '1'])
  verifier('… et seulement des ajouts', groupes([a(2, '10:01', { evenement: 'document_supprime' }), a(1, '10:00', { evenement: 'document_supprime' })]), ['2', '1'])
  const du = (doc: string, evenement: string, auteurId = 'q') => ({ evenement, auteurId, donnees: { document_id: doc } })
  verifier('Supprimé puis repris aussitôt par la même personne : rien, deux fois de suite comprises', groupes([
    a(6, '10:05', du('d1', 'document_retabli')), a(5, '10:04', du('d1', 'document_supprime')), a(4, '10:03', du('d1', 'document_retabli')), a(3, '10:02', du('d1', 'document_supprime')),
    a(2, '10:01', { evenement: 'commentaire' }), a(1, '10:00')]), ['2', '1'])
  verifier('… et les ajouts autour restent ensemble', groupes([a(4, '10:03'), a(3, '10:02', du('d1', 'document_retabli')), a(2, '10:02', du('d1', 'document_supprime')), a(1, '10:00')]), ['1,4'])
  verifier('Repris par quelqu’un d’autre, plus tard, ou un autre document : le fil le dit', [
    groupes([a(2, '10:01', du('d1', 'document_retabli', 'e')), a(1, '10:00', du('d1', 'document_supprime'))]),
    groupes([a(2, '10:10', du('d1', 'document_retabli')), a(1, '10:00', du('d1', 'document_supprime'))]),
    groupes([a(2, '10:01', du('d2', 'document_retabli')), a(1, '10:00', du('d1', 'document_supprime'))]),
  ], [['2', '1'], ['2', '1'], ['2', '1']])
}
verifier('Même heure : identifiant décroissant', [ligne(1, 0), ligne(2, 0)].sort(ordreFil).map((x) => x.id), [2, 1])

// 4. Cohérence avec les migrations ---------------------------------------------------------------------------
const dossier = join(__dirname, '..', 'supabase', 'migrations')
const lire = (suffixe: string) => {
  const nom = readdirSync(dossier).find((f) => f.endsWith(suffixe))
  if (!nom) throw new Error(`migration ${suffixe} introuvable`)
  return readFileSync(join(dossier, nom), 'utf-8')
}
const squelette = lire('_v2_squelette.sql')
const fil = lire('_v2_fil_notifications.sql')
verifier('Longueur maximale = contrainte de activites.contenu',
  /contenu text check \(char_length\(contenu\) <= (\d+)\)/.exec(squelette)?.[1], String(MAX_COMMENTAIRE))
verifier('Motif des jetons = celui du trigger (private.mentions_de)',
  fil.includes("'<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>'"), true)
verifier('Lien des notifications de commentaire : ?activite=<id>', fil.includes("'?activite=' || new.id"), true)
const typesSquelette = squelette.slice(squelette.indexOf('create table public.notifications'), squelette.indexOf('create index notifications_destinataire'))
for (const type of ['mention', 'commentaire', 'etape', 'rejoint']) {
  verifier(`Notification « ${type} » : écrite par la migration, permise par le squelette`,
    [new RegExp(`'${type}', (new\\.client_id|v_client)`).test(fil), typesSquelette.includes(`'${type}'`)], [true, true])
}

// 5. Dates comme on les dit ----------------------------------------------------------------------------------
{
  const maintenant = new Date('2026-12-23T10:36:00Z')   // mercredi, 11 h 36 à Paris
  const dit = (iso: string, m = maintenant) => quand(iso, m).replace(/\u00a0/g, ' ')
  verifier('À l’instant (et horloge en avance de 3 min)', [dit('2026-12-23T10:35:30Z'), dit('2026-12-23T10:39:00Z')], ['à l’instant', 'à l’instant'])
  verifier('Dans l’heure', [dit('2026-12-23T10:16:00Z'), dit('2026-12-23T09:37:00Z')], ['il y a 20 min', 'il y a 59 min'])
  verifier('Plus tôt aujourd’hui', dit('2026-12-23T08:05:00Z'), 'aujourd’hui à 9 h 05')
  verifier('Hier', dit('2026-12-22T14:54:00Z'), 'hier à 15 h 54')
  verifier('Dans la semaine : le jour', [dit('2026-12-21T09:12:00Z'), dit('2026-12-17T09:12:00Z')], ['lundi à 10 h 12', 'jeudi à 10 h 12'])
  verifier('Au-delà : la date', dit('2026-12-16T09:12:00Z'), '16 déc. à 10 h 12')
  verifier('Autre année : l’année aussi', dit('2025-12-16T09:12:00Z'), '16 déc. 2025 à 10 h 12')
  verifier('Le jour change à minuit à Paris, pas à minuit UTC',
    [dit('2026-12-23T22:50:00Z', new Date('2026-12-23T23:30:00Z')), dit('2026-12-23T21:30:00Z', new Date('2026-12-23T23:30:00Z'))],
    ['il y a 40 min', 'hier à 22 h 30'])
  verifier('Été, heure de Paris', dit('2026-07-14T08:05:00Z', new Date('2026-07-14T12:00:00Z')), 'aujourd’hui à 10 h 05')
  verifier('Date illisible', quand('?', maintenant), '')
  verifier('Date complète, au survol', horodatage('2026-12-05T09:12:00Z').replace(/\u00a0/g, ' '), '5 déc. 2026 à 10 h 12')
}

console.log(`${verifications} vérifications, ${echecs} échec(s)`)
if (echecs > 0) process.exit(1)
