// Mails aux clients (sprint 5, étape 3), règles pures. Lancer avec : npx tsx test/mails.ts
//   1. Modèles de base et personnels ; champs remplis, au singulier, au pluriel, inconnus ; passages à compléter.
//   2. Le texte suit la fenêtre : jamais retouché, retouché, listes de biens ; « Garder ce texte comme modèle ».
//   3. Adresses, poids, texte en HTML, signature.
//   4. Mêmes règles qu'en base : limites, adresses, modèles, tâches, codes d'erreur (lus dans les migrations).
//   5. La fenêtre (components/mails/redaction.ts) : départ, fiches d'office, modèles, brouillon, poids, copies, ce qui empêche
//      l'envoi ; et tout ce qui change pendant qu'on écrit : adresse ou fichier ajoutés, dossier corrigé par un autre. Ce qui ne
//      peut plus partir reste, le dit, et revient de lui-même.
//   6. Suivre un envoi : réponse perdue, encore en cours, jamais arrivé, fenêtre rouverte ; fiche modifiée depuis son PDF ; mails
//      non partis.
// Données inventées, aucun accès à la base.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ADRESSES_MAX, CHAMPS, CODES_ERREUR_MAIL, CODES_MODELE, CORPS_MAX, CORPS_MODELE_MAX, MODELES_BASE, NOM_MODELE_MAX, NOMS_CHAMP, OBJET_MAX, PIECES_MAX,
  TACHES_AVEC_MAIL, TACHE_PREMIERE_SELECTION, TAILLE_MAX_AFFICHEE, TAILLE_MAX_MAIL, adresseNue, adresseValide, cleModele, corpsHtml, enumerer, erreurAdresse, lireAdresses, mailAttendu, mailTropLourd, mesModeles,
  FICHE_CRITERES, ligneVersEtat, memeContenu, messageErreurMail, nomBien, passagesACompleter, phraseEnvoye, pieceDeFiche, remplirChamps, restesDuClient, sansModele, suivreChamps, suivrePlace, texteVersHtml, versModele, versionFiche,
  type ContenuMail, type ContexteMail, type EtatEnvoi, type ModeleMail,
} from '../lib/data/mails'
import {
  Redacteur, adresseAjoutee, clePiece, confronter, copieConfidentielle, destinataire, documentsAjoutes, empreinte, estMailGarde, ficheARefaire, fichesDOffice, modeleEnregistre, modeleRetire, pieceFormulaire,
  nomsDes, pdfAttendu, pieceDocument, reserveFiche,
  type AmorceMail, type DonneesMail, type DossierMail, type Etat, type EtatFenetre, type Piece, type PieceFiche,
} from '../components/mails/redaction'
import { prendreClavier, retenirTouche } from '../components/mails/clavier'
import type { DocumentDossier } from '../lib/data/documents'
import { lignesSignature, signatureHtml, tailleAffichee } from '../lib/data/signature'
import type { Client, Personne } from '../lib/supabase/clients'
import { ReponsePerdue, aTrancher, envoyerEtSuivre, fichePerimee, nonPartis, suiteEnvoi, type MailAEcrire, type MailDossier } from '../lib/supabase/mails'
import type { FicheAEnvoyer } from '../lib/supabase/operations'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu), b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}
const NB = '\u00a0'
const COURCELLES = { adresse: '14 rue de Courcelles', ville: 'Reims' }
const BUIRETTE = { adresse: '3 rue Buirette', ville: 'Reims' }
const TROYES = { adresse: '8 rue Émile Zola', ville: 'Troyes' }
const ctx = (c: Partial<ContexteMail> = {}): ContexteMail => ({ prenoms: ['Nora', 'Hugo'], biens: [], villes: [], adresse: null, ...c })

// ─── 1. Modèles et champs ─────────────────────────────────────────────────────

const deux = ctx({ biens: [COURCELLES, BUIRETTE] })
verifier('Proposition, objet, deux biens', remplirChamps(MODELES_BASE.proposition.objet, deux), 'Deux biens pour votre projet à Reims')
verifier('Proposition, début du texte', remplirChamps(MODELES_BASE.proposition.corps, deux).split('\n').slice(0, 5),
  ['Bonjour Nora et Hugo,', '', 'Voici deux biens pour votre recherche :', '- 14 rue de Courcelles, à Reims', '- 3 rue Buirette, à Reims'])
const un = ctx({ prenoms: ['Nora'], biens: [COURCELLES] })
verifier('… un seul bien, une seule personne', [remplirChamps(MODELES_BASE.proposition.objet, un), ...remplirChamps(MODELES_BASE.proposition.corps, un).split('\n').slice(0, 4)],
  ['Un bien pour votre projet à Reims', 'Bonjour Nora,', '', 'Voici un bien pour votre recherche :', '- 14 rue de Courcelles, à Reims'])
verifier('… biens dans deux villes', remplirChamps(MODELES_BASE.proposition.objet, ctx({ biens: [COURCELLES, TROYES, BUIRETTE] })), 'Trois biens pour votre projet à Reims et Troyes')
verifier('Sans fiche jointe : à compléter', passagesACompleter(remplirChamps(MODELES_BASE.proposition.corps, ctx())).map((p) => p.texte), ['[nombre de biens]', '[liste des biens]'])
verifier('… ville recherchée par le client', remplirChamps('Votre projet à [ville]', ctx({ villes: ['Reims', 'Troyes'] })), 'Votre projet à Reims et Troyes')
verifier('… trop de villes, ou aucune : la mention disparaît', [remplirChamps('Pour votre projet à [ville]', ctx({ villes: ['Reims', 'Troyes', 'Nancy'] })), remplirChamps('Pour votre projet à [ville].', ctx())], ['Pour votre projet', 'Pour votre projet.'])
verifier('Prénoms inconnus (société) : « Bonjour, »', remplirChamps(sansModele(false).corps, ctx({ prenoms: [] })), 'Bonjour,\n\n')
verifier('Sans modèle : l’adresse de l’opération en objet, rien sur un client', [remplirChamps(sansModele(true).objet, ctx({ adresse: '14 rue de Courcelles' })), sansModele(false).objet], ['14 rue de Courcelles', ''])
verifier('Écritures tolérées', remplirChamps('[prenom] [PRÉNOMS] [Prénoms] [biens] [adresse du projet]', ctx({ biens: [TROYES], adresse: '12 rue X' })), 'Nora et Hugo Nora et Hugo Nora et Hugo - 8 rue Émile Zola, à Troyes 12 rue X')
verifier('Satisfaction', [remplirChamps(MODELES_BASE.satisfaction.objet, ctx({ adresse: '14 rue de Courcelles' })), remplirChamps(MODELES_BASE.satisfaction.corps, ctx({ adresse: '14 rue de Courcelles' })).includes('Votre projet au 14 rue de Courcelles est terminé.')],
  ['Votre avis sur votre projet, 14 rue de Courcelles', true])
verifier('… sans opération : adresse à compléter', passagesACompleter(remplirChamps(MODELES_BASE.satisfaction.corps, ctx())).map((p) => p.texte), ['[adresse]'])
verifier('Documents : la fiche de critères est en pièce jointe, plus rien à compléter', [MODELES_BASE.documents.corps.includes('la fiche de critères en pièce jointe'), passagesACompleter(remplirChamps(MODELES_BASE.documents.corps, ctx()))], [true, []])
{
  const t = remplirChamps('Bonjour [prénoms],\n\nRendez-vous le [date].', ctx())
  const [p] = passagesACompleter(t)
  verifier('Un passage à compléter, à sa place exacte dans le texte', t.slice(p.debut, p.fin), '[date]')
}
verifier('Passages de toute taille : un signe, vide, sur deux lignes, long, jamais refermé', passagesACompleter(`Le [X] à [X] h […] [?] []\n[date\nlimite] [${'a'.repeat(90)}]\n[lien de la fiche\nMerci`).map((p) => p.texte),
  ['[X]', '[X]', '[…]', '[?]', '[]', '[date limite]', `[${'a'.repeat(58)}…`, '[lien de la fiche'])
verifier('… cité court, mais sélectionné en entier', passagesACompleter(`[${'a'.repeat(90)}]`)[0].fin, 92)
verifier('Aucun modèle de base ne dépend d’un champ inconnu', CODES_MODELE.flatMap((c) => passagesACompleter(remplirChamps(`${MODELES_BASE[c].objet}\n${MODELES_BASE[c].corps}`, ctx({ biens: [COURCELLES], adresse: 'x' }))).map((p) => p.texte)), [])
verifier('Les textes de base n’ont pas de tiret cadratin', CODES_MODELE.filter((c) => /[—–]/.test(MODELES_BASE[c].corps + MODELES_BASE[c].objet)), [])
verifier('Chaque champ proposé est reconnu', NOMS_CHAMP.filter((c) => remplirChamps(CHAMPS[c].jeton, ctx({ biens: [COURCELLES], adresse: '14 rue de Courcelles' })) === CHAMPS[c].jeton), [])
verifier('Villes avec article', [nomBien({ adresse: '2 rue du Port', ville: 'Le Havre' }), remplirChamps('Votre projet à [ville]', ctx({ villes: ['Le Mans'] })), nomBien({ adresse: '5 rue X', ville: 'Les Mesneux' }), nomBien({ adresse: '5 rue X', ville: 'La Rochelle' })],
  ['2 rue du Port, au Havre', 'Votre projet au Mans', '5 rue X, aux Mesneux', '5 rue X, à La Rochelle'])
verifier('Ville déjà dans l’adresse', nomBien({ adresse: '14 rue de Courcelles, 51100 REIMS', ville: 'Reims' }), '14 rue de Courcelles, 51100 REIMS')
verifier('Énumérer', [enumerer([]), enumerer(['Nora']), enumerer(['Nora', 'Hugo', 'Léa'])], ['', 'Nora', 'Nora, Hugo et Léa'])

const mien = { id: 'a', base: 'documents' as const, nom: 'Pièces', objet: 'x', corps: 'y' }
const aMoi = { id: 'b', base: null, nom: 'Visite', objet: '', corps: 'z' }
const aMoi2 = { id: 'c', base: null, nom: 'état des lieux', objet: '', corps: 'z' }
verifier('Mes modèles : bases dans l’ordre, avec ma version, puis les miens par nom', mesModeles([aMoi, mien, aMoi2]).map((m) => [cleModele(m), m.nom, m.id]),
  [['proposition', 'Proposition', null], ['documents', 'Pièces', 'a'], ['satisfaction', 'Satisfaction', null], ['c', 'état des lieux', 'c'], ['b', 'Visite', 'b']])

// ─── 2. Le texte suit la fenêtre ──────────────────────────────────────────────

const M = MODELES_BASE.proposition.corps
const suivre = (texte: string, avant: ContexteMail, apres: ContexteMail) => suivreChamps(texte, M, avant, apres)
verifier('Jamais retouché : recomposé', suivre(remplirChamps(M, ctx()), ctx(), deux), remplirChamps(M, deux))
const retouche = remplirChamps(M, deux).replace('Bonne lecture,', 'Bonne lecture, et à lundi,').replace('à Reims\n- 3', 'à Reims : T3 de 62 m²\n- 3')
verifier('Retouché, une troisième fiche : la liste et le nombre suivent', suivre(retouche, deux, ctx({ biens: [COURCELLES, BUIRETTE, TROYES] })),
  retouche.replace('deux biens', 'trois biens').replace('- 3 rue Buirette, à Reims', '- 3 rue Buirette, à Reims\n- 8 rue Émile Zola, à Troyes'))
verifier('… une fiche retirée : sa ligne part, avec ce qu’on y avait ajouté', suivre(retouche, deux, ctx({ biens: [BUIRETTE] })),
  retouche.replace('deux biens', 'un bien').replace('- 14 rue de Courcelles, à Reims : T3 de 62 m²\n', ''))
verifier('… un destinataire retiré', suivre(retouche, deux, { ...deux, prenoms: ['Hugo'] }), retouche.replace('Nora et Hugo', 'Hugo'))
const sansFiche = suivre(retouche, deux, ctx({ biens: [] }))
verifier('… plus aucune fiche : la liste redevient un passage à compléter', passagesACompleter(sansFiche).map((p) => p.texte), ['[nombre de biens]', '[liste des biens]'])
verifier('… puis une fiche de nouveau', suivre(sansFiche, ctx({ biens: [] }), ctx({ biens: [TROYES] })).includes('Voici un bien pour votre recherche :\n- 8 rue Émile Zola, à Troyes\n'), true)
verifier('Liste réécrite à la main : elle appartient à la personne', suivre('Bonjour,\nRegardez le T3 de la rue de Courcelles.', deux, un), 'Bonjour,\nRegardez le T3 de la rue de Courcelles.')
verifier('Un mot présent deux fois ne change pas au hasard', suivreChamps('Voici un bien. Si un bien vous plaît…', 'x', un, deux), 'Voici un bien. Si un bien vous plaît…')
const BONJOUR = sansModele(false).corps
verifier('« Al » n’est pas dans « Alors »', suivreChamps('Alors Al, ça va ?', BONJOUR, ctx({ prenoms: ['Al'] }), ctx({ prenoms: ['Nora'] })), 'Alors Nora, ça va ?')
verifier('Bonjour refait : les prénoms suivent dans sa ligne, jamais plus bas', suivreChamps('Bonsoir Nora et Hugo !\n\nNora et Hugo, merci.', BONJOUR, ctx(), ctx({ prenoms: ['Hugo'] })), 'Bonsoir Hugo !\n\nNora et Hugo, merci.')
const O = MODELES_BASE.proposition.objet
const trois = ctx({ biens: [COURCELLES, TROYES, BUIRETTE] })
verifier('L’objet retouché, sans fiche puis avec deux', suivreChamps('[Nombre de biens] à voir vite', O, ctx(), deux), 'Deux biens à voir vite')
verifier('Objet complété : le nombre et la ville suivent', suivreChamps('Deux biens pour votre projet à Reims (rappel)', O, deux, trois), 'Trois biens pour votre projet à Reims et Troyes (rappel)')
verifier('Objet refait : le nombre suit ; la ville appartient à la personne', suivreChamps('Deux biens à voir à Reims', O, deux, trois), 'Trois biens à voir à Reims')
verifier('… rien à accorder autour : au singulier et au pluriel', [suivreChamps('Un bien à voir', O, un, deux), suivreChamps('Deux biens à voir', O, deux, un), suivreChamps('Je vous envoie deux biens, à voir vite', O, deux, un)], ['Deux biens à voir', 'Un bien à voir', 'Je vous envoie un bien, à voir vite'])
verifier('… sinon, la phrase reste telle quelle', [suivreChamps('Un bien rare', O, un, deux), suivreChamps('Ces deux biens, à voir vite', O, deux, un), suivreChamps('Deux biens rénovés', O, deux, un)], ['Un bien rare', 'Ces deux biens, à voir vite', 'Deux biens rénovés'])
{
  // Relecture du 30 décembre 2026 : des phrases à soi, réécrites par une fiche jointe
  const EPERNAY = { adresse: '2 rue Gambetta', ville: 'Épernay' }
  const avant = ctx({ villes: ['Reims'] })
  const libre = 'Bonjour Nora et Hugo,\n\nOn se voit dans nos bureaux de Reims. La première est un bien rare.'
  verifier('Sans modèle : joindre une fiche ne touche à rien', [suivreChamps(libre, BONJOUR, avant, ctx({ villes: ['Reims'], biens: [EPERNAY, TROYES] })), suivreChamps('Suite à votre passage à Reims', '', avant, ctx({ villes: ['Reims'], biens: [EPERNAY] }))], [libre, 'Suite à votre passage à Reims'])
  const avecModele = `${remplirChamps(M, un)}\nCe serait un bien rare, à deux pas de la gare de Reims.`
  verifier('Avec le modèle : sa phrase suit, pas celle de la personne', suivre(avecModele, un, ctx({ prenoms: ['Nora'], biens: [COURCELLES, EPERNAY] })),
    avecModele.replace('Voici un bien', 'Voici deux biens').replace('- 14 rue de Courcelles, à Reims', '- 14 rue de Courcelles, à Reims\n- 2 rue Gambetta, à Épernay'))
}

verifier('Garder comme modèle : retour aux champs', versModele(remplirChamps(M, deux), deux), M)
verifier('… un seul bien', versModele(remplirChamps(M, un), un), M)
verifier('… objet', versModele('Deux biens pour votre projet à Reims', deux), MODELES_BASE.proposition.objet)
verifier('… satisfaction', versModele(remplirChamps(MODELES_BASE.satisfaction.corps, ctx({ adresse: '14 rue de Courcelles' })), ctx({ adresse: '14 rue de Courcelles' })), MODELES_BASE.satisfaction.corps)
verifier('… « un bien » redevient un champ là où rien ne s’accorde, pas ailleurs', versModele('Voici un bien pour vous. C’est un bien rare. Il s’agit d’un bien, en centre-ville. Un bien à voir', un),
  'Voici [nombre de biens] pour vous. C’est un bien rare. Il s’agit d’un bien, en centre-ville. [Nombre de biens] à voir')
verifier('… rien de connu, rien ne change', versModele('Bonjour à vous', ctx({ prenoms: [] })), 'Bonjour à vous')
verifier('… un bien complété à la main redevient la liste', versModele('Voici :\n- 14 rue de Courcelles, à Reims : T2 rénové, 243 000 €\n- 3 rue Buirette, à Reims\nÀ bientôt', deux), 'Voici :\n[liste des biens]\nÀ bientôt')
verifier('… ce qui reste du client se voit', restesDuClient('Bonjour Nora,\nLe 14 rue de Courcelles, à côté de chez les Petitjean.', ['Nora', 'Hugo', 'Petit', '14 rue de Courcelles', 'Al']), ['Nora', '14 rue de Courcelles'])

{
  // Le curseur, quand Studio change le texte pendant qu'on y écrit
  const avant = 'Bonjour Nora et Hugo,\n\nJe peux vous appeler jeudi à 14 h.\n- 14 rue de Courcelles, à Reims\n\nBonne lecture,'
  const apres = avant.replace('Nora et Hugo', 'Norah et Hugo').replace('Courcelles, à Reims', 'Courcelles, à Reims\n- 3 rue Buirette, à Reims')
  const place = (repere: string) => { const i = suivrePlace(avant, apres, avant.indexOf(repere)); return apres.slice(i, i + repere.length) }
  verifier('Curseur : entre les mêmes mots, avant, entre et après ce qui a changé', [suivrePlace(avant, apres, 0), place(' et Hugo'), place(' à 14 h'), place('\n\nBonne'), suivrePlace(avant, apres, avant.length)], [0, ' et Hugo', ' à 14 h', '\n\nBonne', apres.length])
  verifier('… texte remplacé en entier : jamais hors du texte', [suivrePlace('abc', '', 2), suivrePlace('', 'abc', 0), suivrePlace('un texte assez long pour ça', 'court', 3)], [0, 3, 0])
}

// ─── 3. Adresses, poids, HTML, signature ──────────────────────────────────────

verifier('Adresses collées', lireAdresses('Me Petit <Petit@Etude.fr>; quentin@capsul-france.com, petit@etude.fr'), { valides: ['petit@etude.fr', 'quentin@capsul-france.com'], refusees: [] })
verifier('… refusées, rendues telles quelles', lireAdresses('notaire, a@b, c@d.fr'), { valides: ['c@d.fr'], refusees: ['notaire', 'a@b'] })
verifier('… séparées par des espaces', lireAdresses('a@b.fr c@d.fr'), { valides: ['a@b.fr', 'c@d.fr'], refusees: [] })
verifier('… vide', lireAdresses('  '), { valides: [], refusees: [] })
// Une liste copiée d'Outlook perd ses retours à la ligne dans un champ : sans séparateur, seule la dernière adresse restait
verifier('… liste copiée d’Outlook, sans séparateur, collés ou non, noms avec virgule', [
  'Me Petit <petit@etude.fr> Mme Roux <roux@etude.fr>', 'Me Petit <petit@etude.fr>Mme Roux <roux@etude.fr>', '"Petit, Jean" <petit@etude.fr>; "Roux, Anne" <roux@etude.fr>', 'petit@etude.fr Mme Roux <roux@etude.fr>', '<petit@etude.fr><roux@etude.fr>',
  'petit@etude.fr <petit@etude.fr>, roux@etude.fr', '\'petit@etude.fr\' <petit@etude.fr>; \'roux@etude.fr\'',
].map(lireAdresses), Array(7).fill({ valides: ['petit@etude.fr', 'roux@etude.fr'], refusees: [] }))
verifier('… un nom sans adresse, ou une adresse fausse, reste dit', ['Nora <>', 'Notaire <notaire@etude>', 'Petit, Jean <petit@etude.fr>'].map(lireAdresses), [
  { valides: [], refusees: ['Nora <>'] }, { valides: [], refusees: ['notaire@etude'] }, { valides: ['petit@etude.fr'], refusees: ['Petit'] }])
verifier('Une adresse collée, sans ce qui l’entoure', ['Nora Lambert <Nora@Exemple.fr>;', 'nora@exemple.fr;', '<nora@exemple.fr>', ' nora@exemple.fr. ', 'mailto:nora@exemple.fr?subject=Projet', '\u202anora@exemple.fr\u202c\u200b', '"Nora" <nora@exemple.fr>', '\'nora@exemple.fr\'', '\'nora@exemple.fr\' <nora@exemple.fr>'].map(adresseNue), Array(9).fill('nora@exemple.fr'))
verifier('… ce qui n’en est pas une reste refusé', ['nora', 'Nora <>', 'nora@exemple', 'nora @exemple.fr', 'nora@exemple.fr hugo@exemple.fr'].map((t) => adresseValide(adresseNue(t))), Array(5).fill(false))
verifier('Deux adresses collées pour une personne : refusées, jamais la dernière prise au hasard ; la même deux fois, acceptée', [
  'Hugo Petit <hugo@exemple.fr>; Nora Lambert <nora@exemple.fr>', 'hugo@exemple.fr Nora <nora@exemple.fr>', 'hugo@exemple.fr; nora@exemple.fr', 'nora@exemple.fr <nora@exemple.fr>', 'Nora <nora@exemple.fr>', 'nora', 'Nora Lambert',
].map(erreurAdresse), [...Array(3).fill('Une seule adresse par personne.'), null, null, ...Array(2).fill('Adresse invalide (exemple : prenom.nom@exemple.fr).')])
verifier('… un point à la fin aussi, déjà enregistré ainsi', adresseValide('nora@exemple.fr.'), false)

{
  // Déjà parti, ou une version d'avant ? (réponse perdue, puis texte retouché)
  const parti: ContenuMail = { destinataires: ['a@b.fr', 'c@d.fr'], copies: [], objet: 'Deux biens', corps: 'Bonjour,\n\nÀ 14 h.', pieces: ['d1', pieceDeFiche('f1', 'v1')] }
  verifier('Même mail : ordre des adresses et des pièces, espaces', [memeContenu(parti, parti), memeContenu(parti, { ...parti, destinataires: ['c@d.fr', 'a@b.fr'], objet: ' Deux\u2028biens', corps: `${parti.corps}\n`, pieces: [pieceDeFiche('f1', 'v1'), 'd1'] })], [true, true])
  verifier('… une heure changée, un destinataire, une copie, une pièce : un autre', [{ corps: 'Bonjour,\n\nÀ 16 h.' }, { destinataires: ['a@b.fr'] }, { copies: ['e@f.fr'] }, { objet: 'Un bien' }, { pieces: ['d1'] }, { pieces: ['d2', parti.pieces[1]] }].map((m) => memeContenu(parti, { ...parti, ...m })), Array(6).fill(false))
  verifier('… et la même fiche, corrigée depuis, aussi', memeContenu(parti, { ...parti, pieces: ['d1', pieceDeFiche('f1', 'v2')] }), false)
  const ligne = { id: 'm1', statut: 'envoye' as const, erreur: null, simule: false, destinataires: parti.destinataires, copies: [], objet: parti.objet, corps: parti.corps, pieces_jointes: ['d1', 'pdf'], created_at: '2026-12-30T10:00:00Z', documents: [{ id: 'pdf', fiche_id: 'f1', fiche_version: 'v1' }] }
  verifier('Relu en base : un PDF de fiche se reconnaît à sa fiche et à sa version', ligneVersEtat(ligne).inscrit?.pieces, parti.pieces)
  verifier('… la fiche supprimée depuis : plus le même', ligneVersEtat({ ...ligne, documents: [{ id: 'pdf', fiche_id: null, fiche_version: 'v1' }] }).inscrit?.pieces, ['d1', 'pdf'])
  verifier('Version d’une fiche : sa date et ses photos, dans n’importe quel ordre', [versionFiche('2026-12-30', ['b', 'a']) === versionFiche('2026-12-30', ['a', 'b']), versionFiche('2026-12-30', ['a']) === versionFiche('2026-12-30', ['a', 'b']), versionFiche('2026-12-30', [])], [true, false, '2026-12-30'])
}

verifier('Poids affiché', TAILLE_MAX_AFFICHEE, `2,7${NB}Mo`)
verifier('Trop lourd', [mailTropLourd(TAILLE_MAX_MAIL, 2), mailTropLourd(3_250_000, 2), mailTropLourd(3_250_000, 1)?.includes('depuis Outlook')], [null, `Ces pièces pèsent 3,1${NB}Mo, un mail en porte 2,7${NB}Mo au plus. Retirez-en une, ou envoyez-la dans un second mail.`, true])
// 4 Mo par demande, au sens le plus strict : pièces et signature en base64, texte le plus long possible en HTML
verifier('Une demande pleine tient en 4 Mo', Math.ceil(TAILLE_MAX_MAIL / 3) * 4 + CORPS_MAX * 5 < 4_000_000, true)

verifier('HTML : paragraphes, liste, lien', texteVersHtml('Bonjour,\n\nVoici :\n- un\n- deux\nFin sur www.capsul-france.com.\n\n\nÀ bientôt,'),
  '<p style="margin:0 0 12pt">Bonjour,</p>\n<p style="margin:0 0 4pt">Voici :</p><ul style="margin:0 0 12pt 25px;padding:0"><li style="margin:0 0 2pt">un</li><li style="margin:0 0 2pt">deux</li></ul>'
  + '<p style="margin:0 0 12pt">Fin sur <a href="https://www.capsul-france.com">www.capsul-france.com</a>.</p>\n<p style="margin:0 0 12pt">À bientôt,</p>')
verifier('HTML : rien ne s’échappe du texte', texteVersHtml('<img src=x onerror="alert(1)"> & \'a\'\nhttps://x.fr/"><script>'),
  '<p style="margin:0 0 12pt">&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;a&#39;<br><a href="https://x.fr/">https://x.fr/</a>&quot;&gt;&lt;script&gt;</p>')
verifier('Mail complet', /^<!doctype html>\n<html lang="fr">[\s\S]*<p style="margin:0 0 12pt">Bonjour<\/p>\nSIGNATURE\n<\/body><\/html>$/.test(corpsHtml('Bonjour', 'SIGNATURE')), true)

const quentin = { nom: 'Quentin LEGRAND', email: 'quentin@capsul-france.com', telephone: '+33612345678' }
verifier('Signature en texte', lignesSignature(quentin), ['Quentin LEGRAND', 'Capsul France', '06 12 34 56 78', 'quentin@capsul-france.com', 'capsul-france.com'].map((t) => t.replace(/ (?=\d)/g, lignesSignature(quentin)[2].includes(NB) ? NB : ' ')))
verifier('… sans téléphone', lignesSignature({ ...quentin, telephone: ' ' }).length, 4)
verifier('… mentions de la société', signatureHtml(quentin, null).includes('SIRET 881 554 679 00053'), true)
const image = { type: 'image/png' as const, contenu: 'AAAA', largeur: 1040, hauteur: 260 }
verifier('Image : montrée à la moitié', [tailleAffichee(image), tailleAffichee({ largeur: 400, hauteur: 100 })], [{ largeur: 520, hauteur: 130 }, { largeur: 400, hauteur: 100 }])
verifier('… avec ses coordonnées en texte de remplacement', /<img src="cid:signature-capsul" width="520" height="130" alt="Quentin LEGRAND, Capsul France, [^"]*quentin@capsul-france\.com, capsul-france\.com"/.test(signatureHtml(quentin, image)), true)
verifier('… nom échappé', signatureHtml({ ...quentin, nom: 'A "B" <C>' }, image).includes('alt="A &quot;B&quot; &lt;C&gt;, '), true)

verifier('Phrases après l’envoi', [phraseEnvoye(['Nora', 'Hugo'], false), phraseEnvoye(['Nora'], true), phraseEnvoye([], false), phraseEnvoye(['a', 'b', 'c', 'd'], false)],
  ['Mail envoyé à Nora et Hugo.', 'Mail simulé à Nora : rien n’est parti.', 'Mail envoyé.', 'Mail envoyé à 4 personnes.'])
verifier('… d’un autre mail que celui à l’écran : lequel', [phraseEnvoye(['Nora'], false, ' Le notaire '), phraseEnvoye(['Nora'], true, 'Le notaire'), phraseEnvoye(['Nora'], false, ' ')],
  ['Mail envoyé à Nora : « Le notaire ».', 'Mail simulé à Nora : « Le notaire ». Rien n’est parti.', 'Mail envoyé à Nora.'])
verifier('Tâches : modèle', [mailAttendu('7ac4e000-0000-4000-8000-000000000002'), mailAttendu('autre'), mailAttendu(null)], [{ modele: 'proposition', suffit: true }, null, null])

// ─── 4. Mêmes règles qu'en base ───────────────────────────────────────────────

const dossier = join(__dirname, '..', 'supabase', 'migrations')
const migration = (nom: string) => readFileSync(join(dossier, readdirSync(dossier).find((f) => f.endsWith(`_${nom}.sql`))!), 'utf8')
const [squelette, mails, taches] = [migration('v2_squelette'), migration('v2_mails'), migration('v2_taches')]
const nombre = (texte: string, re: RegExp) => Number(re.exec(texte)?.[1])
verifier('Limites', [ADRESSES_MAX, OBJET_MAX, CORPS_MAX, PIECES_MAX, NOM_MODELE_MAX, CORPS_MODELE_MAX], [
  nombre(mails, /cardinality\(destinataires\) \+ cardinality\(copies\) <= (\d+)/), nombre(squelette, /char_length\(btrim\(objet\)\) between 1 and (\d+)/),
  nombre(squelette, /corps text not null check \(char_length\(corps\) <= (\d+)\)/), nombre(mails, /cardinality\(pieces_jointes\) <= (\d+)/),
  nombre(mails, /char_length\(btrim\(nom\)\) between 1 and (\d+)/), nombre(mails, /char_length\(corps\) <= (\d+)/),
])
verifier('Objet d’un modèle : même limite', nombre(mails, /objet text not null default '' check \(char_length\(objet\) <= (\d+)\)/), OBJET_MAX)
verifier('Modèles de base', mails.match(/check \(base in \(([^)]*)\)\)/)?.[1].match(/\w+/g), [...CODES_MODELE])
verifier('Les textes de base tiennent dans un modèle personnel', CODES_MODELE.filter((c) => MODELES_BASE[c].corps.length > CORPS_MODELE_MAX || MODELES_BASE[c].nom.length > NOM_MODELE_MAX || MODELES_BASE[c].objet.length > OBJET_MAX), [])
{
  // Même jugement que la base sur les mêmes adresses (expression lue dans la migration)
  const source = /c\.adresse !~ '([^']+)'/.exec(mails)![1]
  const base = new RegExp(source)
  const essais = ['a@b.fr', 'a.b+c@d-e.co.uk', 'a@b', 'a b@c.fr', 'a@b.fr,c@d.fr', '"a"@b.fr', 'a@b.fr;', '<a@b.fr>', 'é@b.fr', 'a@b..fr', 'a@b.fr.', '@b.fr']
  verifier('Adresses : même expression', essais.filter((a) => base.test(a) !== adresseValide(a)), [])
}
verifier('Tâches : identifiants présents dans la liste', TACHES_AVEC_MAIL.filter((id) => !taches.includes(`('${id}'`)), [])
verifier('Tâche faite dès qu’une fiche part : la première sélection', [mailAttendu(TACHE_PREMIERE_SELECTION), taches.includes(`('${TACHE_PREMIERE_SELECTION}'`)], [{ modele: 'proposition', suffit: true }, true])
{
  const refus = [...new Set([...mails.slice(mails.indexOf('function private.emails_avant'), mails.indexOf('-- 2. Pièces préparées')).matchAll(/raise exception '(\w+)'/g)].map((m) => m[1]))]
  verifier('Chaque refus de la base a sa phrase', refus.filter((r) => !CODES_ERREUR_MAIL.includes(r)), [])
  verifier('… quatre refus', refus.length, 4)
}
verifier('Un code inconnu a quand même une phrase', messageErreurMail('zut').startsWith('Le mail n’est pas parti.'), true)
verifier('Adresse refusée par Microsoft : lesquelles vérifier, la fenêtre ne montre que des noms', [messageErreurMail('adresse_refusee', ['nora@example.com', 'ami@example.com']), messageErreurMail('adresse_refusee')], ['Microsoft a refusé une adresse. Vérifiez-les : nora@example.com, ami@example.com.', 'Microsoft a refusé une adresse. Vérifiez-les.'])
verifier('Déconnecté, le navigateur ne garde plus rien : ne pas dire que le texte est gardé', ['session_perdue', 'autre_compte'].filter((c) => /gardé/.test(messageErreurMail(c)) || !/Laissez cette fenêtre ouverte/.test(messageErreurMail(c))), [])

// ─── 5. La fenêtre ────────────────────────────────────────────────────────────

const T = Date.parse('2026-12-30T12:00:00Z')
const personne = (id: string, prenom: string | null, nom: string, email: string | null) => ({ id, clientId: 'c1', prenom, nom, email, telephone: null, principale: id === 'p1' }) as unknown as Personne
const fiche = (id: string, adresse: string, m: Partial<FicheAEnvoyer> = {}) => ({ id, nom: `Fiche ${id}`, adresse, ville: 'Reims', creeLe: '2026-12-01T09:00:00Z', simulee: true, archivee: false, version: 'v1', ...m }) as FicheAEnvoyer
const document = (id: string, m: Partial<DocumentDossier> = {}) => ({ id, nom: `${id}.pdf`, mime: 'application/pdf', taille: 1000, confidentiel: false, supprimeLe: null, ...m }) as DocumentDossier
const [F1, F2] = [fiche('f1', '14 rue de Courcelles'), fiche('f2', '3 rue Buirette', { creeLe: '2026-11-01T09:00:00Z' })]
const [NORA, HUGO, LEA] = [personne('p1', 'Nora', 'Lambert', 'nora@example.com'), personne('p2', 'Hugo', 'Petit', 'hugo@example.com'), personne('p3', 'Léa', 'Petit', null)]
const client = (...personnes: Personne[]) => ({ id: 'c1', nom: 'Nora Lambert et Hugo Petit', personnes }) as unknown as Client
const donnees: DonneesMail = {
  client: client(NORA, HUGO, LEA), statutAffiche: 'libre', peutEcrire: true, fiches: [F1, F2], envois: new Map(), documents: [document('d1'), document('d2', { supprimeLe: '2026-12-28T10:00:00Z' })], villes: ['Reims'],
  signataire: { nom: 'Quentin LEGRAND', email: 'quentin@capsul-france.com', telephone: null }, image: null, miens: [], equipe: [], premiereSelection: null,
}
const AMORCE: AmorceMail = { client: { id: 'c1', nom: 'Nora Lambert et Hugo Petit' } }
const redacteur = (amorce: Partial<AmorceMail> = {}, d: Partial<DonneesMail> = {}) => new Redacteur({ ...AMORCE, ...amorce }, { ...donnees, ...d })
const prete = (p: Piece, taille = 1000, version = 'v1'): Piece => (p.type === 'fiche' ? { ...p, pdf: { id: `doc-${p.ficheId}`, taille, version, faiteLe: T - 60_000 }, erreur: null }
  : p.type === 'formulaire' ? { ...p, pdf: { id: 'doc-criteres', taille, version: FICHE_CRITERES.version, faiteLe: T - 60_000 }, erreur: null } : p)
const cles = (e: Pick<Etat, 'pieces'>) => e.pieces.map(clePiece)
const enFiches = (pieces: Piece[]) => pieces.filter((p): p is PieceFiche => p.type === 'fiche')
const debutTexte = (e: Etat, n = 1) => e.corps.split('\n').slice(0, n)

const r = redacteur()
const vide = r.depart()
const proposition = r.appliquer(vide, 'proposition')
const pret: Etat = { ...proposition, pieces: proposition.pieces.map((p) => prete(p)) }
const ids = (e: Pick<Etat, 'a'>) => e.a.map((d) => d.id)
const A = (...personnes: Personne[]) => personnes.map(destinataire)

{
  verifier('Sans modèle : le bonjour, toutes les personnes qui ont une adresse, aucune pièce', [vide.modele, vide.objet, vide.corps, vide.a, vide.pieces], ['', '', 'Bonjour Nora et Hugo,\n\n', A(NORA, HUGO), []])
  const operation = { id: 'o1', adresse: '14 rue de Vesle', ville: 'Reims' }
  verifier('Depuis une opération : son adresse en objet', redacteur({ operation }).depart().objet, '14 rue de Vesle')
  verifier('Satisfaction : l’adresse de l’opération', redacteur({ operation, modele: 'satisfaction' }).depart().objet, 'Votre avis sur votre projet, 14 rue de Vesle')

  verifier('Son mail parti, la fenêtre n’en propose pas un second pareil : ni modèle, ni fiche', [redacteur({ modele: 'proposition' }).depart(true), redacteur({ ficheId: 'f1' }).depart(true), redacteur({ operation, modele: 'satisfaction' }).depart(true).objet],
    [vide, vide, '14 rue de Vesle'])

  // Fiches d'analyse
  verifier('Proposition : les fiches jamais envoyées se joignent d’office', [cles(proposition), proposition.objet], [['f1', 'f2'], 'Deux biens pour votre projet à Reims'])
  verifier('… et repartent avec le modèle', [r.appliquer(proposition, 'documents').pieces.some((p) => p.type === 'fiche'), r.appliquer(proposition, '').objet], [false, ''])
  const office = (fiches: FicheAEnvoyer[], envois = new Map<string, string>()) => fichesDOffice({ fiches, envois }).map((f) => f.id)
  verifier('… ni déjà envoyée, ni sans loyer, ni archivée', office([F1, F2, fiche('sans loyer', 'a', { simulee: false }), fiche('archivée', 'b', { archivee: true })], new Map([['f1', '2026-12-12']])), ['f2'])
  verifier('… au-delà de trois, aucune', office(['a', 'b', 'c', 'd'].map((x) => fiche(x, x))), [])
  verifier('… une fiche et sa copie : la plus récente seulement', office([F1, fiche('copie', ' 14 Rue de Courcelles', { creeLe: '2026-12-20T09:00:00Z' })]), ['copie'])
  verifier('Ce qu’on dit d’une fiche dans « Joindre »', [reserveFiche(F1), reserveFiche(fiche('x', 'x', { simulee: false }))?.bloquante, reserveFiche(fiche('x', 'x', { archivee: true }))?.bloquante], [null, true, false])
  const choisie = r.changer(vide, { pieces: r.avecFiches([], [F2]) })
  verifier('Une fiche choisie par la personne reste, et le modèle ne rajoute rien', [cles(r.appliquer(choisie, 'proposition')), cles(r.appliquer(choisie, 'documents'))], [['f2'], ['f2', FICHE_CRITERES.cle]])
  const depuisFiche = (ficheId: string, fiches = [F1, F2]) => redacteur({ modele: 'proposition', ficheId }, { fiches })
  verifier('Depuis une fiche d’analyse : elle seule', [cles(depuisFiche('f2').depart()), depuisFiche('f2').depart().objet], [['f2'], 'Un bien pour votre projet à Reims'])
  verifier('… déliée depuis : aucune autre à sa place', cles(depuisFiche('f2', [F1]).depart()), [])
  {
    const x = depuisFiche('f2', [F1, { ...F2, simulee: false }])
    verifier('… sans loyer : elle est là, elle le dit, et le mail l’attend', [cles(x.depart()), x.indisponible(x.depart().pieces[0])?.court, x.obstacle(x.depart())], [['f2'], 'simulation à terminer', { champ: 'refus', texte: 'La simulation de « Fiche 3 rue Buirette » est à terminer. Terminez-la, ou retirez cette pièce du mail.', dossier: true }])
  }
  {
    const bis = fiche('f1 bis', '14 rue de Courcelles')
    const x = redacteur({ modele: 'proposition' }, { fiches: [F1, bis] })
    const comparees = x.changer(x.depart(), { pieces: x.avecFiches([], [F1, bis]) })
    verifier('Deux fiches d’une même adresse : deux noms, un seul bien', [enFiches(comparees.pieces).map((p) => p.nom), comparees.objet], [['Fiche 14 rue de Courcelles', 'Fiche 14 rue de Courcelles (2)'], 'Un bien pour votre projet à Reims'])
    verifier('… la première retirée puis remise : jamais deux fois le même nom', enFiches(x.avecFiches(comparees.pieces.slice(1), [F1, F1])).map((p) => p.nom), ['Fiche 14 rue de Courcelles (2)', 'Fiche 14 rue de Courcelles'])
  }

  // Fiche de critères vierge
  {
    const x = redacteur({ modele: 'documents' })
    const e = x.depart()
    const [piece] = e.pieces
    const faite: Etat = { ...e, pieces: [prete(piece)] }
    verifier('Documents à fournir : la fiche de critères est jointe d’office, son PDF se prépare', [cles(e), x.enPreparation(piece), x.obstacle(faite)], [[FICHE_CRITERES.cle], true, null])
    verifier('… elle repart avec le modèle, et son mail parti, ne revient pas', [cles(x.appliquer(e, '')), cles(x.depart(true))], [[], []])
    const aLaMain = r.changer(vide, { pieces: [pieceFormulaire(false)] })
    verifier('… choisie par la personne, elle reste, sans doublon', [cles(r.appliquer(aLaMain, 'documents')), cles(r.appliquer(aLaMain, 'satisfaction'))], [[FICHE_CRITERES.cle], [FICHE_CRITERES.cle]])
    verifier('… elle n’est pas un bien, et n’a rien de confidentiel', [x.contexte(e).biens, copieConfidentielle({ pieces: e.pieces, copies: ['a@b.fr'] })], [[], null])
    verifier('… préparée un autre jour, elle se refait ; le jour même, non', [x.actualiser(faite, T + 86_400_000).refaites, x.actualiser(faite, T).refaites], [['Fiche de critères'], []])
    verifier('… son PDF raté se dit', x.obstacle({ ...e, pieces: [{ ...pieceFormulaire(true), erreur: 'x' }] })?.champ, 'refus')
    const garde = x.garder(faite, { origine: '', cle: 'k', tente: false })
    verifier('… gardée en brouillon sans son PDF, puis reprise', [estMailGarde(JSON.parse(JSON.stringify(garde))), cles(x.reprendre(garde, new Date(T)).etat)], [true, [FICHE_CRITERES.cle]])
    const ligne = ligneVersEtat({ id: 'm', statut: 'envoye', erreur: null, simule: false, created_at: '', destinataires: x.adresses(e), copies: [], objet: e.objet, corps: e.corps, pieces_jointes: ['doc-autre'], documents: [{ id: 'doc-autre', fiche_id: null, fiche_version: FICHE_CRITERES.version }] })
    verifier('… un mail parti se reconnaît, même si son PDF s’est refait depuis', memeContenu(ligne.inscrit!, x.contenu(faite)), true)
    verifier('… ce que le serveur envoie : le PDF déposé', x.demande(faite).pieces, ['doc-criteres'])
    const pdf = readFileSync('lib/pdf/formulaires/fiche-de-criteres.pdf')
    verifier('… il tient dans un mail, avec des bulletins à côté', pdf.length < TAILLE_MAX_MAIL / 2, true)
  }

  // Le texte suit
  const seule = r.changer(proposition, { a: A(NORA), pieces: [proposition.pieces[0]] })
  verifier('Le texte suit les destinataires et les pièces', [seule.objet, debutTexte(seule, 4)], ['Un bien pour votre projet à Reims', ['Bonjour Nora,', '', 'Voici un bien pour votre recherche :', '- 14 rue de Courcelles, à Reims']])
  verifier('… jamais « retouché » pour autant', [r.retouche(seule), r.retouche({ ...seule, corps: `${seule.corps} Merci` })], [false, true])
  verifier('Quelqu’un retiré puis remis : rien n’a changé pour la personne', empreinte(r.changer(r.changer(vide, { a: A(HUGO) }), { a: A(HUGO, NORA) })) === empreinte(vide), true)
  verifier('Fermer perdrait : un texte, une adresse tapée, une pièce ; pas une ligne ouverte pour rien', [
    { ...vide, corps: 'x' }, { ...vide, enSaisie: { copie: 'a', adresses: {} } }, { ...vide, enSaisie: { copie: null, adresses: { p3: 'l' } } }, { ...vide, pieces: [pieceDocument(document('d1'))] }, { ...vide, enSaisie: { copie: ' ', adresses: { p3: '' } } },
  ].map((e) => empreinte(e) !== empreinte(vide)), [true, true, true, true, false])

  // Poids
  const lourd = (e: Etat, tailles: number[]) => r.changer(e, { pieces: e.pieces.map((p, i) => prete(p, tailles[i])) })
  const serre = lourd(proposition, [2_000_000, 1_200_000])
  verifier('Trop lourdes ensemble : les fiches se préparent de nouveau, plus légères', enFiches(serre.pieces).map((p) => [p.allegement, r.enPreparation(p), p.essai]), [['serree', true, 1], ['serree', true, 1]])
  const encore = lourd(serre, [2_000_000, 1_200_000])
  verifier('… une fois seulement : ensuite, « Envoyer » dit pourquoi le mail ne part pas', [encore.pieces.some((p) => r.enPreparation(p)), r.obstacle(encore)], [false, { champ: 'pieces', texte: mailTropLourd(3_200_000, 2) }])
  verifier('… rien ne change tant qu’une fiche se prépare', enFiches(r.changer(proposition, { pieces: [prete(proposition.pieces[0], 5_000_000), proposition.pieces[1]] }).pieces).map((p) => p.allegement), ['legere', 'legere'])
  const signe = redacteur({}, { image: { type: 'image/png', contenu: 'A'.repeat(4000), largeur: 1, hauteur: 1 } })
  verifier('La signature compte dans le poids', [r, signe].map((x) => x.tropLourd({ pieces: [{ ...pieceDocument(document('d1')), taille: TAILLE_MAX_MAIL - 2999 }] }) !== null), [false, true])
  const [avant, apres] = [enFiches(pret.pieces)[0], ficheARefaire(enFiches(pret.pieces)[0])]
  verifier('Fiche à refaire : un autre PDF, celui d’avant n’est plus attendu', [apres.pdf, apres.auto, pdfAttendu(avant) === pdfAttendu(apres), r.enPreparation(apres)], [null, true, false, true])
}

{
  // Copies : ce qui est tapé se pose, ou se dit
  const tapee = (copie: string, m: Partial<Etat> = {}): Etat => ({ ...pret, ...m, enSaisie: { copie, adresses: {} } })
  const posees = r.poserCopies(tapee('Me Petit <Petit@Etude.fr>; notaire@etude'))
  verifier('Copies tapées : les adresses se posent, le reste attend', [posees.copies, posees.enSaisie.copie, r.copieRefusee(posees)], [['petit@etude.fr'], 'notaire@etude', 'En copie, « notaire@etude » n’est pas une adresse. Corrigez-la, ou effacez-la.'])
  verifier('… une adresse juste, tapée sans la poser, n’empêche pas d’envoyer : elle part aussi', [r.obstacle(tapee('petit@etude.fr')), r.poserCopies(tapee('petit@etude.fr')).copies], [null, ['petit@etude.fr']])
  verifier('… ligne fermée : elle le reste', r.poserCopies(vide) === vide, true)
  const huit = Array.from({ length: ADRESSES_MAX - 2 }, (_, i) => `a${i}@b.fr`)
  const trop = r.poserCopies(tapee('onzieme@b.fr', { copies: huit }))
  verifier('Une onzième adresse ne se pose pas, et le mail ne part pas sans elle', [trop.copies.length, trop.enSaisie.copie, r.obstacle(trop)?.champ, r.copieRefusee(trop)?.startsWith('10 adresses')], [8, 'onzieme@b.fr', 'copie', true])
  verifier('… déjà en copie : rien à dire', r.copieRefusee(tapee('A0@b.fr', { copies: huit })), null)

  // Ce qui empêche l'envoi
  const obstacle = (m: Partial<Etat> = {}, telQuel = false) => r.obstacle({ ...pret, ...m }, telQuel)?.champ ?? null
  verifier('Tout y est : rien n’empêche l’envoi', obstacle(), null)
  verifier('Adresse d’une personne tapée, pas ajoutée ; aucun destinataire', [r.obstacle({ ...pret, enSaisie: { copie: null, adresses: { p3: 'lea@example.com' } } })?.texte, obstacle({ enSaisie: { copie: null, adresses: { p3: ' ' } } }), obstacle({ a: [] })], ['L’adresse de Léa n’est pas encore ajoutée. Touchez « Ajouter », ou effacez-la.', null, 'a'])
  verifier('Objet, texte, fiche en erreur', [obstacle({ objet: ' ' }), obstacle({ corps: '\n' }), obstacle({ pieces: [{ ...enFiches(proposition.pieces)[0], erreur: 'refus' }] })], ['objet', 'corps', 'refus'])
  verifier('Limites de la base, dites avant l’envoi', [
    obstacle({ copies: Array.from({ length: ADRESSES_MAX - 1 }, (_, i) => `a${i}@b.fr`) }), obstacle({ objet: 'x'.repeat(OBJET_MAX + 1) }), obstacle({ pieces: Array.from({ length: PIECES_MAX + 1 }, (_, i) => ({ ...pieceDocument(document('d1')), id: `d1${i}` })) }),
  ], ['copie', 'objet', 'refus'])
  {
    const beaucoup = Array.from({ length: PIECES_MAX + 1 }, (_, i) => document(`x${i}`))
    verifier('… vingt et une pièces', redacteur({}, { documents: beaucoup }).obstacle({ ...pret, pieces: beaucoup.map(pieceDocument) }), { champ: 'pieces', texte: '20 pièces au plus par mail.' })
  }
  const aCompleter = { corps: 'Bonjour,\n[lien]' }
  verifier('Passage à compléter : montré, sauf « Envoyer tel quel » ; le reste empêche toujours', [r.obstacle({ ...pret, ...aCompleter })?.passage, obstacle(aCompleter, true), obstacle({ ...aCompleter, objet: '' }, true)], [{ texte: '[lien]', debut: 9, fin: 15 }, null, 'objet'])
  verifier('« Envoyer tel quel » : tous les passages sont cités, une fois chacun ; au-delà de trois, comptés', [{ objet: '[sic]', corps: 'Le [X] à [X] h, [lien]' }, { corps: '[a] [b] [c] [d]' }, { corps: '[a] [b] [c] [d] [e]' }].map((m) => r.obstacle({ ...pret, ...m })?.texte), ['[sic], [X] et [lien]', '[a], [b], [c] et 1 autre', '[a], [b], [c] et 2 autres'])

  const demande = r.demande({ ...pret, objet: ' Deux biens ', pieces: [pret.pieces[0], pieceDocument(document('d1'))] })
  verifier('Demande au serveur : adresses du moment, identifiants des fichiers', [demande.destinataires, demande.objet, demande.pieces], [['nora@example.com', 'hugo@example.com'], 'Deux biens', ['doc-f1', 'd1']])
  const refusee = (e: Etat) => { try { return r.demande(e) } catch (err) { return (err as Error).message } }
  verifier('… jamais une pièce ni une personne en moins', [refusee(proposition), refusee({ ...pret, a: A(NORA, LEA) })], ['refus', 'refus'])
  verifier('Ce qui partirait : la fiche et sa version, son PDF fait ou pas encore', [r.contenu({ ...pret, pieces: [prete(pret.pieces[0], 1, 'v0'), proposition.pieces[1], pieceDocument(document('d1'))] }).pieces], [[pieceDeFiche('f1', 'v0'), pieceDeFiche('f2', 'v1'), 'd1']])

  const secrete: Etat = { ...vide, copies: ['alvin@capsul-france.com', 'notaire@example.com'], pieces: [pieceDocument(document('impots', { confidentiel: true }))] }
  verifier('Pièce confidentielle en copie : prévenir, collègue compris', [copieConfidentielle(secrete), copieConfidentielle({ ...secrete, copies: [] }), copieConfidentielle({ ...secrete, pieces: [] })],
    [{ adresses: ['alvin@capsul-france.com', 'notaire@example.com'], pieces: ['impots.pdf'] }, null, null])
  verifier('… dès qu’elle est tapée', copieConfidentielle(r.poserCopies({ ...secrete, copies: [], enSaisie: { copie: 'notaire@example.com', adresses: {} } }))?.adresses, ['notaire@example.com'])
  verifier('Noms : prénoms, sinon noms, sinon celui du client', [nomsDes(donnees.client.personnes, 'X'), nomsDes([{ prenom: null, nom: 'SCI Vesle' }], 'X'), nomsDes([], 'Client')], ['Nora, Hugo et Léa', 'SCI Vesle', 'Client'])
}

{
  // Brouillon
  const complet: Etat = { ...pret, copies: ['ami@example.com'], enSaisie: { copie: 'notaire@et', adresses: { p3: 'lea@' } }, pieces: [...pret.pieces, pieceDocument(document('d1')), pieceDocument(document('d2'))] }
  const garde = r.garder(complet, { origine: 'proposition', cle: 'cle', tente: true })
  const JOUR = new Date(T)
  const { etat: repris, note } = r.reprendre(garde, JOUR)
  verifier('Brouillon repris : tout y est, fiches à préparer de nouveau ; un document supprimé reste, et le dit', [repris.pieces.map((p) => [clePiece(p), r.enPreparation(p), r.indisponible(p)?.court ?? null]), ids(repris), repris.copies, repris.objet, note],
    [[['f1', true, null], ['f2', true, null], ['d1', false, null], ['d2', false, 'plus au dossier']], ['p1', 'p2'], ['ami@example.com'], 'Deux biens pour votre projet à Reims', null])
  verifier('… ce qui était tapé sans être posé, aussi', repris.enSaisie, complet.enSaisie)
  verifier('… les fiches jointes d’office le restent', cles(r.appliquer(repris, 'documents')), ['d1', 'd2', FICHE_CRITERES.cle])
  const change = redacteur({}, { fiches: [F1], client: client({ ...NORA, email: 'nora.lambert@example.com' }, { ...HUGO, email: null }) })
  const suite = change.reprendre(garde, JOUR).etat
  verifier('… adresse corrigée : elle suit ; adresse effacée, fiche déliée : gardées, dites, et le texte est intact', [change.adresses(suite), suite.a.map((d) => change.sansAdresse(d)?.court ?? null), suite.pieces.map((p) => change.indisponible(p)?.court ?? null), suite.objet, debutTexte(suite)],
    [['nora.lambert@example.com'], [null, 'plus d’adresse mail'], [null, 'plus liée à ce client', null, 'plus au dossier'], 'Deux biens pour votre projet à Reims', ['Bonjour Nora et Hugo,']])
  verifier('… et rien ne part tant qu’on n’a pas tranché : la personne, puis la pièce', [change.obstacle({ ...suite, enSaisie: { copie: null, adresses: {} } })?.texte, change.obstacle({ ...suite, a: A(NORA), enSaisie: { copie: null, adresses: {} } })?.texte],
    ['Hugo Petit n’a plus d’adresse mail. Ajoutez-la, ou retirez cette personne du mail.', '« Fiche 3 rue Buirette » n’est plus liée à ce client. Retirez cette pièce du mail.'])
  verifier('… repris depuis une autre fiche : le dire, elle n’y est pas', redacteur({ ficheId: 'f3' }, { fiches: [F1, F2, fiche('f3', '8 rue Zola')] }).reprendre({ ...garde, pieces: [] }, JOUR).note, 'Fiche 8 rue Zola n’y est pas jointe.')
  verifier('… une fiche partie depuis, par un autre mail : le dire ; partie avant, on le savait', ['2026-12-30T12:05:00.123456+00:00', '2026-12-30T11:55:00.123456+00:00'].map((quand) => redacteur({}, { envois: new Map([['f2', quand]]) }).reprendre(garde, JOUR).note), ['Fiche 3 rue Buirette a été envoyée à ce client depuis.', null])
  verifier('… modèle supprimé depuis : le texte reste', [r.reprendre({ ...garde, modele: 'disparu', corps: 'Mon texte' }, JOUR).etat].map((e) => [e.modele, e.corps]), [['', 'Mon texte']])
  verifier('… illisible, ou d’une autre forme : ignoré', [estMailGarde(JSON.parse(JSON.stringify(garde))), estMailGarde({ ...garde, enSaisie: undefined }), estMailGarde({ corps: 'x' }), estMailGarde(null), estMailGarde('x')], [true, false, false, false, false])
  // D'une version de Studio à l'autre, une pièce ou un destinataire changent de forme : la fenêtre s'ouvrait en erreur, à chaque fois
  verifier('… pièce ou destinataire d’une autre version : ignoré aussi', [
    [{ type: 'fiche', ficheId: 'f1', nom: 'Fiche 14 rue de Courcelles', auto: false }], [{ type: 'document', id: 'd1', nom: 'a.pdf' }], [{ type: 'lien', id: 'x', nom: 'x' }], [null], ['f1'],
  ].map((pieces) => estMailGarde({ ...garde, pieces })).concat([{ a: ['p1'] }, { a: [{ id: 'p1', nom: 'Nora Lambert' }] }, { copies: [{ email: 'x' }] }].map((m) => estMailGarde({ ...garde, ...m }))), Array(8).fill(false))
}

{
  // Modèles enregistrés ou retirés depuis la fenêtre
  const VISITE: ModeleMail = { id: 'm1', base: null, nom: 'Visite', objet: 'Votre visite', corps: 'Bonjour [prénoms],\n\nMerci.' }
  const fenetre = (etat: Etat, miens: ModeleMail[] = []): EtatFenetre => ({ donnees: { ...donnees, miens }, etat, retour: null })
  const avecVisite = redacteur({}, { miens: [VISITE] })
  const visite = avecVisite.appliquer(vide, 'm1')
  const corrige = { ...VISITE, corps: 'Bonjour [prénoms],\n\nMerci à vous.' }
  verifier('Modèle modifié : le mail qui en venait sans retouche suit', debutTexte(modeleEnregistre(AMORCE, fenetre(visite, [VISITE]), corrige).etat, 3), ['Bonjour Nora et Hugo,', '', 'Merci à vous.'])
  const tape = { ...visite, corps: `${visite.corps}\nÀ mardi.` }
  verifier('… un texte retouché reste', modeleEnregistre(AMORCE, fenetre(tape, [VISITE]), corrige).etat, tape)
  const ecrit = { ...vide, corps: 'Bonjour Nora et Hugo,\n\nMon texte à moi.' }
  const neuf = modeleEnregistre(AMORCE, fenetre(ecrit), { ...VISITE, id: 'm2', corps: 'Bonjour [prénoms],\n\nMon texte à moi.' })
  verifier('« Garder ce texte comme modèle » : le mail se range sous lui, texte intact', [neuf.etat.modele, neuf.etat.corps, neuf.donnees.miens.length], ['m2', ecrit.corps, 1])
  const parti = modeleRetire(neuf, 'm2')
  verifier('… puis le modèle supprimé : le mail garde son texte', [parti.etat.modele, parti.etat.corps, parti.donnees.miens], ['', ecrit.corps, []])
  const relance: ModeleMail = { ...VISITE, id: 'm5', nom: 'Relance', corps: 'Bonjour [prénoms],\n\nAvez-vous pu regarder ce que je vous ai envoyé ?' }
  const relancee = modeleEnregistre(AMORCE, fenetre({ ...pret, corps: 'Bonjour Nora et Hugo,\n\nAvez-vous pu regarder ce que je vous ai envoyé ?' }), relance)
  const apresRelance = new Redacteur(AMORCE, relancee.donnees)
  verifier('« Relance » tirée de « Proposition » : un modèle de plus, qui ne joint aucune fiche', [apresRelance.modeles.map((m) => m.nom), cles(apresRelance.appliquer(vide, 'm5'))], [['Proposition', 'Documents à fournir', 'Satisfaction', 'Relance'], []])
  const maVersion: ModeleMail = { ...VISITE, id: 'm3', base: 'documents' }
  const surMaVersion = redacteur({}, { miens: [maVersion] }).appliquer(vide, 'documents')
  const revenue = modeleRetire(fenetre(surMaVersion, [maVersion]), 'm3')
  verifier('« Revenir au texte de base » : le mail aussi garde le sien, et peut être remplacé', [revenue.etat.modele, revenue.etat.corps === surMaVersion.corps, new Redacteur(AMORCE, revenue.donnees).retouche(revenue.etat)], ['documents', true, true])
  verifier('Sa version d’un texte de base remplace la précédente', modeleEnregistre(AMORCE, fenetre(vide, [maVersion]), { ...maVersion, id: 'm4' }).donnees.miens.map((m) => m.id), ['m4'])
}

{
  // Adresses et fichiers enregistrés depuis la fenêtre
  const depuis = (etat: Etat): EtatFenetre => ({ donnees: { ...donnees, client: client({ ...NORA, email: null }, HUGO, LEA) }, etat, retour: null })
  const seul = new Redacteur(AMORCE, depuis(vide).donnees).depart()
  const tapees = { ...seul, enSaisie: { copie: null, adresses: { p1: 'nora@ex', p3: 'lea@example.com' } } }
  const une = adresseAjoutee(AMORCE, depuis(tapees), 'p3', 'lea@example.com')
  const deux = adresseAjoutee(AMORCE, une, 'p1', 'nora@example.com')
  verifier('Deux adresses ajoutées coup sur coup : les deux reçoivent le mail, dans l’ordre de la fiche', [ids(une.etat), Object.keys(une.etat.enSaisie.adresses), ids(deux.etat), deux.etat.enSaisie.adresses, debutTexte(deux.etat)], [['p2', 'p3'], ['p1'], ['p1', 'p2', 'p3'], {}, ['Bonjour Nora, Hugo et Léa,']])
  const perdue = { ...depuis(vide), etat: vide }
  verifier('Adresse perdue, remise d’ici : la personne était restée au mail, elle n’y est pas deux fois', [new Redacteur(AMORCE, perdue.donnees).sansAdresse(vide.a[0])?.court, ids(adresseAjoutee(AMORCE, perdue, 'p1', 'n@example.com').etat)], ['plus d’adresse mail', ['p1', 'p2']])
  const f: EtatFenetre = { donnees, etat: pret, retour: null }
  const ranges = documentsAjoutes(AMORCE, documentsAjoutes(AMORCE, f, [{ document: document('avis', { confidentiel: true }), lisible: false }]), [{ document: document('d3'), lisible: true }])
  const x = new Redacteur(AMORCE, ranges.donnees)
  verifier('Fichiers rangés au dossier : joints aussitôt ; illisible pour elle, il le dit et ne part pas, même après un autre', [cles(ranges.etat), ranges.etat.pieces.map((p) => x.indisponible(p)?.court ?? null), ranges.donnees.documents.map((d) => d.id), x.obstacle(ranges.etat)?.texte],
    [['f1', 'f2', 'avis', 'd3'], [null, null, 'au dossier, mais vous n’y avez plus accès', null], ['d3', 'd1', 'd2'], '« avis.pdf » est confidentiel : seuls le chargé du client, le référent et les admins y ont accès. Retirez cette pièce du mail.'])
}

{
  // Le dossier relu, avant l'envoi ou de retour sur la fenêtre
  const lu = (m: Partial<DossierMail> = {}): DossierMail => ({ client: donnees.client, statutAffiche: 'libre', fiches: donnees.fiches, documents: donnees.documents, envois: new Map(), ...m })
  const ecrit: Etat = { ...pret, corps: `${pret.corps}\nP.-S. À mardi.`, pieces: [...pret.pieces, pieceDocument(document('d1'))] }
  const f: EtatFenetre = { donnees, etat: ecrit, retour: null }
  const regle = (x: EtatFenetre) => new Redacteur(AMORCE, x.donnees)
  verifier('Rien n’a changé : rien à dire, le mail est le même', [confronter(AMORCE, f, lu(), T)].map((x) => [x.etat, x.retour]), [[ecrit, null]])
  const corrigee = confronter(AMORCE, f, lu({ client: client({ ...NORA, email: 'nora.lambert@example.com' }, HUGO, LEA) }), T)
  verifier('Adresse corrigée ailleurs : le mail y va, sans rien demander', [corrigee.retour, regle(corrigee).demande(corrigee.etat).destinataires], [null, ['nora.lambert@example.com', 'hugo@example.com']])
  const prenom = confronter(AMORCE, f, lu({ client: client({ ...NORA, prenom: 'Norah' }, HUGO, LEA) }), T)
  verifier('Prénom corrigé ailleurs : le texte suit, et rien ne part sans qu’on l’ait relu', [debutTexte(prenom.etat), prenom.retour?.texte], [['Bonjour Norah et Hugo,'], 'Le texte a suivi un changement sur la fiche du client. Relisez-le, puis envoyez.'])

  // Ce qui ne peut plus partir reste, le dit, et revient de lui-même
  const effacee = confronter(AMORCE, f, lu({ client: client(NORA, { ...HUGO, email: null }, LEA), documents: [] }), T)
  verifier('Adresse effacée, document supprimé : rien n’est retiré, le texte ne bouge pas, et l’envoi attend', [ids(effacee.etat), cles(effacee.etat), effacee.etat.corps === ecrit.corps, regle(effacee).obstacle(effacee.etat)?.texte],
    [['p1', 'p2'], ['f1', 'f2', 'd1'], true, 'Hugo Petit n’a plus d’adresse mail. Ajoutez-la, ou retirez cette personne du mail.'])
  const tapeApres = regle(effacee).changer({ ...effacee.etat, corps: `${effacee.etat.corps}\nEncore une phrase.` }, { a: A(NORA) })
  verifier('… la personne écrit la suite, retire Hugo : le devis attend toujours', [regle(effacee).obstacle(tapeApres)?.texte, debutTexte(tapeApres)], ['« d1.pdf » n’est plus au dossier. Retirez cette pièce du mail.', ['Bonjour Nora,']])
  const remise = confronter(AMORCE, effacee, lu(), T)
  verifier('… adresse et document remis ailleurs : tout repart, sans rien refaire', [regle(remise).obstacle(remise.etat), remise.etat, remise.retour], [null, ecrit, null])
  const disparue = confronter(AMORCE, f, lu({ client: client(NORA, LEA) }), T)
  const mal = confronter(AMORCE, f, lu({ client: client(NORA, { ...HUGO, email: 'hugo@example.com.' }, LEA) }), T)
  verifier('Adresse mal écrite, reprise de Notion : dite avant Microsoft, et corrigée d’ici', [regle(mal).obstacle(mal.etat)?.texte, regle(mal).adresses(mal.etat), regle(adresseAjoutee(AMORCE, mal, 'p2', 'hugo@example.com')).obstacle(mal.etat)],
    ['L’adresse de Hugo Petit est mal écrite : « hugo@example.com. ». Corrigez-la, ou retirez cette personne du mail.', ['nora@example.com'], null])
  const tient = (f: EtatFenetre) => regle(f).obstacle(f.etat)?.dossier ?? false
  verifier('Ce que le dossier disait se relit avant d’être refusé ; ce que la personne a laissé, non', [effacee, mal, { ...mal, etat: { ...mal.etat, a: [] } }, { ...effacee, etat: { ...effacee.etat, a: A(NORA), pieces: [], objet: '' } }].map(tient), [true, true, false, false])
  verifier('Personne retirée du client : gardée sous son nom, et l’envoi attend', [disparue.etat.a[1], regle(disparue).obstacle(disparue.etat)?.texte], [destinataire(HUGO), 'Hugo Petit n’est plus sur la fiche du client. Retirez cette personne du mail.'])
  const inachevee = confronter(AMORCE, f, lu({ fiches: [{ ...F1, simulee: false, version: 'v2' }, F2] }), T)
  verifier('Simulation vidée pendant l’écriture : la fiche reste, sans PDF, et l’envoi attend', [cles(inachevee.etat), regle(inachevee).enPreparation(inachevee.etat.pieces[0]), regle(inachevee).obstacle(inachevee.etat)?.texte, inachevee.retour], [['f1', 'f2', 'd1'], false, 'La simulation de « Fiche 14 rue de Courcelles » est à terminer. Terminez-la, ou retirez cette pièce du mail.', null])
  const terminee = confronter(AMORCE, inachevee, lu({ fiches: [{ ...F1, version: 'v3' }, F2] }), T)
  verifier('… terminée ailleurs : elle se prépare d’elle-même', [regle(terminee).enPreparation(terminee.etat.pieces[0]), regle(terminee).indisponible(terminee.etat.pieces[0])], [true, null])

  const modifiee = confronter(AMORCE, f, lu({ fiches: [{ ...F1, adresse: '16 rue de Courcelles', version: 'v2' }, F2] }), T)
  verifier('Fiche corrigée : elle se refait, sous son nouveau nom, et le texte suit', [enFiches(modifiee.etat.pieces).map((p) => [p.nom, r.enPreparation(p)]), modifiee.etat.corps.includes('- 16 rue de Courcelles, à Reims'), modifiee.retour?.texte],
    [[['Fiche 16 rue de Courcelles', true], ['Fiche 3 rue Buirette', false]], true, 'Fiche 16 rue de Courcelles n’était plus à jour : elle se refait. Regardez-la si besoin, puis envoyez.'])
  const lendemain = confronter(AMORCE, f, lu(), T + 24 * 3600_000)
  verifier('Le lendemain : les fiches se refont, les documents restent', [enFiches(lendemain.etat.pieces).every((p) => r.enPreparation(p)), cles(lendemain.etat), lendemain.retour?.texte.includes('n’étaient plus à jour')], [true, ['f1', 'f2', 'd1'], true])
  const envoyee = confronter(AMORCE, f, lu({ envois: new Map([['f1', '2026-12-30T11:59:00Z']]) }), T)
  verifier('Fiche partie entre-temps par un autre mail : la personne le sait avant d’envoyer', [envoyee.retour, confronter(AMORCE, envoyee, lu({ envois: new Map([['f1', '2026-12-30T11:59:00Z']]) }), T).retour === envoyee.retour], [{ ton: 'attention', texte: 'Fiche 14 rue de Courcelles vient d’être envoyée à ce client. Retirez-la si besoin, puis envoyez.' }, true])
  const refuse: EtatFenetre = { ...f, retour: { ton: 'erreur', texte: 'Refusé.' } }
  const lesDeux = confronter(AMORCE, refuse, lu({ envois: new Map([['f1', '2026-12-30T11:59:00Z']]) }), T)
  verifier('… en plus de ce qu’on lui disait déjà, et une seule fois', [lesDeux.retour, confronter(AMORCE, { ...lesDeux, donnees }, lu({ envois: new Map([['f1', '2026-12-30T11:59:00Z']]) }), T).retour], Array(2).fill({ ton: 'erreur', texte: 'Refusé. Fiche 14 rue de Courcelles vient d’être envoyée à ce client. Retirez-la si besoin, puis envoyez.' }))
  const tapee: EtatFenetre = { ...f, etat: { ...ecrit, enSaisie: { copie: null, adresses: { p3: 'lea@ex' } } } }
  const servie = confronter(AMORCE, tapee, lu({ client: client(NORA, HUGO, { ...LEA, email: 'lea@example.com' }) }), T)
  verifier('Adresse tapée pour une personne qui en a une maintenant : elle reçoit le mail, le bonjour suit, rien ne reste en suspens', [ids(servie.etat), debutTexte(servie.etat), servie.etat.enSaisie.adresses, regle(servie).obstacle(servie.etat)], [['p1', 'p2', 'p3'], ['Bonjour Nora, Hugo et Léa,'], {}, null])
  const encours: EtatFenetre = { ...f, etat: { ...proposition }, retour: { ton: 'erreur', texte: 'déjà dit' } }
  verifier('PDF encore en route : il n’est pas refait, et ce qui était dit le reste', [confronter(AMORCE, encours, lu({ fiches: [{ ...F1, version: 'v2' }, F2] }), T)].map((x) => [enFiches(x.etat.pieces).map((p) => p.essai), x.retour?.texte]), [[[0, 0], 'déjà dit']])
}

// ─── 6. Suivre un envoi ───────────────────────────────────────────────────────

// Le clavier : Studio vient de le donner à un champ, et la touche Entrée d'avant y tomberait
{
  const [envoyer, champ] = [{}, { focus() {} } as unknown as HTMLElement]
  const touche = (target: unknown, m: { key?: string; repeat?: boolean } = {}) => {
    let retenue = false
    retenirTouche({ key: 'Enter', repeat: false, ...m, target, preventDefault: () => { retenue = true }, stopPropagation: () => undefined } as unknown as Parameters<typeof retenirTouche>[0])
    return retenue
  }
  const avant = touche(envoyer)
  prendreClavier(champ)
  verifier('Entrée tenue, ou pressée deux fois : rien sur ce qui vient de prendre le clavier ; ailleurs, ou une autre touche, si', [avant, touche(champ, { repeat: true }), touche(champ), touche(champ, { key: 'a' }), touche(envoyer), touche(envoyer, { repeat: true })], [false, true, true, false, false, false])
  const passe = performance.now() + 450
  while (performance.now() < passe) { /* la personne a lu */ }
  verifier('… un peu après, la touche agit de nouveau, tenue ou non', [touche(champ), touche(champ, { repeat: true })], [false, false])
}

const etat = (statut: EtatEnvoi['statut'], m: Partial<EtatEnvoi> = {}): EtatEnvoi => ({ id: 'm1', statut, code: null, simule: false, ...m })
/** Ce que la fenêtre conclut, le nombre de questions à la base et l'attente, sans attendre pour de vrai. */
async function suivreEnvoi(reponse: EtatEnvoi | Error, lectures: (EtatEnvoi | null | Error)[]) {
  let [questions, attente] = [0, 0]
  const resultat = await envoyerEtSuivre({ cle: 'k' } as MailAEcrire,
    async () => { if (reponse instanceof Error) throw reponse; return reponse },
    async () => { const l = lectures[Math.min(questions++, lectures.length - 1)]; if (l instanceof Error) throw l; return l },
    async (ms) => { attente += ms },
  ).then((e) => [e.statut, e.code], (err) => [err instanceof ReponsePerdue ? 'perdue' : (err as Error).message, null])
  return { resultat, questions, secondes: Math.round(attente / 1000) }
}
async function envois() {
  verifier('Réponse reçue : aucune question', await suivreEnvoi(etat('envoye'), []), { resultat: ['envoye', null], questions: 0, secondes: 0 })
  verifier('Refus : la raison', (await suivreEnvoi(etat('echec', { code: 'boite_non_autorisee' }), [])).resultat, ['echec', 'boite_non_autorisee'])
  verifier('Session expirée : dit tout de suite', await suivreEnvoi(new Error('session_perdue'), []), { resultat: ['session_perdue', null], questions: 0, secondes: 0 })
  verifier('Réponse perdue, mail parti', (await suivreEnvoi(new ReponsePerdue(), [null, etat('en_cours'), etat('envoye')])).resultat, ['envoye', null])
  verifier('Réponse perdue, jamais arrivé au serveur : quatre absences, neuf secondes', await suivreEnvoi(new ReponsePerdue(), [null]), { resultat: ['echec', 'reseau'], questions: 4, secondes: 9 })
  verifier('… Studio en panne, connexion présente : ne pas parler de réseau', (await suivreEnvoi(new ReponsePerdue(true), [null])).resultat, ['echec', null])
  verifier('Hors ligne : on ne sait pas, et on le dit au bout de treize secondes', await suivreEnvoi(new ReponsePerdue(), [new ReponsePerdue()]), { resultat: ['perdue', null], questions: 5, secondes: 13 })
  verifier('… même si l’envoi avait commencé', (await suivreEnvoi(etat('en_cours'), [new ReponsePerdue()])).resultat, ['perdue', null])
  verifier('Hors ligne un moment, puis la réponse', (await suivreEnvoi(new ReponsePerdue(), [new ReponsePerdue(), new ReponsePerdue(), etat('envoye')])).resultat, ['envoye', null])
  const long = await suivreEnvoi(etat('en_cours'), [etat('en_cours')])
  verifier('Toujours en cours : incertain, après plus d’une minute (la route en prend une au plus)', [long.resultat, long.secondes > 60, long.secondes < 120], [['incertain', null], true, true])
}

async function reprises() {
  /** La fenêtre rouverte sur un envoi inscrit il y a `minutes`, encore en cours pendant `lectures`. */
  const rouvrir = async (minutes: number, lectures: (EtatEnvoi | null | Error)[]) => {
    let [questions, attente] = [0, 0]
    const e = await suiteEnvoi('k', async () => { const l = lectures[Math.min(questions++, lectures.length - 1)]; if (l instanceof Error) throw l; return l && { ...l, inscritLe: new Date(T - minutes * 60_000).toISOString() } }, async (ms) => { attente += ms }, () => T + attente)
      .catch((err) => (err as Error).message)
    return [typeof e === 'string' ? e : e?.statut ?? null, questions]
  }
  verifier('Fenêtre rouverte : déjà parti, jamais inscrit, base injoignable', [await rouvrir(5, [etat('envoye')]), await rouvrir(5, [null]), await rouvrir(5, [new ReponsePerdue()])], [['envoye', 1], [null, 1], ['reseau', 1]])
  verifier('… pendant l’envoi : elle attend qu’il finisse, même si une question se perd', await rouvrir(0, [etat('en_cours'), new ReponsePerdue(), etat('en_cours'), etat('envoye')]), ['envoye', 4])
  verifier('… en cours depuis trois minutes : le serveur s’est arrêté, on ne sait pas', await rouvrir(3, [etat('en_cours')]), ['incertain', 1])
}

{
  const pdf = { version: '2026-12-30 a,b', faiteLe: T - 3600_000 }
  const minuit = Date.parse('2026-12-29T23:05:00Z')   // 0 h 05 à Paris
  verifier('PDF d’une fiche : refait si elle a changé (photo comprise), ou s’il date de la veille à Paris', [
    fichePerimee(pdf, '2026-12-30 a,b', T), fichePerimee(pdf, '2026-12-30 a', T), fichePerimee({ ...pdf, faiteLe: minuit }, pdf.version, T), fichePerimee({ ...pdf, faiteLe: minuit - 10 * 60_000 }, pdf.version, minuit),
  ], [false, true, false, true])
}
const mail = (id: string, statut: EtatEnvoi['statut'], minutes: number, m: Record<string, unknown> = {}) => ({
  id, client_id: 'c1', operation_id: null, utilisateur_id: 'q', objet: 'Deux biens', statut, erreur: null, created_at: new Date(T - minutes * 60_000).toISOString(), clients: { nom: 'Nora Lambert' }, ...m,
})
verifier('Admins : échec, incertain, sans réponse depuis dix minutes ; jamais un mail reparti ensuite, ni un envoi en cours', nonPartis([
  mail('a', 'en_cours', 2, { objet: 'A' }), mail('b', 'en_cours', 15, { objet: 'B' }), mail('c', 'envoye', 20), mail('d', 'echec', 25, { erreur: 'adresse_refusee' }),
  mail('e', 'echec', 30, { objet: 'E', operation_id: 'o1', erreur: 'boite_non_autorisee' }), mail('f', 'envoye', 60, { objet: 'E', operation_id: 'o1' }), mail('g', 'incertain', 90, { objet: 'G' }),
], T).map((m) => [m.id, m.lien, m.raison]), [
  ['b', '/clients/c1', 'sans réponse de Microsoft, son auteur doit vérifier'], ['e', '/operations/o1', 'sa boîte Outlook n’est pas reliée à Studio'], ['g', '/clients/c1', 'sans réponse de Microsoft, son auteur doit vérifier'],
])

{
  const m = (id: string, statut: EtatEnvoi['statut'], minutes: number, plus: Partial<MailDossier> = {}) => ({ id, statut, objet: id, code: null, creeLe: new Date(T - minutes * 60_000).toISOString(), ...plus }) as MailDossier
  verifier('Auteur : ce qu’il doit dire ; un « non » se corrige pendant une heure, sauf mail renvoyé depuis', aTrancher([
    m('incertain', 'incertain', 1), m('lancé', 'en_cours', 1), m('muet', 'en_cours', 3), m('non', 'echec', 30, { code: 'non_parti' }), m('vieux non', 'echec', 70, { code: 'non_parti' }),
    m('renvoyé', 'echec', 30, { code: 'non_parti' }), m('renvoyé 2', 'envoye', 20, { objet: 'renvoyé' }), m('refus', 'echec', 5, { code: 'boite_pleine' }), m('parti', 'envoye', 5),
  ], T).map((x) => x.id), ['incertain', 'muet', 'non'])
}

envois().then(reprises).then(() => {
  console.log(`${verifications} vérifications, ${echecs} échec(s).`)
  if (echecs) process.exit(1)
})
