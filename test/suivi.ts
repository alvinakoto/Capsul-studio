// Codes du suivi et téléphones (v2, sprint 1). Lancer avec : npx tsx test/suivi.ts
//   1. L'ordre des étapes de lib/data/suivi.ts est celui de private.rang_etape (migration du squelette).
//   2. Les listes de codes suivent les contraintes CHECK des migrations : clients, opérations,
//      partenaires, fonctions des comptes, types de bien des fiches et des opérations.
//   3. Normalisation des téléphones au format E.164 exigé par la base, et affichage.
//   4. Recherche tolérante de l'écran Clients (accents, casse, ordre des mots, téléphone).
//   5. Traduction en français des erreurs de la base (erreurs nommées, 23505, 23514, RLS, réseau).
//   6. Comptes proposés comme chargé d'un client (actifs, fonction « charge »), droits prévus sur un client.
//   7. Modification rapide : contrôles du nom affiché et de la date de signature.
//   8. Montants saisis : milliers séparés, lecture d'un montant tapé ou collé.
// Lit les fichiers de supabase/migrations par leur nom (*_v2_squelette.sql…) : aucun accès à la base.

import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import {
  CATEGORIES_PARTENAIRE, ETAPES, EXPLOITATIONS_OPERATION, EXPLOITATIONS_RECHERCHEES, FONCTIONS, LIBELLES_ETAPE,
  LIBELLES_ORIGINE, LIBELLES_STATUT_CLIENT, LIBELLES_TYPE_CLIENT, ORIGINES, ORIGINES_SAISIES, STATUTS_CLIENT,
  TYPES_CLIENT, rangEtape,
} from '../lib/data/suivi'
import { LIBELLES_TYPE_BIEN, TYPES_BIEN_FICHE, TYPES_BIEN_OPERATION, TYPOLOGIES } from '../lib/data/typesBien'
import { TYPES_LOT } from '../lib/data/immeuble'
import {
  TELEPHONE_E164, afficherTelephone, chiffresTelephone, drapeau, exempleTelephone, lienTel, lienWhatsApp, listePays, paysTelephone,
  telephoneE164, telephonePourSaisie,
} from '../lib/utils/telephone'
import {
  EMAIL_VALIDE, erreurDateSignature, erreurNomClient, erreursPersonne, messageErreurClient, nomClientSuggere, normaliserEmail,
  personneVersColonnes, peutModifierClient, PERSONNE_VIDE, type Client,
} from '../lib/supabase/clients'
import { EcritureRefusee } from '../lib/supabase/ecriture'
import { lireMontant, montantSaisi } from '../lib/utils/format'
import { peutEtreCharge, type Compte } from '../lib/supabase/charge'
import { correspondCriteres, correspondRecherche, CRITERES_RECHERCHE_VIDES } from '../components/clients/recherche'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}

// ─── Migrations ───────────────────────────────────────────────────────────────

const DOSSIER = join(__dirname, '..', 'supabase', 'migrations')

/** Contenu de la migration dont le nom se termine ainsi (une seule doit convenir). */
function migration(suffixe: string): string {
  const fichiers = readdirSync(DOSSIER).filter((f) => f.endsWith(suffixe))
  if (fichiers.length !== 1) throw new Error(`${fichiers.length} fichier(s) *${suffixe} dans supabase/migrations`)
  return readFileSync(join(DOSSIER, fichiers[0]), 'utf8')
}

/** Texte de « create table <table> ( … ); ». */
function table(sql: string, nom: string): string {
  const debut = sql.indexOf(`create table ${nom} (`)
  if (debut < 0) throw new Error(`table ${nom} introuvable`)
  return sql.slice(debut, sql.indexOf('\n);', debut))
}

const valeurs = (liste: string) => [...liste.matchAll(/'([^']*)'/g)].map((m) => m[1])

/** Codes d'une contrainte « check (col in (…)) » ou « check (col <@ array[…]) ». */
function codes(texte: string, colonne: string): string[] {
  const dans = texte.match(new RegExp(`check \\(${colonne} in \\(([^)]*)\\)`))
  const tableau = texte.match(new RegExp(`check \\(${colonne} <@ array\\[([^\\]]*)\\]`))
  const trouve = dans ?? tableau
  if (!trouve) throw new Error(`contrainte de ${colonne} introuvable`)
  return valeurs(trouve[1])
}

const squelette = migration('_v2_squelette.sql')
const socle = migration('_v2_socle.sql')
const base = migration('_schema_initial.sql')
const clients = table(squelette, 'public.clients')
const contacts = table(squelette, 'public.contacts')
const operations = table(squelette, 'public.operations')
const partenaires = table(squelette, 'public.partenaires')

// 1. Étapes : même liste, même ordre que private.rang_etape
{
  const rang = squelette.match(/function private\.rang_etape[\s\S]*?array\[([^\]]*)\]/)
  verifier('private.rang_etape trouvée', !!rang, true)
  verifier('Étapes : ordre de private.rang_etape', [...ETAPES], rang ? valeurs(rang[1]) : null)
  verifier('Étapes : contrainte operations.etape', [...ETAPES], codes(operations, 'etape'))
  verifier('rangEtape(sous_offre)', rangEtape('sous_offre'), 1)
  verifier('rangEtape(terminee)', rangEtape('terminee'), 7)
  verifier('Libellés des étapes', Object.keys(LIBELLES_ETAPE), [...ETAPES])
  verifier('Libellé de l’étape finale', LIBELLES_ETAPE.terminee, 'Terminée')
}

// 2. Codes et libellés
{
  verifier('Statuts saisis : contrainte clients.statut', [...STATUTS_CLIENT], codes(clients, 'statut'))
  verifier('Libellés des 7 statuts de Notion', Object.keys(LIBELLES_STATUT_CLIENT).length, 7)
  verifier('Types de client : contrainte clients.type_client', [...TYPES_CLIENT], codes(clients, 'type_client'))
  verifier('Libellés des types de client', Object.keys(LIBELLES_TYPE_CLIENT), [...TYPES_CLIENT])
  verifier('Origines : contrainte clients.origine', [...ORIGINES], codes(migration('_v2_origine_linkedin.sql'), 'origine'))
  verifier('Origines saisies : sans « inconnue »', ORIGINES_SAISIES, ORIGINES.filter((o) => o !== 'inconnue'))
  verifier('Libellés des origines', Object.keys(LIBELLES_ORIGINE), [...ORIGINES])
  verifier('Exploitations recherchées : contrainte clients.exploitations_recherchees',
    [...EXPLOITATIONS_RECHERCHEES], codes(clients, 'exploitations_recherchees'))
  verifier('Exploitations d’une opération : contrainte operations.exploitations',
    [...EXPLOITATIONS_OPERATION], codes(operations, 'exploitations'))
  verifier('Catégories de partenaire : contrainte partenaires.categories',
    [...CATEGORIES_PARTENAIRE], codes(partenaires, 'categories'))
  verifier('Fonctions : contrainte users.fonctions (socle)', [...FONCTIONS], codes(socle, 'fonctions'))
  verifier('Types de bien d’une opération : contrainte operations.type_bien',
    [...TYPES_BIEN_OPERATION], codes(operations, 'type_bien'))
  const fiche = base.match(/projects_type_bien_check CHECK \(\(type_bien = ANY \(ARRAY\[([^\]]*)\]/)
  verifier('Types de bien d’une fiche : contrainte projects.type_bien (schéma de base)',
    [...TYPES_BIEN_FICHE], fiche ? valeurs(fiche[1]) : null)
  verifier('Typologies des lots : les fiches sans maison ni immeuble', [...TYPES_LOT], [...TYPOLOGIES])
  verifier('Libellés des types de bien', Object.keys(LIBELLES_TYPE_BIEN), [...TYPES_BIEN_OPERATION])
}

// 3. Téléphones et mails : mêmes règles que les contraintes de contacts
{
  const regleTelephone = contacts.match(/check \(telephone ~ '([^']*)'\)/)
  verifier('Règle E.164 identique à la contrainte contacts.telephone', TELEPHONE_E164.source, regleTelephone?.[1])
  const regleEmail = contacts.match(/email ~ '([^']*)'/)
  verifier('Règle du mail identique à la contrainte contacts.email', EMAIL_VALIDE.source, regleEmail?.[1])

  const francais = [
    '06 12 34 56 78', '0612345678', '06.12.34.56.78', '06-12-34-56-78', '+33 6 12 34 56 78',
    '+33 (0)6 12 34 56 78', '0033 6 12 34 56 78', '+33 06 12 34 56 78', '33612345678', ' 06 12 34 56 78 ',
  ]
  for (const saisie of francais) verifier(`telephoneE164(${JSON.stringify(saisie)})`, telephoneE164(saisie), '+33612345678')
  verifier('Fixe : 01 23 45 67 89', telephoneE164('01 23 45 67 89'), '+33123456789')
  verifier('Étranger : +44 7911 123456', telephoneE164('+44 7911 123456'), '+447911123456')
  verifier('Étranger : 0044 7911 123456', telephoneE164('0044 7911 123456'), '+447911123456')
  verifier('Guadeloupe : 0690 12 34 56', telephoneE164('0690 12 34 56'), '+590690123456')
  verifier('La Réunion : 0692 12 34 56', telephoneE164('0692 12 34 56'), '+262692123456')
  verifier('Martinique : 0596 11 22 33', telephoneE164('0596 11 22 33'), '+596596112233')
  for (const saisie of ['', '12345', '06 12 34 56', '06 12 34 56 78 9', 'abc', '+0612345678', '06 12 34 56 7a',
    '+33 6 12 34 56', '06 12 34 56 78 (bureau)']) {
    verifier(`Refusé : ${JSON.stringify(saisie)}`, telephoneE164(saisie), null)
  }
  for (const e164 of ['+33612345678', '+447911123456', '+590690123456', '+14155550132']) {
    verifier(`${e164} respecte la contrainte de la base`, TELEPHONE_E164.test(e164), true)
  }
  verifier('Affichage français', afficherTelephone('+33612345678'), '06 12 34 56 78')
  verifier('Affichage outre-mer', afficherTelephone('+590690123456'), '06 90 12 34 56')
  verifier('Affichage étranger', afficherTelephone('+447911123456'), '+44 7911 123456')
  verifier('Affichage suisse', afficherTelephone('+41791234567'), '+41 79 123 45 67')
  verifier('Affichage relu à l’identique', telephoneE164(afficherTelephone('+590690123456')), '+590690123456')
  verifier('Chiffres pour la recherche', chiffresTelephone('+33612345678'), ['33612345678', '0612345678'])
  verifier('Chiffres pour la recherche, étranger', chiffresTelephone('+41791234567'), ['41791234567', '0791234567', '791234567'])

  // Numéros étrangers, pays choisi à côté du numéro
  const etrangers: [string, string, string | null][] = [
    ['079 123 45 67', 'CH', '+41791234567'],
    ['0470 12 34 56', 'BE', '+32470123456'],
    ['06 1234 5678', 'IT', '+390612345678'], // l'Italie garde le 0
    ['(415) 555-2671', 'US', '+14155552671'],
    ['07911 123456', 'GB', '+447911123456'],
    ['621 12 34 56', 'LU', '+352621123456'],
    ['06 12 34 56 78', 'MA', '+212612345678'],
    ['0690 12 34 56', 'GP', '+590690123456'],
    ['+41 79 123 45 67', 'FR', '+41791234567'], // l'indicatif l'emporte sur le pays choisi
    ['0041 79 123 45 67', 'FR', '+41791234567'],
    ['+33 6 12 34 56 78', 'CH', '+33612345678'],
    ['0470 12 34 56 78', 'BE', null], // deux chiffres de trop pour la Belgique
    ['123', 'CH', null],
    ['079 123 45 67', 'XX', null], // pays inconnu
  ]
  for (const [saisie, pays, attendu] of etrangers) {
    verifier(`telephoneE164(${JSON.stringify(saisie)}, ${pays})`, telephoneE164(saisie, pays), attendu)
  }
  verifier('Saisie depuis la base : France', telephonePourSaisie('+33612345678'), { pays: 'FR', telephone: '06 12 34 56 78' })
  verifier('Saisie depuis la base : outre-mer reste en France', telephonePourSaisie('+590690123456'), { pays: 'FR', telephone: '06 90 12 34 56' })
  verifier('Saisie depuis la base : Suisse', telephonePourSaisie('+41791234567'), { pays: 'CH', telephone: '079 123 45 67' })
  verifier('Saisie : le Canada choisi reste le Canada (+1)', telephonePourSaisie('+14155552671', 'CA'), { pays: 'CA', telephone: '(415) 555-2671' })
  verifier('Saisie : indicatif tapé, le pays suit le numéro', telephonePourSaisie('+41791234567', 'FR'), { pays: 'CH', telephone: '079 123 45 67' })
  verifier('Saisie relue à l’identique (Suisse)', telephoneE164(telephonePourSaisie('+41791234567').telephone, 'CH'), '+41791234567')
  verifier('Pays : la France en tête', listePays()[0], { code: 'FR', nom: 'France', indicatif: '33' })
  verifier('Pays : nom français', paysTelephone('CH').nom, 'Suisse')
  verifier('Pays : liste complète', listePays().length > 240, true)
  verifier('Exemple suisse', exempleTelephone('CH'), '078 123 45 67')
  verifier('Drapeau', drapeau('CH'), '🇨🇭')
  verifier('Erreur : message du pays choisi',
    erreursPersonne({ ...PERSONNE_VIDE, prenom: 'Hugo', telephone: '123', pays: 'CH' }).telephone,
    'Numéro non reconnu (Suisse, +41). Exemple : 078 123 45 67.')
  verifier('Lien d’appel', lienTel('+33612345678'), 'tel:+33612345678')
  verifier('Lien WhatsApp', lienWhatsApp('+33612345678'), 'https://wa.me/33612345678')

  verifier('Mail en minuscules, sans espaces', normaliserEmail('  Hugo.Martin@Exemple.FR '), 'hugo.martin@exemple.fr')
  verifier('Mail vide', normaliserEmail('   '), null)
  verifier('Mail collé avec son nom, ses chevrons ou un point-virgule', ['Hugo Martin <hugo@exemple.fr>;', 'hugo@exemple.fr ;'].map(normaliserEmail), ['hugo@exemple.fr', 'hugo@exemple.fr'])
  verifier('Personne → colonnes de la base',
    personneVersColonnes({ ...PERSONNE_VIDE, prenom: ' Hugo ', nom: 'MARTIN', telephone: '06 12 34 56 78', email: 'Hugo@Exemple.fr' }),
    { prenom: 'Hugo', nom: 'MARTIN', email: 'hugo@exemple.fr', telephone: '+33612345678' })
  let refus = ''
  try { personneVersColonnes({ ...PERSONNE_VIDE, prenom: 'Hugo', telephone: '06 12' }) } catch (e) { refus = (e as Error).name }
  verifier('Téléphone invalide refusé avant la base', refus, 'SaisieInvalide')
}

// 4. Nom proposé et recherche tolérante
{
  const p = (prenom: string, nom: string) => ({ ...PERSONNE_VIDE, prenom, nom })
  verifier('Nom proposé, couple de même nom', nomClientSuggere([p('Hugo', 'MARTIN'), p('Katelyne', 'Martin')]), 'Hugo et Katelyne MARTIN')
  verifier('Nom proposé, noms différents', nomClientSuggere([p('Hugo', 'MARTIN'), p('Katelyne', 'DUPONT')]), 'Hugo MARTIN et Katelyne DUPONT')
  verifier('Nom proposé, une personne', nomClientSuggere([p('Kévin', 'de Sousa')]), 'Kévin de Sousa')
  verifier('Nom proposé, personne vide', nomClientSuggere([PERSONNE_VIDE]), '')

  const client = (nom: string, telephone: string | null, email: string | null): Client => ({
    id: nom, typeClient: 'particulier', nom, statut: 'libre', chargeId: null, dateSignature: '2026-12-04',
    budget: 150000, exploitations: ['lld'], villeIndifferente: false, villesHorsCatalogue: ['Niort'], notes: null,
    origine: 'site', apporteurPartenaireId: null, parrainClientId: null, originePrecision: null, aCompleter: false,
    creeLe: '', modifieLe: '', villeIds: ['troyes'],
    personnes: [{ id: 'p', clientId: nom, prenom: null, nom: null, email, telephone, principale: true, creeLe: '' }],
  })
  const kevin = client('Kévin de Sousa', '+33612345678', 'kevin.desousa@exemple.fr')
  verifier('Recherche sans accents ni casse', correspondRecherche(kevin, 'kevin DE sousa'), true)
  verifier('Recherche dans le désordre', correspondRecherche(client('Hugo et Katelyne', null, null), 'katelyne hugo'), true)
  verifier('Recherche par mail', correspondRecherche(kevin, 'desousa@exemple'), true)
  verifier('Recherche par téléphone national', correspondRecherche(kevin, '06 12 34'), true)
  verifier('Recherche par téléphone international', correspondRecherche(kevin, '+33 6 12'), true)
  verifier('Recherche sans résultat', correspondRecherche(kevin, 'martin'), false)

  const villes = [{ id: 'troyes', nom: 'Troyes' }, { id: 'reims', nom: 'Reims' }]
  verifier('Troyes à 140 000 € : budget et ville', correspondCriteres(kevin, { ...CRITERES_RECHERCHE_VIDES, ville: 'troyes', budgetMin: 140000 }, villes), true)
  verifier('Budget trop court', correspondCriteres(kevin, { ...CRITERES_RECHERCHE_VIDES, budgetMin: 160000 }, villes), false)
  verifier('Autre ville', correspondCriteres(kevin, { ...CRITERES_RECHERCHE_VIDES, ville: 'reims' }, villes), false)
  verifier('Ville hors catalogue', correspondCriteres(kevin, { ...CRITERES_RECHERCHE_VIDES, ville: 'hors:niort' }, villes), true)
  verifier('« Peu importe » répond à toutes les villes',
    correspondCriteres({ ...kevin, villeIds: [], villeIndifferente: true }, { ...CRITERES_RECHERCHE_VIDES, ville: 'reims' }, villes), true)
  verifier('Exploitation non recherchée', correspondCriteres(kevin, { ...CRITERES_RECHERCHE_VIDES, exploitation: 'lcd' }, villes), false)
}

// 5. Traduction des erreurs de la base (forme rendue par PostgREST : code, message, details)
{
  const erreur = (code: string, message: string, details: string | null = null) => ({ code, message, details, hint: null })
  const contrainte = (code: string, nom: string) => erreur(code, `violates constraint "${nom}"`)
  const cas: [string, unknown, RegExp][] = [
    ['acces_refuse', erreur('42501', 'acces_refuse'), /pas activé/],
    ['compte_inactif', erreur('P0001', 'compte_inactif'), /plus de compte actif/],
    ['reattribution_reservee', erreur('P0001', 'reattribution_reservee'), /chargé en place et les admins/],
    ['champ_non_autorise', erreur('P0001', 'champ_non_autorise', 'stade'), /Champ refusé par la base \(stade\)/],
    ['client_invalide', erreur('P0001', 'client_invalide'), /informations du client sont mal formées/],
    ['personnes_invalides', erreur('P0001', 'personnes_invalides'), /personnes du client sont mal formées/],
    ['nom_obligatoire', erreur('P0001', 'nom_obligatoire'), /nom du client est obligatoire/],
    ['ecriture_refusee', erreur('P0001', 'ecriture_refusee'), /client n’a pas été créé/],
    ['origine_obligatoire', erreur('P0001', 'origine_obligatoire'), /réservée à la reprise/],
    ['23505, deuxième personne principale', contrainte('23505', 'contacts_un_principal'), /déjà une personne principale/],
    ['23505, adresse en double', contrainte('23505', 'contacts_email_client'), /déjà celle d’une autre personne/],
    ['23514, mail invalide', contrainte('23514', 'contacts_email_check'), /Adresse mail invalide/],
    ['23514, téléphone invalide', contrainte('23514', 'contacts_telephone_check'), /Numéro de téléphone invalide/],
    ['23514, ni prénom ni nom', contrainte('23514', 'contacts_prenom_ou_nom_check'), /au moins un prénom ou un nom/],
    ['23514, date de signature', contrainte('23514', 'clients_signature_ou_reprise'), /date de signature/],
    ['42501, policy', erreur('42501', 'new row violates row-level security policy for table "contacts"'), /pas le droit de modifier ce client/],
    ['réseau', erreur('', 'TypeError: Failed to fetch'), /Connexion impossible/],
    ['inconnue : message brut entre parenthèses', erreur('XX000', 'panne'), /\(panne\)/],
  ]
  for (const [libelle, err, attendu] of cas) {
    const message = messageErreurClient(err)
    verifier(`Erreur traduite : ${libelle}`, attendu.test(message) ? 'ok' : message, 'ok')
  }
  verifier('Écriture refusée (0 ligne) : message du module', messageErreurClient(new EcritureRefusee('Refusée.')), 'Refusée.')
}

// ─── Comptes proposés comme chargé ────────────────────────────────────────────
{
  const compte = (nom: string, fonctions: string[], actif = true, role = 'charge'): Compte =>
    ({ id: nom, nom, email: '', role, actif, fonctions, admin: role === 'admin' && actif })
  const equipe = [
    compte('Chargé', ['charge']),
    compte('Back-office', ['gestion'], true, 'admin'),
    compte('Direction et chargé', ['direction', 'charge'], true, 'admin'),
    compte('Déco', ['deco']),
    compte('Chargé désactivé', ['charge'], false),
  ]
  verifier('Chargés proposés : fonction « charge » et compte actif',
    equipe.filter(peutEtreCharge).map((c) => c.nom), ['Chargé', 'Direction et chargé'])

  // Droits prévus sur un client (private.peut_modifier_client) : l'intervenant d'une de ses opérations le modifie
  const [charge, , , deco] = equipe
  verifier('Client d’un collègue : lecture seule', peutModifierClient('Chargé', deco, equipe), false)
  verifier('Intervenant d’une de ses opérations : modifie', peutModifierClient('Chargé', deco, equipe, true), true)
  verifier('Son chargé : modifie', peutModifierClient('Chargé', charge, equipe), true)
  verifier('Chargé désactivé : tout membre actif', peutModifierClient('Chargé désactivé', deco, equipe), true)
}

// ─── Modification rapide : nom affiché et date de signature ──────────────────
verifier('Nom affiché : trop court, trop long, correct', [erreurNomClient(' H '), erreurNomClient('x'.repeat(121)), erreurNomClient('Hugo et Katelyne')],
  ['De 2 à 120 caractères.', 'De 2 à 120 caractères.', null])
verifier('Date de signature inchangée : jamais contrôlée (client repris sans date)', erreurDateSignature('', '', 'particulier', '2026-12-14'), null)
verifier('Date de signature vidée : obligatoire', erreurDateSignature('', '2026-11-02', 'particulier', '2026-12-14'), 'Obligatoire, sauf pour un client interne.')
verifier('Date de signature vidée : permise pour un client interne', erreurDateSignature('', '2026-11-02', 'interne', '2026-12-14'), null)
verifier('Date de signature dans le futur', erreurDateSignature('2026-12-15', '', 'particulier', '2026-12-14'), 'Pas dans le futur.')
verifier('Date de signature d’aujourd’hui', erreurDateSignature('2026-12-14', '', 'particulier', '2026-12-14'), null)

// ─── Montants saisis (champ SaisieMontant) ───────────────────────────────────
verifier('Montant affiché dans un champ', [276000, 1500.5, 0, '' as const].map((v) => montantSaisi(v).replace(/\s/g, ' ')), ['276 000', '1 500,5', '0', ''])
verifier('Montant tapé ou collé', ['276000', '276 000', '276 000 €', '276\u202f000', '276.000', '1.276.000,5', '276000,50', '276000.5', ',5', '276000,'].map(lireMontant),
  [276000, 276000, 276000, 276000, 276000, 1276000.5, 276000.5, 276000.5, 0.5, 276000])
verifier('Champ vidé', ['', '  ', '€', ','].map(lireMontant), ['', '', '', ''])
verifier('Frappe illisible : ignorée, jamais un montant effacé', ['27a', '1,2,3', '-5', '12 000 ?'].map(lireMontant), [null, null, null, null])
verifier('Aller-retour affichage et lecture', [1, 999, 1000, 276000, 9_999_999_999.99].map((v) => lireMontant(montantSaisi(v))), [1, 999, 1000, 276000, 9_999_999_999.99])

if (echecs > 0) {
  console.error(`\n${echecs} échec(s) sur ${verifications} vérifications`)
  process.exit(1)
}
console.log(`✅ Codes du suivi, téléphones, recherche et erreurs : ${verifications} vérifications, 0 échec`)
