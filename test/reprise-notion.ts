// Scripts de reprise Notion (scripts/reprise-notion/), sans Notion ni production. Lancer avec :
//   npx tsx test/reprise-notion.ts
//   REPRISE_PG_TEST=postgres://postgres:postgres@<ip du conteneur capsul-pg>:5432/capsul_reprise_script npx tsx test/reprise-notion.ts
// La seconde forme ajoute l'enregistrement dans reprise.notion_brut, sur une base du banc où les migrations sont
// appliquées (test/rls/lancer.sh --db capsul_reprise_script --migrations-seules). Jamais une base Supabase.
//   1. Client de l'API : en-têtes, pagination, nouvel essai sur 429 et 503, erreur nommée, propriété paginée.
//   2. Page : propriétés relues si tronquées, fichiers listés sans lien signé, texte des blocs et sous-pages,
//      empreinte stable quand seuls les liens signés ou les avatars changent.
//   3. Schéma comparé à l'inventaire attendu ; statistiques et versions de l'inventaire ; règles partagées
//      (personnes d'un nom, adresses d'un champ mail, répartition des adresses entre les personnes) ;
//      rapprochement des clients (clé de nom, niveaux, dossiers, décisions, contrôle, rapports).
//   4. Enregistrement (si REPRISE_PG_TEST) : nouvelles, inchangées, modifiées, absentes, anomalies, transaction.
//   5. Import et fusion à trois (la recette fait foi), sur la même base.
//   6. Copie de la recette vers la production (si REPRISE_PG_TEST_CIBLE, seconde base du banc préparée de la même
//      façon : test/rls/lancer.sh --db capsul_reprise_cible --migrations-seules), la première base faisant la recette.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import postgres from 'postgres'
import { COLONNES } from '../scripts/reprise-notion/bases'
import { enregistrerLecture } from '../scripts/reprise-notion/base-postgres'
import { inventorier, enMarkdown, statistique } from '../scripts/reprise-notion/inventaire'
import { clientNotion, ErreurNotion, VERSION_NOTION, type ClientNotion, type ObjetNotion } from '../scripts/reprise-notion/notion'
import { comparerSchema, lirePage, type PageLue } from '../scripts/reprise-notion/pages'
import {
  adressesDuChamp, cleDeNom, comparerNoms, ecartDeLettres, etapeEtStatut, natureDesEtiquettes, personnesDuNom, premierChargeActif,
  prenomEtNom, prixObtenu, repartirAdresses, similariteTrigrammes, statutClient, statutOperation, typeBien, villeDeLOperation,
  villeDuCatalogue, type CompteStudio,
} from '../scripts/reprise-notion/regles'
import { lireDecisions, rapprocher, type Decision, type PageSource } from '../scripts/reprise-notion/rapprochement'
import { bilan, decisionsARemplir, enMarkdown as rapportRapprochement } from '../scripts/reprise-notion/rapprocher'
import { canonique, sha256, trouverDecisions } from '../scripts/reprise-notion/commun'
import { planifierClients } from '../scripts/reprise-notion/import-clients'
import { planifierOperations } from '../scripts/reprise-notion/import-operations'
import { importerClients, rapportCorrections, rapportImport, retirerImport, type Compteurs, type LecturePrecedente } from '../scripts/reprise-notion/importer'
import { adressesProches, AVANCEMENT, cleAdresse, clePersonne, fusionner } from '../scripts/reprise-notion/fusion'
import { copierVersProduction, remplacerIdentifiants, type PhotoCopie } from '../scripts/reprise-notion/copier-vers-production'
import { retirerCopie } from '../scripts/reprise-notion/retirer-copie'
import { lireMembres, resoudreMembres, type Membres } from '../scripts/reprise-notion/membres'
import { empreinteFichier } from '../scripts/stockage'
import { fauxStockage } from './reprise-fichiers'

let echecs = 0
let verifications = 0
/** Compteurs d'import attendus (mêmes clés, dans le même ordre que ceux de l'import). */
const C = (x: Partial<Compteurs> = {}): Compteurs => ({ crees: 0, modifies: 0, inchanges: 0, relies: 0, corriges: 0, conflits: 0, ...x })
function verifier(libelle: string, obtenu: unknown, attendu: unknown) {
  verifications++
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a !== b) {
    echecs++
    console.error(`❌ ${libelle} : ${a}, attendu ${b}`)
  }
}

// ─── Faux Notion ────────────────────────────────────────────────────────────────────────────────────────────

interface Requete { url: string; methode: string; corps: unknown; entetes: Record<string, string> }

function fauxFetch(reponses: (Response | (() => Response))[]) {
  const requetes: Requete[] = []
  const impl = (async (url: string | URL, init?: RequestInit) => {
    requetes.push({
      url: String(url), methode: init?.method ?? 'GET',
      corps: init?.body ? JSON.parse(String(init.body)) : undefined,
      entetes: init?.headers as Record<string, string>,
    })
    const r = reponses.shift()
    if (!r) throw new Error(`requête inattendue : ${String(url)}`)
    return typeof r === 'function' ? r() : r
  }) as typeof fetch
  return { impl, requetes }
}

const json = (corps: unknown, statut = 200, entetes: Record<string, string> = {}) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json', ...entetes } })

async function testsClient() {
  const attentes: number[] = []
  const attendre = async (ms: number) => { attentes.push(ms) }

  const f1 = fauxFetch([
    json({ object: 'list', results: [{ id: 'p1', object: 'page' }], has_more: true, next_cursor: 'c2' }),
    json({ object: 'list', results: [{ id: 'p2', object: 'page' }], has_more: false, next_cursor: null }),
  ])
  const c1 = clientNotion({ jeton: 'secret-essai', fetchImpl: f1.impl, attendre })
  const pages = await c1.pagesDeLaSource('source-1')
  verifier('Pagination : deux pages de résultats réunies', pages.map((p) => p.id), ['p1', 'p2'])
  verifier('Requête de source : POST sur /data_sources/<id>/query', [f1.requetes[0].methode, f1.requetes[0].url],
    ['POST', 'https://api.notion.com/v1/data_sources/source-1/query'])
  verifier('Seconde page demandée avec le curseur', f1.requetes[1].corps, { page_size: 100, start_cursor: 'c2' })
  verifier('En-têtes : jeton et version de l\'API', [f1.requetes[0].entetes.Authorization, f1.requetes[0].entetes['Notion-Version']],
    ['Bearer secret-essai', VERSION_NOTION])
  verifier('Deux appels comptés', c1.appels(), 2)

  attentes.length = 0
  const f2 = fauxFetch([
    json({ object: 'error', code: 'rate_limited', message: 'trop vite' }, 429, { 'retry-after': '2' }),
    json({ object: 'error', code: 'service_unavailable', message: 'indisponible' }, 503),
    json({ id: 'source-1', object: 'data_source', properties: {} }),
  ])
  const c2 = clientNotion({ jeton: 'x', fetchImpl: f2.impl, attendre })
  const schema = await c2.sourceDeDonnees('source-1')
  verifier('429 puis 503 : la troisième tentative aboutit', schema.id, 'source-1')
  verifier('429 : attente du délai Retry-After (2 s)', attentes.includes(2000), true)
  verifier('503 : nouvel essai après une attente croissante', attentes.filter((a) => a >= 1000).length >= 2, true)

  const f3 = fauxFetch([json({ object: 'error', code: 'object_not_found', message: 'Could not find data_source' }, 404)])
  const c3 = clientNotion({ jeton: 'x', fetchImpl: f3.impl, attendre })
  let erreur: unknown = null
  try { await c3.sourceDeDonnees('inconnue') } catch (e) { erreur = e }
  verifier('404 : erreur nommée, sans nouvel essai', [erreur instanceof ErreurNotion, (erreur as ErreurNotion).statut, (erreur as ErreurNotion).code, f3.requetes.length],
    [true, 404, 'object_not_found', 1])

  const f4 = fauxFetch([
    json({ object: 'list', results: [{ object: 'property_item', type: 'rich_text', rich_text: { plain_text: 'a' } }], has_more: true, next_cursor: 'k' }),
    json({ object: 'list', results: [{ object: 'property_item', type: 'rich_text', rich_text: { plain_text: 'b' } }], has_more: false, next_cursor: null }),
  ])
  const c4 = clientNotion({ jeton: 'x', fetchImpl: f4.impl, attendre })
  const elements = await c4.elementsDePropriete('page-1', 'a%3Bb')
  verifier('Propriété paginée : éléments des deux pages', elements.map((e) => (e.rich_text as { plain_text: string }).plain_text), ['a', 'b'])
  verifier('Identifiant de propriété encodé dans le chemin', f4.requetes[0].url.includes('/properties/a%253Bb?page_size=100'), true)
}

// ─── Pages ──────────────────────────────────────────────────────────────────────────────────────────────────

function fauxClient(blocs: Record<string, ObjetNotion[]>, proprietes: Record<string, ObjetNotion[]> = {}) {
  const appels = { blocs: 0, proprietes: 0 }
  const client: ClientNotion = {
    appels: () => appels.blocs + appels.proprietes,
    sourceDeDonnees: async () => { throw new Error('non prévu') },
    pagesDeLaSource: async () => [],
    page: async () => { throw new Error('non prévu') },
    blocsEnfants: async (id) => { appels.blocs++; return blocs[id] ?? [] },
    elementsDePropriete: async (pageId, proprieteId) => { appels.proprietes++; return proprietes[`${pageId}:${proprieteId}`] ?? [] },
  }
  return { client, appels }
}

const rt = (t: string) => ({ type: 'text', plain_text: t, text: { content: t } })

function pageEssai({ lien = 'https://prod-files-secure.s3.amazonaws.com/abc/devis%20signe.pdf?X-Amz-Signature=1', expiration = '2026-12-05T10:00:00Z', avatar = 'https://a/1.png', prix = 120000 } = {}): ObjetNotion {
  return {
    object: 'page', id: '11111111-1111-4111-8111-111111111111', created_time: '2025-03-01T10:00:00.000Z',
    last_edited_time: '2026-12-01T09:00:00.000Z', in_trash: false, url: 'https://www.notion.so/page-essai',
    properties: {
      'Adresse du projet': { id: 'title', type: 'title', title: [rt('3 rue '), rt('de l\'Essai')] },
      'Prix d\'achat': { id: 'p1', type: 'number', number: prix },
      'Devis validés': {
        id: 'f1', type: 'files', files: [
          { name: 'devis signe.pdf', type: 'file', file: { url: lien, expiry_time: expiration } },
          { name: 'Plans', type: 'external', external: { url: 'https://exemple.fr/plans.pdf' } },
        ],
      },
      'Personne assignées': { id: 'pe', type: 'people', people: [{ object: 'user', id: 'u1', name: 'Eloïse TEST', avatar_url: avatar }] },
      'Résumé': { id: 'r1', type: 'rich_text', rich_text: Array.from({ length: 25 }, (_, i) => rt(`m${i} `)) },
      'Projets': { id: 're', type: 'relation', relation: [{ id: 'x1' }], has_more: true },
    },
  }
}

async function testsPages() {
  const blocs: Record<string, ObjetNotion[]> = {
    '11111111-1111-4111-8111-111111111111': [
      { object: 'block', id: 'b1', type: 'heading_2', heading_2: { rich_text: [rt('Notes')] }, has_children: false },
      { object: 'block', id: 'b2', type: 'paragraph', paragraph: { rich_text: [rt('Visite faite.')] }, has_children: false },
      { object: 'block', id: 'b3', type: 'bulleted_list_item', bulleted_list_item: { rich_text: [rt('Cuisine')] }, has_children: true },
      { object: 'block', id: 'b4', type: 'to_do', to_do: { rich_text: [rt('Appeler le notaire')], checked: true }, has_children: false },
      { object: 'block', id: 'b5', type: 'child_page', child_page: { title: 'Chantier' }, has_children: true },
      { object: 'block', id: 'b6', type: 'child_database', child_database: { title: 'Suivi' }, has_children: false },
    ],
    b3: [{ object: 'block', id: 'b31', type: 'paragraph', paragraph: { rich_text: [rt('à refaire')] }, has_children: false }],
    b5: [
      { object: 'block', id: 'b51', type: 'paragraph', paragraph: { rich_text: [rt('Semaine 1')] }, has_children: false },
      { object: 'block', id: 'b52', type: 'image', image: { type: 'file', file: { url: 'https://prod-files-secure.s3.amazonaws.com/x/photo%201.jpg?sig=2', expiry_time: 'z' }, caption: [] }, has_children: false },
    ],
  }
  const proprietes = {
    '11111111-1111-4111-8111-111111111111:r1': Array.from({ length: 30 }, (_, i) => ({ object: 'property_item', id: 'r1', type: 'rich_text', rich_text: rt(`m${i} `) })) as ObjetNotion[],
    '11111111-1111-4111-8111-111111111111:re': [{ object: 'property_item', id: 're', type: 'relation', relation: { id: 'x1' } }, { object: 'property_item', id: 're', type: 'relation', relation: { id: 'x2' } }] as ObjetNotion[],
  }
  const { client, appels } = fauxClient(blocs, proprietes)
  const page = await lirePage(client, 'suivi_projets', pageEssai())
  verifier('Titre en texte brut', page.titre, '3 rue de l\'Essai')
  verifier('Fichiers : propriété, rang, nom, type ; lien externe gardé, lien signé jamais', page.fichiers.slice(0, 2), [
    { propriete: 'Devis validés', rang: 0, nom: 'devis signe.pdf', type: 'file' },
    { propriete: 'Devis validés', rang: 1, nom: 'Plans', type: 'external', url: 'https://exemple.fr/plans.pdf' },
  ])
  const devis = (page.proprietes['Devis validés'] as { files: { file?: object }[] }).files[0].file
  verifier('Propriétés : lien signé et expiration retirés', devis, {})
  verifier('Propriétés : avatar retiré, personne gardée', (page.proprietes['Personne assignées'] as { people: object[] }).people[0],
    { object: 'user', id: 'u1', name: 'Eloïse TEST' })
  verifier('Texte tronqué à 25 morceaux : relu en entier (30)', ((page.proprietes['Résumé'] as { rich_text: unknown[] }).rich_text).length, 30)
  verifier('Relation marquée has_more : relue en entier', ((page.proprietes['Projets'] as { relation: unknown[] }).relation).length, 2)
  verifier('Deux propriétés relues, pas davantage', appels.proprietes, 2)
  verifier('Texte des blocs, listes, cases et sous-page', page.contenu?.split('\n'), [
    '## Notes', 'Visite faite.', '- Cuisine', 'à refaire', '[x] Appeler le notaire', '## Chantier', 'Semaine 1',
    '[image : photo 1.jpg]', '[base de données incluse : Suivi, non lue]',
  ])
  verifier('Fichier d\'une sous-page listé avec sa source', page.fichiers[2], { propriete: '(sous-page) Chantier', rang: 0, nom: 'photo 1.jpg', type: 'file' })
  verifier('Empreinte : sha256 en hexadécimal', /^[0-9a-f]{64}$/.test(page.empreinte), true)

  const meme = await lirePage(fauxClient(blocs, proprietes).client, 'suivi_projets',
    pageEssai({ lien: 'https://prod-files-secure.s3.amazonaws.com/abc/devis%20signe.pdf?X-Amz-Signature=2', expiration: '2026-12-05T11:00:00Z', avatar: 'https://a/2.png' }))
  verifier('Empreinte inchangée quand seuls le lien signé, son expiration et l\'avatar changent', meme.empreinte, page.empreinte)
  const autre = await lirePage(fauxClient(blocs, proprietes).client, 'suivi_projets', pageEssai({ prix: 118000 }))
  verifier('Empreinte changée quand un montant change', autre.empreinte !== page.empreinte, true)

  const sans = fauxClient(blocs, proprietes)
  const pageSansContenu = await lirePage(sans.client, 'suivi_projets', pageEssai(), { contenu: false })
  verifier('Sans contenu : aucun bloc lu, contenu vide', [sans.appels.blocs, pageSansContenu.contenu], [0, null])
  const corbeille = await lirePage(fauxClient({}).client, 'interactions', { ...pageEssai(), in_trash: true, properties: {} })
  verifier('Page dans la corbeille signalée', corbeille.dans_corbeille, true)
}

// ─── Schéma et inventaire ───────────────────────────────────────────────────────────────────────────────────

/** Les décisions de Lucas et Alvin valent d'une lecture à l'autre : la leur, sinon celle de la lecture la plus récente qui en a. */
function testsDecisions() {
  const lectures = mkdtempSync(join(tmpdir(), 'lectures-'))
  try {
    for (const d of ['20261210-161544', '20261221-141500', '20261221-150000', '20270115-183000', 'brouillon']) mkdirSync(join(lectures, d))
    const nouvelle = join(lectures, '20270115-183000')
    const avant = trouverDecisions(nouvelle, lectures)
    for (const d of ['20261210-161544', '20261221-141500', 'brouillon']) writeFileSync(join(lectures, d, 'decisions.csv'), 'base;page_id;decision\n')
    const reprises = trouverDecisions(nouvelle, lectures)
    writeFileSync(join(nouvelle, 'decisions.csv'), 'base;page_id;decision\n')
    const siennes = trouverDecisions(nouvelle, lectures)
    verifier('Décisions : celles de la lecture, sinon de la plus récente qui en a ; aucune, c\'est dit', [avant, reprises?.autreLecture, reprises?.fichier === join(lectures, '20261221-141500', 'decisions.csv'), siennes?.autreLecture, trouverDecisions(nouvelle, join(lectures, 'absent'))?.autreLecture],
      [null, '20261221-141500', true, null, null])
  } finally { rmSync(lectures, { recursive: true, force: true }) }
}

function testsInventaire() {
  const schema: ObjetNotion = {
    id: 's', object: 'data_source', properties: {
      'Adresse du projet': { type: 'title' }, 'Prix d\'achat': { type: 'rich_text' }, 'Nouvelle colonne': { type: 'checkbox' },
      ...Object.fromEntries(Object.entries(COLONNES.suivi_projets).filter(([n]) => !['Adresse du projet', 'Prix d\'achat', 'Résumé'].includes(n)).map(([n, c]) => [n, { type: c.type }])),
    },
  }
  verifier('Schéma : colonne ajoutée, disparue et changée de type', comparerSchema(schema, COLONNES.suivi_projets), [
    { colonne: 'Nouvelle colonne', ecart: 'non_inventoriee', trouve: 'checkbox' },
    { colonne: 'Prix d\'achat', ecart: 'type_change', attendu: 'number', trouve: 'rich_text' },
    { colonne: 'Résumé', ecart: 'absente', attendu: 'rich_text' },
  ])
  const sansProjets = (code: 'clients_capsul' | 'campagne_partenaires_2025') => comparerSchema(
    { id: 's', object: 'data_source', properties: Object.fromEntries(Object.entries(COLONNES[code]).filter(([n]) => n !== 'Projets').map(([n, c]) => [n, { type: c.type }])) },
    COLONNES[code],
  )
  verifier('Schéma : « Projets » (absenteAdmise) peut manquer sans écart', [sansProjets('clients_capsul'), sansProjets('campagne_partenaires_2025')], [[], []])

  const page = (proprietes: Record<string, unknown>, i: number): PageLue => ({
    base: 'clients_recherche', page_id: `00000000-0000-4000-8000-00000000000${i}`, titre: null, proprietes, fichiers: [],
    contenu: null, cree_le: '', modifie_le: '', dans_corbeille: false, url: null, empreinte: 'e'.repeat(64),
  })
  const pages = [
    page({ 'État client': { type: 'status', status: { name: 'Libre' } }, 'Budget': { type: 'number', number: 150000 }, 'E-mail': { type: 'email', email: 'A@exemple.fr' }, 'Téléphone': { type: 'phone_number', phone_number: '06 12 34 56 78' }, 'Date d\'entrée': { type: 'date', date: { start: '2025-02-03' } }, 'Attribution': { type: 'people', people: [{ id: 'u1', name: 'Eloïse TEST' }] } }, 1),
    page({ 'État client': { type: 'status', status: { name: 'Libre' } }, 'Budget': { type: 'number', number: 0 }, 'E-mail': { type: 'email', email: 'pas-un-mail' }, 'Téléphone': { type: 'phone_number', phone_number: '12' }, 'Date d\'entrée': { type: 'date', date: { start: '2025-09-10T14:00:00.000+02:00', end: '2025-09-11' } }, 'Attribution': { type: 'people', people: [{ id: 'u2', name: 'Ancien COLLABORATEUR' }] } }, 2),
    page({ 'État client': { type: 'status', status: null }, 'Budget': { type: 'number', number: null } }, 3),
  ]
  const schemaClients: ObjetNotion = { id: 'c', object: 'data_source', properties: { 'État client': { type: 'status', status: { options: [{ name: 'Libre' }, { name: 'OFF' }] } } } }
  const etat = statistique('État client', 'status', pages, schemaClients)
  verifier('Statut : effectifs, option inutilisée à zéro, remplissage', [etat.remplies, etat.total, etat.valeurs], [2, 3, [['Libre', 2], ['OFF', 0]]])
  verifier('Montants : somme, bornes et zéros', statistique('Budget', 'number', pages).nombre, { somme: 150000, min: 0, max: 150000, zeros: 1 })
  verifier('Dates : plage, heures et périodes', statistique('Date d\'entrée', 'date', pages).dates, { min: '2025-02-03', max: '2025-09-10', avecHeure: 1, plages: 1 })
  verifier('Mails invalides comptés', statistique('E-mail', 'email', pages).emailsInvalides, 1)
  const mails = [page({ 'E-mail': { type: 'email', email: 'a@x.fr b@y.fr' } }, 4), page({ 'E-mail': { type: 'email', email: 'mme a@x.fr' } }, 5), page({ 'E-mail': { type: 'email', email: 'a@x.fr - b@y.fr' } }, 6)]
  const statMails = statistique('E-mail', 'email', mails)
  verifier('Mails à plusieurs adresses comptés à part, mot isolé invalide', [statMails.emailsMultiples, statMails.emailsInvalides, statMails.remplies], [2, 1, 3])
  verifier('Téléphones impossibles à normaliser comptés', statistique('Téléphone', 'phone_number', pages).telephonesNonNormalisables, 1)

  const inventaire = inventorier(pages, { clients_recherche: schemaClients })
  const publique = enMarkdown(inventaire, { prive: false, lecture: '2026-12-05' })
  const privee = enMarkdown(inventaire, { prive: true, lecture: '2026-12-05' })
  verifier('Version versionnable : aucun nom de personne Notion', [publique.includes('Eloïse TEST'), publique.includes('Ancien COLLABORATEUR'), publique.includes('2 personnes différentes')], [false, false, true])
  verifier('Version locale : personnes nommées', privee.includes('Eloïse TEST : 1'), true)
  verifier('Destination et écart de chaque colonne', [publique.includes('clients.statut'), publique.includes('écartée : relation vers l\'ancienne base')], [true, true])
}

// ─── Règles de reprise ──────────────────────────────────────────────────────────────────────────────────────

function testsRegles() {
  verifier('Personnes : découpage sur « et », « / », « & », « , » et « + »', [personnesDuNom('Steve/Damien/Nathaniel'), personnesDuNom('Hugo ET Katelyne'), personnesDuNom('Jean-Etienne Martin'), personnesDuNom('A & B + C, D')],
    [['Steve', 'Damien', 'Nathaniel'], ['Hugo', 'Katelyne'], ['Jean-Etienne Martin'], ['A', 'B', 'C', 'D']])
  verifier('Mails : séparateurs, tiret isolé ignoré, doublon retiré', [adressesDuChamp('A@x.fr b@y.fr'), adressesDuChamp('a@x.fr / b@y.fr'), adressesDuChamp('a@x.fr - b-c@y.fr'), adressesDuChamp('a@x.fr, a@x.fr ; c@z.fr et d@w.fr')], [
    { adresses: ['a@x.fr', 'b@y.fr'], invalides: [] }, { adresses: ['a@x.fr', 'b@y.fr'], invalides: [] },
    { adresses: ['a@x.fr', 'b-c@y.fr'], invalides: [] }, { adresses: ['a@x.fr', 'c@z.fr', 'd@w.fr'], invalides: [] },
  ])
  verifier('Mails : « et » dans une adresse gardé, mot isolé invalide, champ vide', [adressesDuChamp('pierre.et.marie@x.fr'), adressesDuChamp('mme a@x.fr'), adressesDuChamp(null)],
    [{ adresses: ['pierre.et.marie@x.fr'], invalides: [] }, { adresses: ['a@x.fr'], invalides: ['mme'] }, { adresses: [], invalides: [] }])
  verifier('Répartition : par le prénom, ordre corrigé', repartirAdresses(['Hugo', 'Katelyne'], ['katelyne.b@x.fr', 'hugo@y.fr']),
    { parPersonne: ['hugo@y.fr', 'katelyne.b@x.fr'], enTrop: [], parPrenom: 2 })
  verifier('Répartition : prénom après un nom de famille commun', repartirAdresses(['Dupont Jean', 'Dupont Marie'], ['marie.dupont@x.fr', 'jean.dupont@y.fr']),
    { parPersonne: ['jean.dupont@y.fr', 'marie.dupont@x.fr'], enTrop: [], parPrenom: 2 })
  verifier('Répartition : un prénom reconnu, l\'autre adresse par élimination', repartirAdresses(['Jean', 'Marie Dupont'], ['dupont.marie@x.fr', 'jd@y.fr']),
    { parPersonne: ['jd@y.fr', 'dupont.marie@x.fr'], enTrop: [], parPrenom: 1 })
  verifier('Répartition : plus de personnes que d\'adresses', repartirAdresses(['Jean', 'Marie', 'Paul'], ['paul@x.fr', 'contact@y.fr']),
    { parPersonne: ['contact@y.fr', null, 'paul@x.fr'], enTrop: [], parPrenom: 1 })
  verifier('Répartition : adresse en trop, pour les notes', repartirAdresses(['Jean'], ['a@x.fr', 'b@y.fr']),
    { parPersonne: ['a@x.fr'], enTrop: ['b@y.fr'], parPrenom: 0 })
  verifier('Répartition : prénom lu dans deux adresses, ignoré', repartirAdresses(['Jean', 'Marie'], ['jean@x.fr', 'jean.m@y.fr']),
    { parPersonne: ['jean@x.fr', 'jean.m@y.fr'], enTrop: [], parPrenom: 0 })
  verifier('Répartition : une seule adresse va à la personne principale', repartirAdresses(['Jean', 'Marie'], ['marie@x.fr']),
    { parPersonne: ['marie@x.fr', null], enTrop: [], parPrenom: 0 })
}

// ─── Rapprochement des clients (reprise à blanc n°1) ───────────────────────────────────────────────────────

function testsRapprochement() {
  verifier('Clé de nom : ordre des personnes et des mots, accents, casse, initiales et tiret', [
    cleDeNom('Katelyne et Hugo').cle === cleDeNom('Hugo et Katelyne').cle, cleDeNom('Cyprien Bigo').cle === cleDeNom('Bigo Cyprien').cle,
    cleDeNom('Kévin de Sousa').cle === cleDeNom('Kevin De Sousa').cle, cleDeNom('Henri TIA').cle === cleDeNom('Henri Tia').cle,
    cleDeNom('Jean-Pierre T. Martin'), cleDeNom("Ana D'Almeida").cle, cleDeNom('').cle,
  ], [true, true, true, true, { cle: 'jean martin pierre', personnes: [['jean', 'martin', 'pierre']], initiales: ['t'] }, 'ana dalmeida', ''])
  verifier('Similarité de trigrammes comme pg_trgm, écart de lettres', [similariteTrigrammes('chat', 'chat'), similariteTrigrammes('abc', 'xyz'), Math.round(similariteTrigrammes('martin', 'martine') * 100) / 100, ecartDeLettres('amelie', 'emilie'), ecartDeLettres('', 'abc')],
    [1, 0, 0.67, 2, 3])
  const n = (a: string, b: string) => comparerNoms(cleDeNom(a), cleDeNom(b))
  verifier('Niveaux de rapprochement (section 10)', [
    n('Katelyne et Hugo', 'Hugo et Katelyne')?.niveau, n('Édouard / Estelle', 'Edouard Bergoz / Estelle'), n('Paul Roux / Léa Martin', 'Léa Martin et Marc Petit'),
    n('Aurélien et Amélie', 'Aurélien et Emilie'), n('Jean Dupont', 'Marie Curie'), n('', 'Jean'),
  ], ['cle', { niveau: 'probable', motif: 'cle_incluse' }, { niveau: 'probable', motif: 'groupe_partiel' }, { niveau: 'a_valider', motif: 'prenom_proche' }, null, null])

  const client = (base: PageSource['base'], id: string, nom: string, email: string | null = null): PageSource =>
    ({ base, page_id: id, proprietes: { 'Prénom et nom': { type: 'title', title: [{ plain_text: nom }] }, 'E-mail': { type: 'email', email } } })
  const operation = (id: string, nom: string): PageSource => ({ base: 'suivi_projets', page_id: id, proprietes: { 'Client': { type: 'rich_text', rich_text: nom ? [{ plain_text: nom }] : [] } } })
  const pages: PageSource[] = [
    client('clients_recherche', 'cr-hugo', 'Hugo et Katelyne', 'h@x.fr'), client('clients_recherche', 'cr-dupont1', 'Jean Dupont'),
    client('clients_recherche', 'cr-dupont2', 'Dupont Jean'), client('clients_recherche', 'cr-curie', 'Marie Curie', 'm@x.fr'),
    client('clients_recherche', 'cr-aurelien', 'Aurélien et Emilie'),
    client('clients_capsul', 'cc-hugo', 'Katelyne et Hugo'), client('clients_capsul', 'cc-curie', 'M. Curie', 'm@x.fr'),
    client('clients_capsul', 'cc-martin', 'Pierre Martin'), client('clients_capsul', 'cc-durand', 'Paul Durand'),
    operation('op-1', 'Katelyne et Hugo'), operation('op-2', 'Martin Pierre'), operation('op-3', 'Aurélien et Amélie'),
    operation('op-4', 'Jean Dupont'), operation('op-5', ''), operation('op-6', 'Nouveau Client'), operation('op-7', 'Client Nouveau'),
    operation('op-8', 'Amélie et Aurélien'),
    client('campagne_partenaires_2025', 'ca-hugo', 'Hugo K', 'h@x.fr'), client('campagne_partenaires_2025', 'ca-durand', 'Paul Durand'),
    client('campagne_partenaires_2025', 'ca-inconnu', 'Personne Inconnue'),
  ]
  const r = rapprocher(pages)
  const dossierDe = (page: string) => r.dossiers.find((d) => d.pages.some((p) => p.page_id === page))?.id ?? null
  verifier('Rapprochement par défaut : fusions sur un mail ou un nom identique, clients « à compléter » groupés par nom', [
    dossierDe('cc-hugo'), dossierDe('cc-curie'), dossierDe('op-1'), dossierDe('op-2'), dossierDe('op-3'), dossierDe('op-6') === dossierDe('op-7'),
    r.dossiers.filter((d) => d.aCompleter).map((d) => d.nom), dossierDe('ca-hugo'),
  ], ['cr-hugo', 'cr-curie', 'cr-hugo', 'cc-martin', 'operation:op-3', true, ['Aurélien et Amélie', 'Nouveau Client'], 'cr-hugo'])
  verifier('Ancienne base sans opération écartée, campagne non rattachée avec son motif', r.ecartees.map((e) => [e.page_id, e.motif]),
    [['cc-durand', 'ancienne_base_sans_operation'], ['ca-durand', 'campagne_client_non_repris'], ['ca-inconnu', 'campagne_non_rapprochee']])
  verifier('Cas douteux, un par nom : nom identique pour deux clients, prénom à deux lettres près ; doublon de Clients Recherche', [
    r.douteux.map((d) => [d.page_id, d.candidats.map((c) => `${c.dossier}:${c.niveau}`).join(','), d.autres ?? []]), r.doublons.map((d) => [d.base, d.motif, d.pages.length]),
    dossierDe('op-8'),
  ], [[['op-3', 'cr-aurelien:a_valider', ['op-8']], ['op-4', 'cr-dupont1:cle,cr-dupont2:cle', []]], [['clients_recherche', 'cle', 2]], 'operation:op-3'])
  verifier('Contrôle : opération sans client bloquante, toutes les autres pages comptées', [
    r.anomalies.map((a) => [a.page_id, a.gravite, a.code]), r.controles.map((c) => [c.base, c.pages, c.rattachees, c.ecartees, c.ecart]),
  ], [[['op-5', 'bloquante', 'operation_sans_client']], [['clients_recherche', 5, 5, 0, 0], ['clients_capsul', 4, 3, 1, 0], ['suivi_projets', 8, 7, 0, 1], ['campagne_partenaires_2025', 3, 1, 2, 0]]])

  const decisions = lireDecisions(
    '﻿base;page_id;decision;cible;valeur;commentaire\n'
    + 'suivi_projets;op-3;fusionner_avec;cr-aurelien;;"prénom mal saisi ; même couple"\n'
    + 'clients_recherche;cr-dupont2;fusionner_avec;cr-dupont1;;\n'
    + 'clients_capsul;cc-durand;garder;;;\n'
    + 'clients_capsul;cc-hugo;distincts;cr-hugo;;\n'
    + 'suivi_projets;op-6;;;;sans décision : défaut\n'
    + 'suivi_projets;op-inconnue;ignorer;;;\n')
  const rd = rapprocher(pages, decisions)
  const dossierDecide = (page: string) => rd.dossiers.find((d) => d.pages.some((p) => p.page_id === page))?.id ?? null
  verifier('Décisions : fusion d\'une opération et d\'un doublon, fiche gardée sans opération, fusion automatique refusée', [
    decisions.length, dossierDecide('op-3'), dossierDecide('op-8'), dossierDecide('cr-dupont2'), rd.doublons[0].fusionnes, dossierDecide('cc-durand'), dossierDecide('cc-hugo'),
    dossierDecide('ca-durand'), rd.decisions.appliquees, rd.decisions.sansEffet.map((d) => d.page_id),
  ], [5, 'cr-aurelien', 'cr-aurelien', 'cr-dupont1', true, 'cc-durand', null, 'cc-durand', 4, ['op-inconnue']])
  let refus = ''
  try { lireDecisions('base;page_id;decision\nclients_capsul;x;fusioner\n') } catch (e) { refus = (e as Error).message }
  verifier('Décisions : une décision mal écrite arrête la lecture', refus, 'decisions.csv, ligne 2 : décision « fusioner » inconnue (garder, fusionner_avec, distincts, ignorer, valeur)')

  const publique = rapportRapprochement(r, { prive: false, lecture: '2026-12-10', decisions: null })
  const privee = rapportRapprochement(r, { prive: true, lecture: '2026-12-10', decisions: null })
  verifier('Rapport : la version versionnable ne contient aucun nom, la version complète les liste', [
    ['Hugo', 'Dupont', 'Curie', 'Martin', 'Durand', 'Aurélien', 'Nouveau', 'Inconnue'].some((nom) => publique.includes(nom)), publique.includes('| **Clients à créer** | **8** |'),
    privee.includes('Aurélien et Amélie'), privee.includes('Contrôle : chaque page rattachée ou écartée'),
  ], [false, true, true, true])
  const csv = decisionsARemplir(r).trim().split('\n')
  verifier('Décisions à remplir : un cas douteux par ligne, puis les doublons, décision vide', [csv.length, csv[1].split(';').slice(0, 4), csv[3].split(';').slice(0, 4)],
    [4, ['suivi_projets', 'op-3', '', 'cr-aurelien'], ['clients_recherche', 'cr-dupont2', '', 'cr-dupont1']])
  verifier('Décisions à remplir : un doublon déjà réuni par décision n\'y figure plus', [
    decisionsARemplir(rd).includes('cr-dupont2'), bilan(rd).doublons,
  ], [false, 0])
}

// ─── Import des clients ─────────────────────────────────────────────────────────────────────────────────────

// Personnes Notion et comptes du scénario (identifiants fictifs)
const NOTION = { florian: 'a0000000-0000-4000-8000-000000000001', lucas: 'a0000000-0000-4000-8000-000000000002', jules: 'a0000000-0000-4000-8000-000000000003', enzo: 'a0000000-0000-4000-8000-000000000004', ancien: 'a0000000-0000-4000-8000-000000000005' }
const COMPTES = { florian: 'b0000000-0000-4000-8000-000000000001', lucas: 'b0000000-0000-4000-8000-000000000002', jules: 'b0000000-0000-4000-8000-000000000003' }
const MEMBRES_SCENARIO: Membres = {
  [NOTION.florian]: { nom: 'Florian', comptes: { banc: 'florian.test@capsul-france.com' } },
  [NOTION.lucas]: { nom: 'Lucas', comptes: { banc: 'lucas.test@capsul-france.com' } },
  [NOTION.jules]: { nom: 'Jules', comptes: { banc: 'jules.test@capsul-france.com' } },
  [NOTION.enzo]: { nom: 'Enzo', comptes: { banc: 'aucun' } },
  [NOTION.ancien]: { nom: null, ancien: true },
}
const COMPTES_SCENARIO: CompteStudio[] = [
  { id: COMPTES.florian, email: 'florian.test@capsul-france.com', actif: true, fonctions: ['charge'] },
  { id: COMPTES.lucas, email: 'lucas.test@capsul-france.com', actif: true, fonctions: ['direction', 'charge'] },
  { id: COMPTES.jules, email: 'jules.test@capsul-france.com', actif: true, fonctions: ['charge'] },
]
/** Pages de l'import : identifiants en 1000…NN (CR 0N, CC 1N, opérations 2N, campagne 3N). */
const PAGE = (n: number) => `10000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`

type PageScenario = [number, PageLue['base'], string, Record<string, unknown>]

function scenarioImport(modifier: (n: number, p: Record<string, unknown>) => void = () => {}, enPlus: PageScenario[] = []): PageLue[] {
  const titre = (t: string) => ({ type: 'title', title: [{ plain_text: t }] })
  const personnes = (...ids: string[]) => ({ type: 'people', people: ids.map((id) => ({ object: 'user', id })) })
  const statut = (nom: string | null) => ({ type: 'status', status: nom ? { name: nom } : null })
  const fiche = (nom: string, autres: Record<string, unknown> = {}) => ({
    'Prénom et nom': titre(nom), 'E-mail': { type: 'email', email: null }, 'Téléphone': { type: 'phone_number', phone_number: null },
    'Attribution': personnes(), 'Date d\'entrée': { type: 'date', date: null }, 'Budget': { type: 'number', number: 100000 },
    'Informations': { type: 'rich_text', rich_text: [] }, 'Villes': { type: 'multi_select', multi_select: [] }, ...autres,
  })
  const op = (client: string, etat: string, etape: string, ...ids: string[]) => ({
    'Client': { type: 'rich_text', rich_text: [{ plain_text: client }] }, 'État': statut(etat), 'Etape': statut(etape), 'Personne assignées': personnes(...ids),
  })
  const multi = (...noms: string[]) => ({ type: 'multi_select', multi_select: noms.map((name) => ({ name })) })
  const brut: [number, PageLue['base'], string, Record<string, unknown>][] = [
    [1, 'clients_recherche', '2025-02-01', fiche('Jean et Marie Dupont', {
      'E-mail': { type: 'email', email: 'marie.dupont@x.fr jean@x.fr' }, 'Téléphone': { type: 'phone_number', phone_number: '06 12 34 56 78' },
      'État client': statut('Sous projet'), 'Attribution': personnes(NOTION.florian), 'Date d\'entrée': { type: 'date', date: { start: '2025-03-01' } },
      'Budget': { type: 'number', number: 150000 }, 'Exploitation': multi('LCD', 'LLD'), 'Villes': multi('Reims', 'Châlons', 'Niort', 'Peu importe'),
      'Informations': { type: 'rich_text', rich_text: [{ plain_text: 'Cherche un T2' }] },
    })],
    [2, 'clients_recherche', '2025-02-02', fiche('SCI Les Tilleuls', { 'E-mail': { type: 'email', email: 'contact@tilleuls.fr' }, 'État client': statut('OFF'), 'Exploitation': multi('RP') })],
    [3, 'clients_recherche', '2025-02-03', fiche('Paul Martin', { 'Téléphone': { type: 'phone_number', phone_number: '12' }, 'État client': statut('Terminé'), 'Attribution': personnes(NOTION.enzo), 'Exploitation': multi() })],
    [11, 'clients_capsul', '2024-05-01', fiche('Jean et Marie Dupont', {
      'E-mail': { type: 'email', email: 'jean.autre@x.fr' }, 'Attribution': personnes(NOTION.ancien), 'Informations': { type: 'rich_text', rich_text: [{ plain_text: 'Ancien texte' }] },
      'Villes': { type: 'select', select: { name: 'Troyes' } },
    })],
    [12, 'clients_capsul', '2024-05-02', fiche('Luc Bernard', { 'Attribution': personnes(NOTION.lucas), 'Villes': { type: 'select', select: { name: 'Troyes' } }, 'Date d\'entrée': { type: 'date', date: { start: '2024-06-01' } } })],
    [13, 'clients_capsul', '2024-05-03', fiche('Sans Operation')],
    [21, 'suivi_projets', '2025-04-01', op('Jean et Marie Dupont', 'En ccours', 'Compromis', NOTION.florian)],
    [22, 'suivi_projets', '2024-07-01', op('Luc Bernard', 'Terminé', 'Terminé', NOTION.lucas)],
    [23, 'suivi_projets', '2025-01-15', op('Nouveau Client', 'Terminé', 'Terminé', NOTION.lucas, NOTION.jules)],
    [31, 'campagne_partenaires_2025', '2025-10-01', { 'Prénom et nom': titre('J. Dupont'), 'E-mail': { type: 'email', email: 'jean@x.fr' },
      'Assurance prêt': statut('Intéressé'), 'Fiscalité': statut('Non'), 'État': statut('Contacté') }],
  ]
  return [...brut, ...enPlus].map(([n, base, date, proprietes]) => {
    modifier(n, proprietes)
    return {
      base, page_id: PAGE(n), titre: null, proprietes, fichiers: [], contenu: null, cree_le: `${date}T09:00:00.000Z`,
      modifie_le: '2026-12-01T00:00:00.000Z', dans_corbeille: false, url: null, empreinte: sha256(canonique(proprietes)),
    }
  })
}

function testsImport() {
  verifier('Prénom et nom d\'une personne, sans rien inventer', [
    prenomEtNom('Kevin De Sousa'), prenomEtNom('ULMANN Quentin'), prenomEtNom('Henri TIA'), prenomEtNom('Marie'), prenomEtNom('JEAN DUPONT'), prenomEtNom('  '),
  ], [{ prenom: 'Kevin', nom: 'De Sousa' }, { prenom: 'Quentin', nom: 'ULMANN' }, { prenom: 'Henri', nom: 'TIA' }, { prenom: 'Marie', nom: null }, { prenom: 'JEAN', nom: 'DUPONT' }, { prenom: null, nom: null }])
  verifier('Statut d\'une opération (table Étape × État) et d\'un client', [
    statutOperation('Terminé', 'Compromis'), statutOperation('Archivé', 'Terminé'), statutOperation('En ccours', 'Terminé'), statutOperation(null, 'Standby'), statutOperation('En ccours', 'Travaux'),
    statutClient('Sous projet'), statutClient('OFF'), statutClient('Sous proposition'), statutClient(null), statutClient('Prospect'),
  ], ['terminee', 'abandonnee', 'terminee', 'standby', 'en_cours',
    { statut: 'libre', parLesOperations: true }, { statut: 'off', parLesOperations: false }, { statut: 'sous_proposition', parLesOperations: false }, { statut: 'libre', parLesOperations: false }, null])
  const catalogue = [{ id: 'v-reims', slug: 'reims', nom: 'Reims' }, { id: 'v-chalons', slug: 'chalons-en-champagne', nom: 'Châlons-en-Champagne' }, { id: 'v-douai', slug: 'douai', nom: 'DOUAI' }]
  verifier('Ville du catalogue : nom, slug, variantes du diagnostic', [
    villeDuCatalogue('reims', catalogue)?.id, villeDuCatalogue('Châlons', catalogue)?.id, villeDuCatalogue('Douai', catalogue)?.id, villeDuCatalogue('Niort', catalogue), villeDuCatalogue('', catalogue),
  ], ['v-reims', 'v-chalons', 'v-douai', null, null])
  const [florian, lucas, jules] = COMPTES_SCENARIO
  verifier('Premier chargé actif : ordre de la colonne, direction en dernier pour un référent', [
    premierChargeActif([null, lucas, jules])?.id, premierChargeActif([lucas, jules], { directionEnDernier: true })?.id, premierChargeActif([lucas], { directionEnDernier: true })?.id,
    premierChargeActif([{ ...florian, actif: false }, null]), premierChargeActif([{ ...florian, fonctions: ['deco'] }]),
  ], [COMPTES.lucas, COMPTES.jules, COMPTES.lucas, null, null])

  const { personnes, problemes } = resoudreMembres(MEMBRES_SCENARIO, 'banc', COMPTES_SCENARIO)
  const autres = resoudreMembres({ ...MEMBRES_SCENARIO, [NOTION.florian]: { nom: 'Florian', comptes: { banc: 'inconnu@capsul-france.com' } } }, 'production', COMPTES_SCENARIO)
  verifier('membres.json : comptes de la base visée, ancien collaborateur, compte non renseigné ou introuvable', [
    personnes.get(NOTION.lucas)?.compte?.id, personnes.get(NOTION.enzo)?.compte ?? null, personnes.get(NOTION.ancien)?.ancien, problemes,
    autres.problemes.map((p) => p.code),
  ], [COMPTES.lucas, null, true, [], ['compte_non_renseigne', 'compte_non_renseigne', 'compte_non_renseigne', 'compte_non_renseigne']])
  let refus = ''
  try { lireMembres('{"pas-un-identifiant": {"nom": "X", "comptes": {}}}') } catch (e) { refus = (e as Error).message }
  verifier('membres.json : un identifiant mal écrit arrête la lecture', refus.startsWith('membres.json : « pas-un-identifiant »'), true)

  const pages = scenarioImport()
  const r = rapprocher(pages)
  const villes = [{ id: 'v-reims', slug: 'reims', nom: 'Reims' }, { id: 'v-chalons', slug: 'chalons-en-champagne', nom: 'Châlons-en-Champagne' }, { id: 'v-troyes', slug: 'troyes', nom: 'Troyes' }]
  const plan = planifierClients(r, pages, personnes, villes, { chargeDesClientsACompleter: 'operation_recente' })
  const de = (n: number) => plan.clients.find((c) => c.pages.some((p) => p.page_id === PAGE(n)))!
  const dupont = de(1)
  verifier('Plan : un client par dossier, pages reliées, ancienne base sans opération écartée', [
    plan.clients.length, dupont.pages.map((p) => [p.page_id.slice(-2), p.role]), plan.clients.some((c) => c.pages.some((p) => p.page_id === PAGE(13))),
  ], [5, [['01', 'principale'], ['11', 'complement'], ['21', 'operation'], ['31', 'campagne']], false])
  verifier('Plan : personnes, mails répartis par le prénom, téléphone à la principale, adresse de l\'ancienne base en note', [
    dupont.contacts, dupont.client.notes,
  ], [[{ prenom: 'Jean', nom: null, email: 'jean@x.fr', telephone: '+33612345678', est_principal: true }, { prenom: 'Marie', nom: 'Dupont', email: 'marie.dupont@x.fr', telephone: null, est_principal: false }],
    'Cherche un T2\n\nNotion (ancienne base Clients Capsul) : Ancien texte\n\nAutre adresse dans Notion (ancienne base Clients Capsul) : jean.autre@x.fr'])
  verifier('Plan : statut, chargé, date, budget, exploitations, villes et campagne de Clients Recherche', [
    dupont.client.statut, dupont.client.charge_id, dupont.client.date_signature_contrat, dupont.client.budget, dupont.client.exploitations_recherchees,
    dupont.villes, dupont.client.villes_hors_catalogue, dupont.client.ville_indifferente, dupont.client.notion_id, dupont.client.created_at,
    dupont.client.import_notion.campagne_partenaires_2025, dupont.client.origine, dupont.client.a_completer,
  ], ['libre', COMPTES.florian, '2025-03-01', 150000, ['lld', 'lcd'], ['v-chalons', 'v-reims'], ['Niort'], true, PAGE(1), '2025-02-01T09:00:00.000Z',
    { assurance_emprunteur: 'Intéressé', expert_comptable: 'Non', statut: 'Contacté' }, 'inconnue', false])
  verifier('Plan : société, Enzo et ancien collaborateur sans chargé, téléphone illisible en note', [
    [de(2).client.type_client, de(2).contacts, de(2).client.statut, de(2).sansCharge],
    [de(3).client.statut, de(3).sansCharge, de(3).client.notes],
  ], [['societe', [{ prenom: null, nom: 'SCI Les Tilleuls', email: 'contact@tilleuls.fr', telephone: null, est_principal: true }], 'off', 'attribution_vide'],
    ['termine', 'pas_de_charge_actif', 'Téléphone non reconnu dans Notion : 12']])
  verifier('Plan : ancienne base (statut par les opérations) et client « à compléter » (chargé de son opération, direction en dernier)', [
    [de(12).client.statut, de(12).client.charge_id, de(12).villes, de(12).client.date_signature_contrat],
    [de(23).client.a_completer, de(23).client.statut, de(23).client.charge_id, de(23).client.notion_id, de(23).client.date_signature_contrat, de(23).contacts.length, de(23).principale.page_id === PAGE(23)],
  ], [['termine', COMPTES.lucas, ['v-troyes'], '2024-06-01'], [true, 'termine', COMPTES.jules, null, null, 1, true]])
  const sansCharge = planifierClients(r, pages, personnes, villes, { chargeDesClientsACompleter: 'aucun' })
  verifier('Plan : option « aucun » pour les clients à compléter', [sansCharge.clients.find((c) => c.client.a_completer)?.sansCharge], ['client_a_completer'])
  verifier('Plan : anomalies à vérifier et pour information', plan.anomalies.map((a) => `${a.gravite}:${a.code}`).sort(), [
    'a_verifier:exploitation_rp_seule', 'a_verifier:mail_different', 'a_verifier:mails_repartis', 'a_verifier:nom_de_famille_absent',
    'a_verifier:societe_detectee', 'a_verifier:telephone_illisible', 'info:ville_hors_catalogue',
  ])
  const inconnue = planifierClients(r, pages, new Map([...personnes].filter(([id]) => id !== NOTION.florian)), villes, { chargeDesClientsACompleter: 'aucun' })
  verifier('Plan : une personne Notion absente de membres.json est bloquante', inconnue.anomalies.filter((a) => a.gravite === 'bloquante').map((a) => a.code), ['personne_notion_inconnue'])
}

// ─── Import des opérations ─────────────────────────────────────────────────────────────────────────────────

const COMPTE_ENZO = 'b0000000-0000-4000-8000-000000000004'
const MEMBRES_OPERATIONS: Membres = { ...MEMBRES_SCENARIO, [NOTION.enzo]: { nom: 'Enzo', comptes: { banc: 'enzo.test@capsul-france.com' } } }
const COMPTES_OPERATIONS: CompteStudio[] = [...COMPTES_SCENARIO, { id: COMPTE_ENZO, email: 'enzo.test@capsul-france.com', actif: true, fonctions: ['deco'] }]

/** Le scénario de l'import des clients, avec des opérations complètes, une opération en plus et deux interactions. */
function scenarioOperations(modifier: (n: number, p: Record<string, unknown>) => void = () => {}, ajoutees: PageScenario[] = []): PageLue[] {
  const titre = (t: string) => ({ type: 'title', title: [{ plain_text: t }] })
  const statut = (nom: string) => ({ type: 'status', status: { name: nom } })
  const date = (d: string | null) => ({ type: 'date', date: d ? { start: d } : null })
  const nombre = (n: number | null) => ({ type: 'number', number: n })
  const choix = (nom: string | null) => ({ type: 'select', select: nom ? { name: nom } : null })
  const etiquettes = (...noms: string[]) => ({ type: 'multi_select', multi_select: noms.map((name) => ({ name })) })
  const personnes = (...ids: string[]) => ({ type: 'people', people: ids.map((id) => ({ object: 'user', id })) })
  const complements: Record<number, Record<string, unknown>> = {
    21: { 'Adresse du projet': titre('12 rue de Vesle, Reims'), 'Ville': choix('Reims'), 'Type': choix('T2'), 'Étiquettes': etiquettes('Projet Immo'),
      'Prix d\'achat': nombre(200000), 'Montant négocié': nombre(4000), 'Budget Travaux': nombre(30000), 'Budget Décoration': nombre(5000),
      'Honoraires CAPSUL achat': nombre(16560), 'Date offre validée': date('2025-03-10'), 'Date signature compromis': date('2025-04-02'),
      'Date limite obtention prêt': date('2025-05-15'), 'Date acte authentique': date('2027-01-20'), 'Personne assignées': personnes(NOTION.florian, NOTION.enzo) },
    22: { 'Adresse du projet': titre('5 avenue de Paris, Reims'), 'Ville': choix('Autre'), 'Type': choix('Studio'), 'Étiquettes': etiquettes('Projet supp.'),
      'Prix d\'achat': nombre(80000), 'Montant négocié': nombre(50000), 'Budget Travaux': nombre(0), 'Budget Décoration': nombre(null),
      'Honoraires CAPSUL achat': nombre(0), 'Date offre validée': date(null), 'Date signature compromis': date('2024-06-10'),
      'Date limite obtention prêt': date(null), 'Date acte authentique': date('2024-09-01') },
    23: { 'Adresse du projet': titre('8 rue du Moulin, Albi'), 'Ville': choix('Albi'), 'Type': choix('Lot de deux appartements'),
      'Étiquettes': etiquettes('Projet Marchand'), 'Prix d\'achat': nombre(null), 'Montant négocié': nombre(null), 'Budget Travaux': nombre(null),
      'Budget Décoration': nombre(null), 'Honoraires CAPSUL achat': nombre(null), 'Date offre validée': date(null), 'Date signature compromis': date(null),
      'Date limite obtention prêt': date(null), 'Date acte authentique': date(null) },
  }
  const enPlus: PageScenario[] = [
    [24, 'suivi_projets', '2025-05-20', { 'Client': { type: 'rich_text', rich_text: [{ plain_text: 'Paul Martin' }] }, 'Adresse du projet': titre('3 rue Fictive, Troyes'),
      'État': statut('En ccours'), 'Etape': statut('Travaux'), 'Ville': choix('Troyes'), 'Type': choix('Maison'), 'Étiquettes': etiquettes('Projet Immo'),
      'Prix d\'achat': nombre(150000), 'Montant négocié': nombre(0), 'Budget Travaux': nombre(40000), 'Budget Décoration': nombre(8000),
      'Honoraires CAPSUL achat': nombre(12420), 'Date offre validée': date(null), 'Date signature compromis': date(null),
      'Date limite obtention prêt': date(null), 'Date acte authentique': date('2025-08-01'), 'Personne assignées': personnes(NOTION.enzo, NOTION.ancien) }],
    [41, 'interactions', '2025-03-03', { 'Nom': titre('Appel du 3 mars'), 'Date': date('2025-03-03'), 'Client': { type: 'relation', relation: [{ id: PAGE(12) }] },
      'Type': choix('Appel client'), 'Créé par': { type: 'created_by', created_by: { object: 'user', id: NOTION.lucas } } }],
    [42, 'interactions', '2025-03-04', { 'Nom': titre('Note sans client'), 'Date': date('2025-03-04'), 'Client': { type: 'relation', relation: [] },
      'Type': choix('Demande du client'), 'Créé par': { type: 'created_by', created_by: { object: 'user', id: NOTION.lucas } } }],
  ]
  const pages = scenarioImport((n, p) => { Object.assign(p, complements[n] ?? {}); modifier(n, p) }, [...enPlus, ...ajoutees])
  return pages.map((p) => (p.page_id === PAGE(41) ? { ...p, contenu: 'Il cherche maintenant un T3.' } : p))
}

function testsOperationsRegles() {
  const dates = (offre: string | null, compromis: string | null, acte: string | null) => ({ offre, compromis, acte })
  verifier('Étape et statut d\'une opération (table Étape × État de la section 10)', [
    etapeEtStatut('Terminé', 'Terminé', dates(null, null, null)), etapeEtStatut('Terminé', 'Compromis', dates(null, null, null))?.aVerifier,
    etapeEtStatut('Archivé', 'Terminé', dates(null, '2025-01-01', '2025-03-01')), etapeEtStatut('Archivé', 'Travaux', dates(null, null, null))?.statut,
    etapeEtStatut('En ccours', 'Terminé', dates(null, null, null))?.aVerifier, etapeEtStatut('En ccours', 'Standby', dates('2025-01-01', '2025-02-01', null)),
    etapeEtStatut(null, 'Compromis', dates(null, null, null)), etapeEtStatut('En ccours', 'Inconnue', dates(null, null, null)), etapeEtStatut('Suspendu', 'Compromis', dates(null, null, null)),
  ], [
    { etape: 'terminee', statut: 'terminee', motif_abandon: null, aVerifier: null }, 'etat_termine_etape_autre',
    { etape: 'acte_authentique', statut: 'abandonnee', motif_abandon: 'archive_notion', aVerifier: 'archive_et_termine' }, 'abandonnee',
    'etape_terminee_etat_en_cours', { etape: 'compromis', statut: 'standby', motif_abandon: null, aVerifier: 'standby_etape_deduite' },
    { etape: 'compromis', statut: 'en_cours', motif_abandon: null, aVerifier: null }, null, null,
  ])
  verifier('Type de bien, étiquettes et prix obtenu', [
    typeBien('Studio'), typeBien('T2'), typeBien('Lot de deux appartements'), typeBien(''), typeBien('Péniche'),
    natureDesEtiquettes(['Projet Immo']), natureDesEtiquettes(['Projet supp.']), natureDesEtiquettes(['Projet Marchand', 'Projet Immo']), natureDesEtiquettes(['Autre']).inconnues,
    prixObtenu(200000, 4000), prixObtenu(200000, -4000), prixObtenu(200000, null), prixObtenu(200000, 0), prixObtenu(200000, 150000), prixObtenu(null, 5000),
  ], [
    'studio', 'T2', 'lot', null, undefined,
    { nature: 'locatif', projet_supp: false, inconnues: [] }, { nature: 'locatif', projet_supp: true, inconnues: [] }, { nature: 'marchand', projet_supp: false, inconnues: [] }, ['Autre'],
    { prix: 196000, anomalie: null }, { prix: 196000, anomalie: null }, { prix: null, anomalie: null }, { prix: 200000, anomalie: null },
    { prix: null, anomalie: 'remise_trop_grande' }, { prix: null, anomalie: 'remise_sans_prix' },
  ])
  const catalogue = [{ id: 'v-reims', slug: 'reims', nom: 'Reims' }, { id: 'v-paris', slug: 'paris', nom: 'Paris' }, { id: 'v-chalons', slug: 'chalons-en-champagne', nom: 'Châlons-en-Champagne' }]
  verifier('Ville d\'une opération : catalogue, texte hors catalogue, « Autre » cherché dans l\'adresse (la dernière mention)', [
    villeDeLOperation('Reims', '1 rue X', catalogue), villeDeLOperation('Albi', '1 rue X', catalogue), villeDeLOperation('Autre', '12 avenue de Paris, Reims', catalogue),
    villeDeLOperation(null, '4 rue Haute, Châlons', catalogue).ville_id, villeDeLOperation('Autre', '3 rue Nulle Part', catalogue),
  ], [
    { ville_id: 'v-reims', ville_autre: null, aVerifier: null }, { ville_id: null, ville_autre: 'Albi', aVerifier: null },
    { ville_id: 'v-reims', ville_autre: null, aVerifier: 'ville_deduite_de_l_adresse' }, 'v-chalons', { ville_id: null, ville_autre: null, aVerifier: 'ville_a_completer' },
  ])

  const pages = scenarioOperations()
  const r = rapprocher(pages)
  const { personnes } = resoudreMembres(MEMBRES_OPERATIONS, 'banc', COMPTES_OPERATIONS)
  const villes = [{ id: 'v-reims', slug: 'reims', nom: 'Reims' }, { id: 'v-troyes', slug: 'troyes', nom: 'Troyes' }]
  const clients = planifierClients(r, pages, personnes, villes, { chargeDesClientsACompleter: 'operation_recente' })
  const exploitationsDuDossier = new Map(clients.clients.map((c) => [c.dossier, c.client.exploitations_recherchees]))
  const decisions = lireDecisions('base;page_id;decision;cible;valeur\nsuivi_projets;' + PAGE(22) + ';valeur;;75 000 €\n')
  const plan = planifierOperations(r, pages, personnes, villes, [], { jour: '2026-12-14', exploitationsDuDossier })
  const op = (n: number) => plan.operations.find((o) => o.page_id === PAGE(n))!
  verifier('Plan des opérations : une par page, rattachée au dossier de son client', [plan.operations.length, op(21).dossier, op(22).dossier, op(24).dossier], [4, PAGE(1), PAGE(12), PAGE(3)])
  const o21 = Object.fromEntries(Object.entries(op(21).operation).filter(([k]) => k !== 'import_notion' && k !== 'created_at'))
  verifier('Plan : opération en cours, acte à venir en date prévue, prix obtenu moins la remise, déco en intervenant', [o21, op(21).intervenants, op(21).notion_ref], [{
    adresse: '12 rue de Vesle, Reims', ville_id: 'v-reims', ville_autre: null, type_bien: 'T2', nature: 'locatif', projet_supp: false,
    etape: 'compromis', statut: 'en_cours', motif_abandon: null, charge_id: COMPTES.florian, charge_historique: 'Florian', intervenants_historiques: [],
    date_offre_validee: '2025-03-10', date_compromis: '2025-04-02', date_limite_pret: '2025-05-15', date_acte_prevue: '2027-01-20', date_acte: null,
    prix_affiche: 200000, prix_achat: 196000, budget_travaux: 30000, budget_decoration: 5000, honoraires_achat_factures: 16560, notion_id: PAGE(21),
  }, [{ user_id: COMPTE_ENZO, role: 'deco' }], `suivi_projets:${PAGE(21)}`])
  verifier('Plan : terminée, ville déduite de l\'adresse, remise trop grande, projet supp. sur la première opération', [
    op(22).operation.etape, op(22).operation.statut, op(22).operation.ville_id, op(22).operation.prix_achat, op(22).operation.date_acte, op(22).operation.projet_supp, op(22).operation.charge_id,
  ], ['terminee', 'terminee', 'v-reims', null, '2024-09-01', true, COMPTES.lucas])
  verifier('Plan : ville hors catalogue, lot, marchand, référent hors direction et la direction en suivi', [
    op(23).operation.ville_autre, op(23).operation.type_bien, op(23).operation.nature, op(23).operation.charge_id, op(23).operation.charge_historique, op(23).intervenants,
  ], ['Albi', 'lot', 'marchand', COMPTES.jules, 'Lucas', [{ user_id: COMPTES.lucas, role: 'suivi' }]])
  verifier('Plan : en cours sans chargé actif, référent de la direction par défaut ; chargé historique sans la déco', [
    op(24).operation.charge_id, op(24).operation.charge_historique, op(24).operation.intervenants_historiques, op(24).intervenants,
  ], [COMPTES.lucas, 'Ancien collaborateur', ['Ancien collaborateur'], [{ user_id: COMPTE_ENZO, role: 'deco' }]])
  verifier('Plan : anomalies des opérations', plan.anomalies.map((a) => `${a.gravite}:${a.code}:${a.page_id?.slice(-2) ?? ''}`).sort(), [
    'a_verifier:compromis_sans_date:24', 'a_verifier:projet_supp_premiere_operation:22', 'a_verifier:referent_par_defaut:24', 'a_verifier:remise_trop_grande:22',
    'a_verifier:ville_deduite_de_l_adresse:22', 'info:interaction_sans_client:42', 'info:ville_hors_catalogue:23',
  ])
  verifier('Plan : étape × statut et sommes attendues par année', [Object.fromEntries(Object.entries(plan.croise).sort()), plan.sommes['2025'].prix_affiche, plan.sommes['2025'].prix_achat, plan.sommes['2024']['notion:Montant négocié']],
    [{ 'compromis/en_cours': 1, 'terminee/terminee': 2, 'travaux/en_cours': 1 }, 350000, 346000, 50000])
  verifier('Plan : interaction reprise sur le client de l\'ancienne base, interaction sans client écartée', [
    plan.interactions.map((i) => [i.page_id.slice(-2), i.dossier, i.contenu, i.created_at, i.donnees.type, i.donnees.cree_par]), plan.interactionsEcartees.map((i) => [i.page_id.slice(-2), i.motif]),
  ], [[['41', PAGE(12), 'Appel du 3 mars\n\nIl cherche maintenant un T3.', '2025-03-03T12:00:00.000Z', 'Appel client', 'Lucas']], [['42', 'sans_client']]])
  const avecDecision = planifierOperations(r, pages, personnes, villes, decisions, { jour: '2026-12-14', exploitationsDuDossier })
  verifier('Plan : une décision « valeur » donne le prix obtenu', [avecDecision.operations.find((o) => o.page_id === PAGE(22))?.operation.prix_achat, avecDecision.anomalies.some((a) => a.code === 'remise_trop_grande')], [75000, false])
}

// ─── Fusion à trois (la recette fait foi) ────────────────────────────────────────────────────────────────────

function testsFusion() {
  const f = fusionner({ a: 1, b: 'studio', c: [1], d: 'S', e: 'pareil' }, { a: 1, b: 'x', c: [1], d: null, e: 'avant' }, { a: 2, b: 'x', c: [2], d: 'N', e: 'pareil' })
  verifier('Fusion : non touchée suit Notion, corrigée gardée, changée des deux côtés gardée (conflit), même changement des deux côtés égal', [
    f.champs.map((c) => [c.champ, c.issue]), f.aEcrire, f.resultat, f.corrige, f.conflit,
  ], [[['a', 'notion'], ['b', 'studio'], ['c', 'notion'], ['d', 'les_deux'], ['e', 'egal']], ['a', 'c'], { a: 2, b: 'studio', c: [2], d: 'S', e: 'pareil' }, true, true])
  const sans = fusionner({ a: 1, b: 2 }, null, { a: 1, b: 3 })
  verifier('Fusion sans valeur importée : Studio gardé, rien à écrire', [sans.champs.map((c) => c.issue), sans.aEcrire, sans.resultat, sans.conflit], [['egal', 'sans_base'], [], { a: 1, b: 2 }, false])
  const g = fusionner(
    { etape: 'travaux', statut: 'en_cours', motif_abandon: null, x: 1 },
    { etape: 'compromis', statut: 'en_cours', motif_abandon: null, x: 1 },
    { etape: 'compromis', statut: 'abandonnee', motif_abandon: 'archive_notion', x: 2 }, [AVANCEMENT])
  verifier('Fusion par groupe : une colonne corrigée garde tout le groupe de Studio (jamais un mélange refusé par la base)', [
    g.champs.map((c) => [c.champ, c.issue]), g.aEcrire, g.resultat,
  ], [[['etape', 'les_deux'], ['statut', 'les_deux'], ['motif_abandon', 'les_deux'], ['x', 'notion']], ['x'], { etape: 'travaux', statut: 'en_cours', motif_abandon: null, x: 2 }])
  verifier('Adresse et personne comparables', [
    cleAdresse('12, Bd de la Paix') === cleAdresse('12 boulevard de la paix'), cleAdresse('3 Rue Émile-Zola'), cleAdresse('3 rue Emile Zola') === cleAdresse('4 rue Emile Zola'),
    clePersonne('Marie', 'Dupont') === clePersonne('DUPONT', 'Marie'), clePersonne(null, null),
  ], [true, '3 rue emile zola', false, true, ''])
  const proches = (a: string, b: string) => adressesProches(a, b, ['Reims', 'Châlons-en-Champagne'])
  verifier('Adresses proches, pour proposer une fiche : même numéro et mêmes mots, ville et précisions en plus ou en moins', [
    proches('12 rue de Vesle', '12, r. de Vesle, 51100 Reims, T3'), proches('12 rue de Vesle', '14 rue de Vesle'), proches('Rue de Vesle', '12 rue de Vesle'), proches('12 rue de Vesle', '12 rue du Barbâtre'),
    proches('Reims', '12 rue de Vesle, Reims'), proches('', '12 rue de Vesle'), proches('3 av. Jean Jaurès bis', '3 avenue Jean-Jaurès'), proches('8 rue Hugo', '8 rue Victor Hugo'),
  ], [true, false, true, false, false, false, true, true])
  const rues = (a: string, b: string) => adressesProches(a, b, ['Reims', 'Paris', 'Amiens', 'Troyes', 'Épernay', 'Châlons-en-Champagne'])
  verifier('Adresses proches : une rue peut porter le nom d\'une ville, il faut alors le même numéro', [
    rues('15 avenue de Champagne, Épernay', '15 avenue de Champagne, Épernay'), rues('12 rue de Paris', '12 rue de Paris, Amiens'), rues('3 rue de Reims, Châlons-en-Champagne', '3 rue de Reims'), rues('24 rue du Faubourg de Paris', '24 rue du Faubourg de Paris, Troyes'),
    rues('12 rue de Paris', '14 rue de Paris'), rues('Reims', 'Reims'), rues('12 rue de Paris, Reims', '12 rue de Vesle, Reims'), rues('rue de Paris', '12 rue de Paris, Amiens'),
  ], [true, true, true, true, false, false, false, false])
}

// ─── Enregistrement dans le banc ────────────────────────────────────────────────────────────────────────────

async function testsBase(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await sql`truncate reprise.anomalies, reprise.correspondances, reprise.notion_brut restart identity`
    const page = (n: number, base: PageLue['base'] = 'interactions', empreinte = String(n).repeat(64).slice(0, 64)): PageLue => ({
      base, page_id: `00000000-0000-4000-8000-00000000000${n}`, titre: `Page ${n}`, proprietes: { Nom: { type: 'title', title: [] } },
      fichiers: [{ propriete: 'Devis validés', rang: 0, nom: 'devis.pdf', type: 'file' }], contenu: n === 1 ? 'Texte' : null,
      cree_le: '2025-01-01T00:00:00.000Z', modifie_le: '2026-12-01T00:00:00.000Z', dans_corbeille: false, url: null,
      empreinte: empreinte.replace(/[^0-9a-f]/g, 'a'),
    })
    const premiere = await enregistrerLecture(url, { pages: [page(1), page(2), page(3), page(4, 'clients_capsul')], basesLues: ['interactions', 'clients_capsul'], debut: new Date('2026-12-05T10:00:00Z'), ecarts: {} })
    verifier('Première lecture : 4 pages nouvelles', [premiere.nouvelles, premiere.modifiees, premiere.inchangees, premiere.absentes.length], [4, 0, 0, 0])
    const ligne = (await sql`select titre, contenu, fichiers, lu_le from reprise.notion_brut where page_id = '00000000-0000-4000-8000-000000000001'`)[0]
    verifier('Ligne enregistrée : titre, texte, fichiers et date de lecture', [ligne.titre, ligne.contenu, ligne.fichiers[0].nom, new Date(ligne.lu_le).toISOString()],
      ['Page 1', 'Texte', 'devis.pdf', '2026-12-05T10:00:00.000Z'])

    const seconde = await enregistrerLecture(url, { pages: [page(1), page(2), page(3)], basesLues: ['interactions'], debut: new Date('2026-12-05T11:00:00Z'), ecarts: {} })
    verifier('Seconde lecture identique : 0 changement ; une base non lue n\'a aucune page absente', [seconde.nouvelles, seconde.modifiees, seconde.inchangees, seconde.absentes.length], [0, 0, 3, 0])

    const troisieme = await enregistrerLecture(url, {
      pages: [page(1), page(2, 'interactions', 'b'.repeat(64))], basesLues: ['interactions'], debut: new Date('2026-12-05T12:00:00Z'),
      ecarts: { interactions: [{ colonne: 'Type', ecart: 'type_change', attendu: 'select', trouve: 'status' }] },
    })
    verifier('Page modifiée et page disparue', [troisieme.modifiees, troisieme.inchangees, troisieme.absentes.map((a) => a.page_id)],
      [1, 1, ['00000000-0000-4000-8000-000000000003']])
    const anomalies = await sql`select base, page_id::text, gravite, code from reprise.anomalies order by id`
    verifier('Anomalies : page absente à vérifier, colonne changée de type bloquante', anomalies.map((a) => [a.base, a.page_id, a.gravite, a.code]), [
      ['interactions', '00000000-0000-4000-8000-000000000003', 'a_verifier', 'page_absente'],
      [null, null, 'bloquante', 'colonne_type_change'],
    ])
    verifier('La page disparue garde sa ligne', (await sql`select count(*)::int as n from reprise.notion_brut where base = 'interactions'`)[0].n, 3)

    const avant = (await sql`select count(*)::int as n, max(lu_le) as m from reprise.notion_brut`)[0]
    let refus = ''
    try {
      await enregistrerLecture(url, { pages: [page(5), { ...page(6), base: 'projets_2024' as PageLue['base'] }], basesLues: ['interactions'], debut: new Date('2026-12-05T13:00:00Z'), ecarts: {} })
    } catch (e) { refus = (e as { code?: string }).code ?? 'erreur' }
    const apres = (await sql`select count(*)::int as n, max(lu_le) as m from reprise.notion_brut`)[0]
    verifier('Une page refusée par la base annule toute la lecture (23514, rien d\'écrit)', [refus, apres.n, String(apres.m)], ['23514', avant.n, String(avant.m)])
  } finally {
    await sql.end({ timeout: 5 })
  }
}

/** Vide les tables du suivi et de la reprise, en mode reprise (aucun événement écrit par les triggers pendant le ménage). */
async function viderSuivi(sql: postgres.Sql) {
  await sql.begin(async (tx) => {
    await tx`set local capsul.reprise = 'on'`
    await tx`truncate reprise.anomalies, reprise.correspondances, reprise.notion_brut restart identity`
    await tx`delete from public.documents`
    await tx`delete from public.emails`
    await tx`delete from public.taches`
    await tx`delete from public.activites`
    await tx`delete from public.operation_partenaires`
    await tx`delete from public.operation_membres`
    await tx`delete from public.operations`
    await tx`delete from public.client_villes`
    await tx`delete from public.contacts`
    await tx`delete from public.clients`
    await tx`delete from public.partenaires`
  })
}

async function testsImportBase(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await viderSuivi(sql)
    // Comptes créés comme par une inscription (on_auth_user_created), puis activés comme depuis le dashboard
    for (const [nom, id] of Object.entries(COMPTES)) {
      await sql`insert into auth.users (id, email, raw_user_meta_data, aud, role)
                values (${id}, ${`${nom}.test@capsul-france.com`}, ${sql.json({ full_name: `${nom} TEST` })}, 'authenticated', 'authenticated')
                on conflict (id) do nothing`
    }
    await sql`update public.users set actif = true, fonctions = '{charge}' where id = any(${[COMPTES.florian, COMPTES.jules]}::uuid[])`
    await sql`update public.users set actif = true, fonctions = '{direction,charge}' where id = ${COMPTES.lucas}::uuid`
    for (const [slug, nom] of [['reims', 'Reims'], ['chalons-en-champagne', 'Châlons-en-Champagne'], ['troyes', 'Troyes']]) {
      await sql`insert into public.villes (nom, slug) values (${nom}, ${slug}) on conflict (slug) do nothing`
    }
    // Un client créé dans Studio, que l'import ne doit jamais toucher
    await sql`insert into public.clients (nom, origine, date_signature_contrat) values ('Client Studio', 'site', '2026-01-01')`

    const toutes: PageLue['base'][] = ['suivi_projets', 'clients_recherche', 'clients_capsul', 'interactions', 'campagne_partenaires_2025']
    let pages = scenarioImport()
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-10T10:00:00Z'), ecarts: {} })
    const importer = (appliquer: boolean, p = pages, decisions: Decision[] = []) => importerClients(url, {
      pages: p, rapprochement: rapprocher(p, decisions), membres: MEMBRES_SCENARIO, cible: 'banc', options: { chargeDesClientsACompleter: 'operation_recente' }, appliquer,
    })
    const compter = async () => (await sql<{ clients: number; contacts: number; villes: number; corresp: number; activites: number; anomalies: number }[]>`
      select (select count(*) from public.clients)::int as clients, (select count(*) from public.contacts)::int as contacts,
             (select count(*) from public.client_villes)::int as villes, (select count(*) from reprise.correspondances)::int as corresp,
             (select count(*) from public.activites)::int as activites, (select count(*) from reprise.anomalies)::int as anomalies`)[0]
    const vide = await compter()

    const simulation = await importer(false)
    verifier('Import, simulation : tout est prévu, contrôles au vert, rien n\'est écrit', [
      simulation.applique, simulation.arrete, simulation.clients, simulation.contacts.crees, simulation.controles.every((c) => c.ok), await compter(),
    ], [false, false, C({ crees: 5 }), 6, true, vide])

    const premier = await importer(true)
    const apres = await compter()
    verifier('Import : 5 clients, 6 personnes, 3 villes, une correspondance par page et par personne, aucun événement', [
      premier.applique, premier.clients.crees, premier.contacts.crees, premier.villes.ajoutees, premier.correspondances, apres.clients, apres.contacts, apres.villes,
      apres.activites - vide.activites, premier.controles.filter((c) => !c.ok),
    ], [true, 5, 6, 3, 15, 6, 6, 3, 0, []])
    const dupont = (await sql`select statut, charge_id::text, budget::text, origine, notion_id, created_at, created_by, a_completer,
                                     import_notion->'campagne_partenaires_2025'->>'statut' as campagne
                                from public.clients where notion_id = ${PAGE(1)}`)[0]
    verifier('Import : colonnes d\'un client repris (date de Notion, sans auteur, origine inconnue)', [
      dupont.statut, dupont.charge_id, dupont.budget, dupont.origine, (dupont.created_at as Date).toISOString(), dupont.created_by, dupont.a_completer, dupont.campagne,
    ], ['libre', COMPTES.florian, '150000.00', 'inconnue', '2025-02-01T09:00:00.000Z', null, false, 'Contacté'])
    const gardees = await sql<{ empreinte: string; valeurs: Record<string, unknown> | null }[]>`select empreinte, valeurs from reprise.correspondances`
    verifier('Import : chaque correspondance garde les valeurs importées, dont l\'empreinte est le sha256', [
      gardees.filter((l) => l.valeurs).length, gardees.every((l) => l.valeurs && sha256(canonique(l.valeurs)) === l.empreinte),
    ], [15, true])

    const second = await importer(true)
    verifier('Import rejoué sur les mêmes données : aucun changement', [second.clients, second.contacts, second.villes, second.correspondances, await compter()],
      [C({ inchanges: 5 }), C({ inchanges: 6 }), { ajoutees: 0, retirees: 0 }, 0, apres])

    // Studio corrige les notes du client 2 ; Notion change le budget des clients 2 et 3 : la correction reste, le budget suit Notion
    await sql`update public.clients set notes = 'Modifié dans Studio' where notion_id = ${PAGE(2)}`
    pages = scenarioImport((n, p) => {
      if (n === 3) p['Budget'] = { type: 'number', number: 200000 }
      if (n === 2) p['Budget'] = { type: 'number', number: 120000 }
    })
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-11T10:00:00Z'), ecarts: {} })
    const troisieme = await importer(true)
    const lignes = await sql`select notion_id, notes, budget::text from public.clients where notion_id = any(${[PAGE(2), PAGE(3)]})`
    verifier('Import : correction de Studio gardée, colonne non touchée reprise de Notion (fusion colonne par colonne)', [
      troisieme.clients, troisieme.anomalies.filter((a) => a.code === 'conflit').length,
      lignes.map((l) => [l.notion_id.slice(-2), l.notes, l.budget]).sort(), troisieme.corrections.map((c) => [c.table, c.champ, c.issue, c.studio, c.notion]),
    ], [C({ modifies: 2, inchanges: 3, corriges: 1 }), 0, [['02', 'Modifié dans Studio', '120000.00'], ['03', 'Téléphone non reconnu dans Notion : 12', '200000.00']],
      [['clients', 'notes', 'studio', 'Modifié dans Studio', null]]])

    // Notion change aussi les notes du client 2 : changées des deux côtés, Studio gardé, à vérifier (sa copie des propriétés de
    // Notion, elle, suit Notion : le client compte comme modifié)
    pages = scenarioImport((n, p) => {
      if (n === 3) p['Budget'] = { type: 'number', number: 200000 }
      if (n === 2) { p['Budget'] = { type: 'number', number: 120000 }; p['Informations'] = { type: 'rich_text', rich_text: [{ plain_text: 'Nouvelle info' }] } }
    })
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-11T11:00:00Z'), ecarts: {} })
    const quatrieme = await importer(true)
    verifier('Import : colonne changée des deux côtés, Studio gardé, conflit à vérifier qui nomme la colonne', [
      quatrieme.clients, quatrieme.anomalies.filter((a) => a.code === 'conflit').map((a) => [a.gravite, (a.donnees as { champs: string[] }).champs]),
      (await sql`select notes from public.clients where notion_id = ${PAGE(2)}`)[0].notes, quatrieme.corrections.map((c) => [c.champ, c.issue, c.notion]),
    ], [C({ modifies: 1, inchanges: 4, corriges: 1, conflits: 1 }), [['a_verifier', ['notes']]], 'Modifié dans Studio', [['notes', 'les_deux', 'Nouvelle info']]])

    const dejaLue = pages.map((p) => (p.page_id === PAGE(12) ? { ...p, empreinte: 'f'.repeat(64) } : p))
    const autreLecture = await importer(true, dejaLue)
    verifier('Import refusé si la lecture n\'est pas celle que la base garde (rien n\'est écrit)', [autreLecture.arrete, autreLecture.applique, autreLecture.anomalies.filter((a) => a.gravite === 'bloquante').map((a) => a.code), await compter()],
      [true, false, ['lecture_differente'], { ...apres, anomalies: (await compter()).anomalies }])

    // Une page écartée après un import quitte son client, qui suit sa nouvelle page principale ; sa personne est reconnue par son nom
    const ignorer: Decision[] = [{ base: 'clients_capsul', page_id: PAGE(12), decision: 'ignorer', cible: null, valeur: null }]
    const ecartee = await importer(false, pages, ignorer)
    verifier('Page écartée après un import : retirée de son client, personne reconnue par son nom, rien de bloquant (simulation)', [
      ecartee.arrete, ecartee.clients, ecartee.contacts, ecartee.anomalies.filter((a) => a.gravite === 'bloquante').length,
      ecartee.anomalies.filter((a) => ['page_detachee', 'personne_reliee'].includes(a.code)).map((a) => [a.code, a.page_id?.slice(-2)]), ecartee.controles.filter((c) => !c.ok),
    ], [false, C({ modifies: 1, inchanges: 4, corriges: 1 }), C({ inchanges: 5, relies: 1 }), 0, [['personne_reliee', '22'], ['page_detachee', '12']], []])

    const rapport = rapportImport(troisieme, { cible: 'banc', lecture: '2026-12-11', decisions: null })
    verifier('Rapport d\'import : bilan, contrôles et clients sans chargé', [rapport.includes('| Clients | 0 | 2 | 3 | 0 | 1 | 0 |'), rapport.includes('Clients importés | 5 | 5 | ok'), rapport.includes('Sans chargé dans Notion (liste « à attribuer ») : 2')],
      [true, true, true])
    const corrections = rapportCorrections(quatrieme, { cible: 'banc', lecture: '2026-12-11' })
    verifier('Rapport des corrections : ligne, colonne, valeur gardée, valeur de Notion, issue', corrections.includes('| SCI Les Tilleuls | Notes | Modifié dans Studio | Nouvelle info | **changé des deux côtés** |'), true)

    let refus = ''
    try { await retirerImport(url, { appliquer: false }) } catch (e) { refus = (e as { code?: string }).code ?? 'erreur' }
    verifier('Retrait refusé dès que Studio a corrigé une ligne reprise (rien n\'est retiré)', [refus, (await compter()).clients], ['corrections_studio', 6])
    await sql`update public.clients set notes = 'Nouvelle info' where notion_id = ${PAGE(2)}`
    const essai = await retirerImport(url, { appliquer: false })
    const retrait = await retirerImport(url, { appliquer: true })
    const reste = await sql`select nom from public.clients`
    verifier('Retrait de l\'import : seulement les clients repris, simulation d\'abord', [essai, (await compter()).corresp, retrait, reste.map((l) => l.nom)],
      [{ clients: 5, contacts: 6, villes: 3, operations: 0, evenements: 0, correspondances: 15, applique: false }, 0,
        { clients: 5, contacts: 6, villes: 3, operations: 0, evenements: 0, correspondances: 15, applique: true }, ['Client Studio']])
  } finally {
    await sql.end({ timeout: 5 })
  }
}

async function testsFusionBase(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await viderSuivi(sql)
    for (const [nom, id] of Object.entries(COMPTES)) {
      await sql`insert into auth.users (id, email, raw_user_meta_data, aud, role)
                values (${id}, ${`${nom}.test@capsul-france.com`}, ${sql.json({ full_name: `${nom} TEST` })}, 'authenticated', 'authenticated')
                on conflict (id) do nothing`
    }
    await sql`update public.users set actif = true, fonctions = '{charge}' where id = any(${[COMPTES.florian, COMPTES.jules]}::uuid[])`
    await sql`update public.users set actif = true, fonctions = '{direction,charge}', role = 'admin' where id = ${COMPTES.lucas}::uuid`
    for (const [slug, nom] of [['reims', 'Reims'], ['chalons-en-champagne', 'Châlons-en-Champagne'], ['troyes', 'Troyes']]) {
      await sql`insert into public.villes (nom, slug) values (${nom}, ${slug}) on conflict (slug) do nothing`
    }
    const toutes: PageLue['base'][] = ['suivi_projets', 'clients_recherche', 'clients_capsul', 'interactions', 'campagne_partenaires_2025']
    const importer = (appliquer: boolean, p: PageLue[], precedentes: LecturePrecedente[] = []) => importerClients(url, {
      pages: p, rapprochement: rapprocher(p, []), membres: MEMBRES_SCENARIO, cible: 'banc', options: { chargeDesClientsACompleter: 'operation_recente' }, appliquer,
      lecturesPrecedentes: precedentes,
    })
    const commeStudio = <T>(id: string, f: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: id, role: 'authenticated' })}, true)`
      return f(tx)
    })
    const idClient = async (n: number) => (await sql`select cible_id from reprise.correspondances where table_cible = 'clients' and page_id = ${PAGE(n)}`)[0].cible_id as string

    const premieres = scenarioImport()
    await enregistrerLecture(url, { pages: premieres, basesLues: toutes, debut: new Date('2026-12-10T10:00:00Z'), ecarts: {} })
    await importer(true, premieres)

    // Correspondances d'avant la fusion à trois (sans valeurs) : valeurs de départ prises dans Studio pour une ligne inchangée,
    // dans la lecture précédente pour une ligne corrigée depuis (sinon introuvables : Studio gardé)
    await sql`update reprise.correspondances set valeurs = null`
    await sql`update public.clients set notes = 'Corrigé dans Studio' where notion_id = ${PAGE(3)}`
    const budget3 = (n: number, p: Record<string, unknown>) => { if (n === 3) p['Budget'] = { type: 'number', number: 210000 } }
    let pages = scenarioImport(budget3)
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-11T10:00:00Z'), ecarts: {} })
    const sansLecture = await importer(false, pages)
    const avecLecture = await importer(true, pages, [{ nom: 'premiere', pages: premieres, decisions: [] }])
    const martin = (await sql`select notes, budget::text from public.clients where notion_id = ${PAGE(3)}`)[0]
    verifier('Valeurs de départ : Studio pour une ligne inchangée, lecture précédente pour une ligne corrigée depuis, sinon Studio gardé', [
      sansLecture.depart, sansLecture.corrections.filter((c) => c.table === 'clients').map((c) => [c.champ, c.issue]).sort(),
      avecLecture.depart, avecLecture.clients, [martin.notes, martin.budget], (await sql`select count(*)::int as n from reprise.correspondances where valeurs is null`)[0].n,
    ], [{ studio: 10, lecture: 0, introuvables: 1 }, [['budget', 'sans_base'], ['notes', 'sans_base']],
      { studio: 10, lecture: 1, introuvables: 0 }, C({ modifies: 1, inchanges: 4, corriges: 1 }), ['Corrigé dans Studio', '210000.00'], 0])

    // Studio retire Marie Dupont et ajoute Claire Martin ; Notion ajoute Claire au nom du client 3
    await sql`delete from public.contacts where email = 'marie.dupont@x.fr'`
    await sql`insert into public.contacts (client_id, prenom, nom, est_principal) values (${await idClient(3)}::uuid, 'Claire', 'Martin', false)`
    const avecClaire = (n: number, p: Record<string, unknown>) => { budget3(n, p); if (n === 3) p['Prénom et nom'] = { type: 'title', title: [{ plain_text: 'Paul et Claire Martin' }] } }
    pages = scenarioImport(avecClaire)
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-12T10:00:00Z'), ecarts: {} })
    const personnes = await importer(true, pages)
    const contacts3 = await sql`select prenom, nom from public.contacts where client_id = ${await idClient(3)}::uuid order by prenom`
    verifier('Personne retirée dans Studio : pas recréée ; ajoutée dans Studio puis dans Notion : reliée, pas en double', [
      personnes.arrete, personnes.contacts, personnes.anomalies.filter((a) => ['personne_retiree_studio', 'personne_reliee'].includes(a.code)).map((a) => a.code),
      (await sql`select count(*)::int as n from public.contacts where email = 'marie.dupont@x.fr'`)[0].n, contacts3.map((l) => [l.prenom, l.nom]),
      (await sql`select nom from public.clients where id = ${await idClient(3)}::uuid`)[0].nom,
    ], [false, C({ modifies: 1, inchanges: 4, relies: 1 }), ['personne_retiree_studio', 'personne_reliee'], 0, [['Claire', 'Martin'], ['Paul', null]], 'Paul et Claire Martin'])

    // Client créé dans Studio (Florian), puis la même cliente apparaît dans Notion, au même mail : reliée, jamais modifiée
    const sophie = await commeStudio(COMPTES.florian, async (tx) => {
      const [c] = await tx`insert into public.clients (nom, origine, date_signature_contrat) values ('Sophie Durand', 'site', '2026-12-01') returning id::text`
      await tx`insert into public.contacts (client_id, prenom, nom, email, est_principal) values (${c.id}::uuid, 'Sophie', 'Durand', 'sophie@x.fr', true)`
      return c.id as string
    })
    const pageSophie = (budget: number): PageScenario => [4, 'clients_recherche', '2026-12-02', {
      'Prénom et nom': { type: 'title', title: [{ plain_text: 'Sophie Durand' }] }, 'E-mail': { type: 'email', email: 'sophie@x.fr' },
      'Téléphone': { type: 'phone_number', phone_number: null }, 'Attribution': { type: 'people', people: [] }, 'Date d\'entrée': { type: 'date', date: null },
      'Budget': { type: 'number', number: budget }, 'Informations': { type: 'rich_text', rich_text: [] }, 'Villes': { type: 'multi_select', multi_select: [] },
      'État client': { type: 'status', status: null }, 'Exploitation': { type: 'multi_select', multi_select: [] },
    }]
    pages = scenarioImport(avecClaire, [pageSophie(90000)])
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-13T10:00:00Z'), ecarts: {} })
    const reliee = await importer(true, pages)
    pages = scenarioImport(avecClaire, [pageSophie(95000)])
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-13T11:00:00Z'), ecarts: {} })
    const ensuite = await importer(true, pages)
    const sophieEnBase = (await sql`select nom, budget, origine, created_by::text, (select count(*)::int from public.contacts k where k.client_id = c.id) as personnes from public.clients c where id = ${sophie}::uuid`)[0]
    verifier('Client créé dans Studio puis dans Notion (même mail) : relié sans doublon, jamais modifié, même quand Notion change', [
      reliee.clients.relies, reliee.clients.crees, await idClient(4), reliee.anomalies.filter((a) => ['client_relie_studio', 'personnes_non_reprises'].includes(a.code)).map((a) => a.code),
      reliee.corrections.filter((c) => c.id === sophie).map((c) => [c.champ, c.issue, c.creeDansStudio]).sort(), ensuite.clients.modifies,
      [sophieEnBase.nom, sophieEnBase.budget, sophieEnBase.origine, sophieEnBase.created_by, sophieEnBase.personnes],
    ], [1, 0, sophie, ['client_relie_studio', 'personnes_non_reprises'],
      [['budget', 'sans_base', true], ['date_signature_contrat', 'sans_base', true], ['origine', 'sans_base', true]], 0,
      ['Sophie Durand', null, 'site', COMPTES.florian, 1]])

    // Fusion dans Studio (Lucas, admin) du client 2 dans le client 3, puis Notion passe le client 3 en OFF : rien ne bloque,
    // le client 3 suit Notion pour son statut et garde ce que la fusion a réuni
    const id2 = await idClient(2)
    const id3 = await idClient(3)
    await commeStudio(COMPTES.lucas, (tx) => tx`select public.fusionner_clients(${id2}::uuid, ${id3}::uuid)`)
    pages = scenarioImport((n, p) => { avecClaire(n, p); if (n === 3) p['État client'] = { type: 'status', status: { name: 'OFF' } } }, [pageSophie(95000)])
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-14T10:00:00Z'), ecarts: {} })
    const fusion = await importer(true, pages)
    const client3 = (await sql`select statut, exploitations_recherchees from public.clients where id = ${id3}::uuid`)[0]
    verifier('Client fusionné dans Studio : l\'import continue, le dossier de sa page principale suit Notion, la fusion reste', [
      fusion.arrete, fusion.anomalies.filter((a) => a.gravite === 'bloquante').length, fusion.anomalies.filter((a) => a.code === 'client_fusionne').map((a) => a.gravite),
      [client3.statut, client3.exploitations_recherchees], await idClient(2), (await sql`select count(*)::int as n from public.clients where id = ${id2}::uuid`)[0].n,
      fusion.controles.filter((c) => !c.ok),
    ], [false, 0, ['info'], ['off', ['rp']], id3, 0, []])

    let refus = ''
    try { await retirerImport(url, { appliquer: false }) } catch (e) { refus = (e as { code?: string }).code ?? 'erreur' }
    verifier('Retrait refusé : corrections, personne retirée, client de Studio relié et fil de la fusion', refus, 'corrections_studio')
  } finally {
    await sql.end({ timeout: 5 })
  }
}

async function testsImportOperationsBase(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await viderSuivi(sql)
    const comptes: [string, string, string[]][] = [['florian', COMPTES.florian, ['charge']], ['lucas', COMPTES.lucas, ['direction', 'charge']], ['jules', COMPTES.jules, ['charge']], ['enzo', COMPTE_ENZO, ['deco']]]
    for (const [nom, id, fonctions] of comptes) {
      await sql`insert into auth.users (id, email, raw_user_meta_data, aud, role)
                values (${id}, ${`${nom}.test@capsul-france.com`}, ${sql.json({ full_name: `${nom} TEST` })}, 'authenticated', 'authenticated')
                on conflict (id) do nothing`
      await sql`update public.users set actif = true, fonctions = ${fonctions}::text[] where id = ${id}::uuid`
    }
    for (const [slug, nom] of [['reims', 'Reims'], ['troyes', 'Troyes']]) {
      await sql`insert into public.villes (nom, slug) values (${nom}, ${slug}) on conflict (slug) do nothing`
    }
    const reims = (await sql`select id::text from public.villes where slug = 'reims'`)[0].id as string
    const toutes: PageLue['base'][] = ['suivi_projets', 'clients_recherche', 'clients_capsul', 'interactions', 'campagne_partenaires_2025']
    let pages = scenarioOperations()
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-14T10:00:00Z'), ecarts: {} })
    const importer = (appliquer: boolean, p = pages, decisions: Decision[] = []) => importerClients(url, {
      pages: p, rapprochement: rapprocher(p, decisions), membres: MEMBRES_OPERATIONS, cible: 'banc', options: { chargeDesClientsACompleter: 'operation_recente' },
      appliquer, decisions, avecOperations: true, jour: '2026-12-14',
    })
    const compter = async () => (await sql<{ operations: number; membres: number; reprises: number; autres: number; corresp: number }[]>`
      select (select count(*) from public.operations)::int as operations, (select count(*) from public.operation_membres)::int as membres,
             (select count(*) from public.activites where evenement = 'import_notion')::int as reprises,
             (select count(*) from public.activites where evenement is distinct from 'import_notion')::int as autres,
             (select count(*) from reprise.correspondances where table_cible in ('operations', 'activites'))::int as corresp`)[0]
    const vide = await compter()

    const simulation = await importer(false)
    verifier('Import des opérations, simulation : contrôles au vert, rien n\'est écrit', [
      simulation.applique, simulation.arrete, simulation.operations, simulation.controles.filter((c) => !c.ok), await compter(),
    ], [false, false, C({ crees: 4 }), [], vide])

    const premier = await importer(true)
    verifier('Import des opérations : 4 opérations, 3 intervenants en plus des référents, 5 événements repris, aucun autre', [
      premier.applique, premier.operations.crees, premier.intervenants, premier.evenements, premier.controles.filter((c) => !c.ok), await compter(),
    ], [true, 4, { ajoutes: 3, retires: 0 }, { crees: 5, modifies: 0, retires: 0 }, [], { operations: 4, membres: 7, reprises: 5, autres: 0, corresp: 9 }])
    const lignes = await sql`
      select right(o.notion_id, 2) as n, o.etape, o.statut, o.charge_id::text, o.charge_historique, o.intervenants_historiques, o.ville_id::text,
             o.ville_autre, o.type_bien, o.nature, o.projet_supp, o.date_acte::text, o.date_acte_prevue::text, o.prix_achat::text, o.created_at,
             o.date_cloture, o.created_by, (select string_agg(right(m.user_id::text, 1) || m.role, ',' order by m.role) from public.operation_membres m where m.operation_id = o.id) as membres
        from public.operations o order by o.notion_id`
    verifier('Import des opérations : colonnes, référent et intervenants posés comme prévu (date de Notion, sans clôture ni auteur)', lignes.map((l) => [
      l.n, l.etape, l.statut, l.charge_id, l.charge_historique, l.intervenants_historiques, l.ville_id === reims, l.ville_autre, l.type_bien, l.nature, l.projet_supp,
      l.date_acte, l.date_acte_prevue, l.prix_achat, (l.created_at as Date).toISOString().slice(0, 10), l.date_cloture, l.created_by, l.membres,
    ]), [
      ['21', 'compromis', 'en_cours', COMPTES.florian, 'florian TEST', [], true, null, 'T2', 'locatif', false, null, '2027-01-20', '196000.00', '2025-04-01', null, null, '1charge,4deco'],
      ['22', 'terminee', 'terminee', COMPTES.lucas, 'lucas TEST', [], true, null, 'studio', 'locatif', true, '2024-09-01', null, null, '2024-07-01', null, null, '2charge'],
      ['23', 'terminee', 'terminee', COMPTES.jules, 'lucas TEST', [], false, 'Albi', 'lot', 'marchand', false, null, null, null, '2025-01-15', null, null, '3charge,2suivi'],
      ['24', 'travaux', 'en_cours', COMPTES.lucas, 'Ancien collaborateur', ['Ancien collaborateur'], false, null, 'maison', 'locatif', false, '2025-08-01', null, '150000.00', '2025-05-20', null, null, '2charge,4deco'],
    ])
    const interaction = (await sql`select c.notion_id, a.contenu, a.created_at, a.donnees->>'type' as type, a.auteur_id from public.activites a join public.clients c on c.id = a.client_id where a.operation_id is null`)[0]
    verifier('Import des opérations : l\'interaction client devient un événement daté sur son client, avec son texte', [
      interaction.notion_id, interaction.contenu, (interaction.created_at as Date).toISOString(), interaction.type, interaction.auteur_id,
    ], [PAGE(12), 'Appel du 3 mars\n\nIl cherche maintenant un T3.', '2025-03-03T12:00:00.000Z', 'Appel client', null])

    const second = await importer(true)
    verifier('Import des opérations rejoué : aucun changement', [second.operations, second.intervenants, second.evenements, second.correspondances, await compter()],
      [C({ inchanges: 4 }), { ajoutes: 0, retires: 0 }, { crees: 0, modifies: 0, retires: 0 }, 0, { operations: 4, membres: 7, reprises: 5, autres: 0, corresp: 9 }])

    // Studio : l'opération 21 change d'étape (événement « etape » écrit par la base) ; Notion : un prix décidé pour la 22
    await sql`update public.operations set etape = 'travaux' where notion_id = ${PAGE(21)}`
    const decisions: Decision[] = [{ base: 'suivi_projets', page_id: PAGE(22), decision: 'valeur', cible: null, valeur: '75000' }]
    const troisieme = await importer(true, pages, decisions)
    const apres = await sql`select right(notion_id, 2) as n, etape, prix_achat::text from public.operations where notion_id = any(${[PAGE(21), PAGE(22)]}) order by notion_id`
    verifier('Import des opérations : étape corrigée dans Studio gardée, prix décidé repris', [
      troisieme.operations, troisieme.controles.filter((c) => !c.ok), apres.map((l) => [l.n, l.etape, l.prix_achat]), troisieme.corrections.map((c) => [c.champ, c.issue, c.studio, c.notion]),
    ], [C({ modifies: 1, inchanges: 3, corriges: 1 }), [], [['21', 'travaux', '196000.00'], ['22', 'terminee', '75000.00']], [['etape', 'studio', 'travaux', 'compromis']]])

    // Notion : la 24 n'a plus que Florian ; Enzo et l'ancien collaborateur sortent
    pages = scenarioOperations((n, p) => { if (n === 24) p['Personne assignées'] = { type: 'people', people: [{ object: 'user', id: NOTION.florian }] } })
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-15T10:00:00Z'), ecarts: {} })
    const quatrieme = await importer(true, pages, decisions)
    const op24 = (await sql`select o.charge_id::text, o.charge_historique, o.intervenants_historiques, (select string_agg(right(m.user_id::text, 1) || m.role, ',' order by m.role) from public.operation_membres m where m.operation_id = o.id) as membres from public.operations o where o.notion_id = ${PAGE(24)}`)[0]
    // L'ancien référent (Lucas) passe « suivi » par le trigger, puis sort avec Enzo : deux intervenants retirés
    verifier('Import des opérations : changement de référent et d\'intervenants repris depuis Notion', [quatrieme.operations.modifies, quatrieme.intervenants, op24],
      [1, { ajoutes: 0, retires: 2 }, { charge_id: COMPTES.florian, charge_historique: 'florian TEST', intervenants_historiques: [], membres: '1charge' }])

    let refus = ''
    try { await retirerImport(url, { appliquer: true }) } catch (e) { refus = (e as { code?: string }).code ?? 'erreur' }
    verifier('Retrait refusé tant que Studio a corrigé une opération reprise ou écrit dans le fil (rien n\'est retiré)', [refus, (await compter()).operations], ['corrections_studio', 4])
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`update public.operations set etape = 'compromis' where notion_id = ${PAGE(21)}`
      await tx`delete from public.activites where evenement is distinct from 'import_notion'`
    })
    // Le passage en Travaux avait créé les tâches de l'acte et des travaux : elles seules restent de Studio
    const nbTaches = (await sql`select count(*)::int as n from public.taches`)[0].n as number
    try { refus = ''; await retirerImport(url, { appliquer: true }) } catch (e) { refus = (e as { message?: string }).message ?? 'erreur' }
    verifier('Retrait refusé tant qu\'une opération reprise a des tâches (rien n\'est retiré)', [nbTaches > 0, refus.includes(`(${nbTaches} tâche(s))`), (await compter()).operations], [true, true, 4])
    await sql`delete from public.taches`
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`insert into public.documents (id, client_id, operation_id, categorie, nom, storage_path, type_mime, taille_octets, statut, notion_ref) select ${PAGE(97)}::uuid, client_id, id, 'devis', 'Devis.pdf', ${`${PAGE(97)}/devis.pdf`}, 'application/pdf', 10, 'disponible', 'repris' from public.operations where notion_id = ${PAGE(21)}`
    })
    try { refus = ''; await retirerImport(url, { appliquer: true }) } catch (e) { refus = (e as { message?: string }).message ?? 'erreur' }
    verifier('Retrait refusé tant qu\'une opération reprise a des documents (rien n\'est retiré)', [refus.includes('(1 document(s))'), (await compter()).operations], [true, 4])
    await sql.begin(async (tx) => { await tx`set local capsul.reprise = 'on'`; await tx`delete from public.documents where id = ${PAGE(97)}::uuid` })
    const retrait = await retirerImport(url, { appliquer: true })
    verifier('Retrait de l\'import : opérations, intervenants et événements repris compris', [retrait.operations, retrait.evenements, retrait.clients, await compter()],
      [4, 5, 5, { operations: 0, membres: 0, reprises: 0, autres: 0, corresp: 0 }])

    // ─── La recette fait foi, opérations : réimport, puis corrections de Studio et changements de Notion ───
    pages = scenarioOperations()
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-16T10:00:00Z'), ecarts: {} })
    await importer(true, pages)
    const commeStudio = <T>(id: string, f: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: id, role: 'authenticated' })}, true)`
      return f(tx)
    })
    const idOp = async (n: number) => (await sql`select id::text from public.operations where notion_id = ${PAGE(n)}`)[0].id as string
    const op21 = await idOp(21)
    // Studio (Florian) : la 21 passe en Travaux et Jules la suit ; une opération créée chez Paul Martin, au 7 rue des Lilas
    await commeStudio(COMPTES.florian, async (tx) => {
      await tx`update public.operations set etape = 'travaux' where id = ${op21}::uuid`
      await tx`insert into public.operation_membres (operation_id, user_id, role) values (${op21}::uuid, ${COMPTES.jules}::uuid, 'suivi')`
      await tx`insert into public.operations (client_id, adresse, nature, etape, statut, charge_id)
               select client_id, '7, Rue des Lilas, Troyes', 'locatif', 'offre_validee', 'en_cours', ${COMPTES.florian}::uuid
                 from public.operations where notion_id = ${PAGE(24)}`
    })
    const opStudio = (await sql`select id::text from public.operations where notion_id is null`)[0].id as string
    // Notion : budget travaux de la 21 changé, la même opération des Lilas apparaît
    const lilas: PageScenario = [25, 'suivi_projets', '2026-12-16', {
      'Client': { type: 'rich_text', rich_text: [{ plain_text: 'Paul Martin' }] }, 'Adresse du projet': { type: 'title', title: [{ plain_text: '7 rue des Lilas, Troyes' }] },
      'État': { type: 'status', status: { name: 'En ccours' } }, 'Etape': { type: 'status', status: { name: 'Compromis' } }, 'Ville': { type: 'select', select: { name: 'Troyes' } },
      'Type': { type: 'select', select: { name: 'T3' } }, 'Étiquettes': { type: 'multi_select', multi_select: [{ name: 'Projet Immo' }] },
      'Prix d\'achat': { type: 'number', number: 120000 }, 'Montant négocié': { type: 'number', number: 0 }, 'Budget Travaux': { type: 'number', number: 20000 },
      'Budget Décoration': { type: 'number', number: null }, 'Honoraires CAPSUL achat': { type: 'number', number: null },
      'Date offre validée': { type: 'date', date: null }, 'Date signature compromis': { type: 'date', date: { start: '2026-12-10' } },
      'Date limite obtention prêt': { type: 'date', date: null }, 'Date acte authentique': { type: 'date', date: null },
      'Personne assignées': { type: 'people', people: [{ object: 'user', id: NOTION.florian }] },
    }]
    pages = scenarioOperations((n, p) => { if (n === 21) p['Budget Travaux'] = { type: 'number', number: 35000 } }, [lilas])
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-17T10:00:00Z'), ecarts: {} })
    const cinquieme = await importer(true, pages)
    const o21 = (await sql`select etape, budget_travaux::text, (select string_agg(right(m.user_id::text, 1) || m.role, ',' order by m.role) from public.operation_membres m where m.operation_id = o.id) as membres from public.operations o where o.id = ${op21}::uuid`)[0]
    const lilasEnBase = (await sql`select etape, statut, adresse, notion_id, (select count(*)::int from public.activites a where a.operation_id = o.id and a.evenement = 'import_notion') as reprises from public.operations o where o.id = ${opStudio}::uuid`)[0]
    verifier('Recette fait foi, opérations : étape et intervenant de Studio gardés (avec leur auteur), budget repris de Notion ; opération créée dans Studio reliée, jamais modifiée', [
      cinquieme.arrete, cinquieme.operations, [o21.etape, o21.budget_travaux, o21.membres],
      cinquieme.corrections.filter((c) => c.id === op21).map((c) => [c.champ, c.issue, c.auteur]),
      [lilasEnBase.etape, lilasEnBase.statut, lilasEnBase.adresse, lilasEnBase.notion_id, lilasEnBase.reprises],
      cinquieme.anomalies.filter((a) => a.code === 'operation_reliee_studio').map((a) => a.page_id?.slice(-2)),
      (await sql`select cible_id from reprise.correspondances where table_cible = 'operations' and page_id = ${PAGE(25)}`)[0]?.cible_id,
    ], [false, C({ modifies: 1, inchanges: 3, relies: 1, corriges: 2 }), ['travaux', '35000.00', '1charge,4deco,3suivi'],
      [['etape', 'studio', 'florian TEST'], ['intervenants', 'studio', 'florian TEST']],
      ['offre_validee', 'en_cours', '7, Rue des Lilas, Troyes', null, 0], ['25'], opStudio])

    // Notion : la 23 (seule opération de son client « à compléter »), la 24 et l'interaction 41 mises à la corbeille ;
    // Studio : un commentaire sur la 24. La 23 et son client partent, la 24 reste (à vérifier), l'événement de la 41 part.
    const op23 = await idOp(23)
    const op24b = await idOp(24)
    const client23 = (await sql`select client_id::text from public.operations where id = ${op23}::uuid`)[0].client_id as string
    await sql`insert into public.activites (client_id, operation_id, type, auteur_id, contenu)
              select client_id, id, 'commentaire', ${COMPTES.florian}::uuid, 'Visite faite' from public.operations where id = ${op24b}::uuid`
    pages = scenarioOperations((n, p) => { if (n === 21) p['Budget Travaux'] = { type: 'number', number: 35000 } }, [lilas])
      .filter((p) => ![PAGE(23), PAGE(24), PAGE(41)].includes(p.page_id))
    await enregistrerLecture(url, { pages, basesLues: toutes, debut: new Date('2026-12-18T10:00:00Z'), ecarts: {} })
    const sixieme = await importer(true, pages)
    const restent = await sql`select id::text from public.operations where id = any(${[op23, op24b]}::uuid[])`
    verifier('Pages mises à la corbeille : opération et client intacts retirés, opération commentée dans Studio gardée, événement de l\'interaction retiré', [
      sixieme.arrete, sixieme.horsNotion, sixieme.evenements.retires, restent.map((l) => l.id),
      (await sql`select count(*)::int as n from public.clients where id = ${client23}::uuid`)[0].n,
      sixieme.anomalies.filter((a) => ['client_retire', 'operation_hors_notion_gardee'].includes(a.code)).map((a) => [a.code, a.gravite]),
      sixieme.controles.filter((c) => !c.ok),
      (await sql`select count(*)::int as n from reprise.correspondances where cible_id = any(${[op23, client23]})`)[0].n,
    ], [false, { clientsRetires: 1, clientsGardes: 0, operationsRetirees: 1, operationsGardees: 1 }, 2, [op24b], 0,
      [['client_retire', 'info'], ['operation_hors_notion_gardee', 'a_verifier']], [], 0])
    const rejoue = await importer(false, pages)
    verifier('Pages mises à la corbeille, import rejoué : opération gardée toujours signalée, rien d\'autre', [rejoue.arrete, rejoue.horsNotion, rejoue.operations.crees + rejoue.operations.modifies],
      [false, { clientsRetires: 0, clientsGardes: 0, operationsRetirees: 0, operationsGardees: 1 }, 0])
    // Plus de commentaire, seulement un devis repris de Notion : gardée quand même (ses fichiers sont au stockage), et c'est dit
    const pourquoi = (b: typeof rejoue) => b.anomalies.find((a) => a.code === 'operation_hors_notion_gardee')?.message ?? ''
    await sql.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`delete from public.activites where operation_id = ${op24b}::uuid and type = 'commentaire'`
      await tx`insert into public.documents (id, client_id, operation_id, categorie, nom, storage_path, type_mime, taille_octets, statut, notion_ref) select ${PAGE(96)}::uuid, client_id, id, 'devis', 'Devis.pdf', ${`${PAGE(96)}/devis.pdf`}, 'application/pdf', 10, 'disponible', 'repris' from public.operations where id = ${op24b}::uuid`
    })
    const avecDevis = await importer(false, pages)
    await sql.begin(async (tx) => { await tx`set local capsul.reprise = 'on'`; await tx`delete from public.documents where id = ${PAGE(96)}::uuid` })
    verifier('Opération partie de Notion : le rapport dit ce qui la retient dans Studio', [pourquoi(rejoue).includes('pour ce qu\'elle a dans Studio : fil ('), avecDevis.horsNotion.operationsGardees, pourquoi(avecDevis).includes('pour ce qu\'elle a dans Studio : documents repris de Notion (')], [true, 1, true])

    refus = ''
    try { await retirerImport(url, { appliquer: false }) } catch (e) { refus = (e as { message?: string }).message ?? 'erreur' }
    verifier('Retrait refusé : il perdrait ce que Studio a fait (corrections, opération de Studio reliée, fil)', [refus.startsWith('Retrait refusé'), refus.includes('créée(s) dans Studio')], [true, true])
  } finally {
    await sql.end({ timeout: 5 })
  }
}

async function testsCopieBase(source: string, cible: string) {
  const src = postgres(source, { max: 1, onnotice: () => {} })
  const dst = postgres(cible, { max: 1, onnotice: () => {} })
  try {
    // Recette : l'état laissé par les tests des opérations, plus un partenaire sur une opération et un commentaire de
    // Florian qui mentionne Jules (la base relève les mentions, sans l'auteur)
    await src.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`delete from public.operation_partenaires`
      await tx`delete from public.partenaires`
    })
    const op21 = (await src`select id::text, client_id::text from public.operations where notion_id = ${PAGE(21)}`)[0]
    await src.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: COMPTES.florian, role: 'authenticated' })}, true)`
      const [p] = await tx`insert into public.partenaires (nom, categories) values ('Courtier du banc', '{courtier}') returning id::text`
      await tx`insert into public.operation_partenaires (operation_id, partenaire_id, role) values (${op21.id}::uuid, ${p.id}::uuid, 'courtier')`
      await tx`insert into public.activites (client_id, operation_id, type, auteur_id, contenu)
               values (${op21.client_id}::uuid, ${op21.id}::uuid, 'commentaire', ${COMPTES.florian}::uuid, ${`Voir avec <@${COMPTES.jules}> demain`})`
      // Tâches : une de la liste, faite, une libre née du commentaire, une à attribuer ; un modèle changé par un admin
      await tx`delete from public.taches`
      await tx`insert into public.taches (client_id, operation_id, modele_id, etape, titre, assigne_id, echeance, statut)
               select ${op21.client_id}::uuid, ${op21.id}::uuid, m.id, m.etape, m.titre, ${COMPTES.florian}::uuid, '2026-12-20', 'faite' from public.modeles_taches m where m.ordre = 24`
      await tx`insert into public.taches (client_id, operation_id, titre, assigne_id, echeance, activite_source_id)
               select client_id, operation_id, 'Voir demain', ${COMPTES.jules}::uuid, '2026-12-30', id from public.activites where type = 'commentaire' and contenu like 'Voir avec%'`
      await tx`insert into public.taches (client_id, titre) values (${op21.client_id}::uuid, 'À attribuer')`
      await tx`update public.modeles_taches set echeance_jours = 5 where ordre = 24`
    })
    // Documents : un repris de Notion, un ajouté par Florian (sans empreinte), un à la corbeille de Jules, un envoi jamais
    // terminé, et la correspondance d'un document effacé pour de bon. Un mail simulé, son événement, les deux fiches parties
    // avec lui et leur suppression, l'une déjà effacée par le ménage ; un modèle de mail et une signature de Florian
    const DOC = (n: number) => `00000000-0000-4000-8000-0000000007${String(n).padStart(2, '0')}`
    const CORBEILLE = `${new Date(Date.now() - 9 * 86400e3).toISOString().slice(0, 10)}T12:00:00Z`   // relative : la corbeille dure 30 jours
    const contenus = [1, 2, 3].map((n) => Buffer.from(`%PDF-1.4 document ${n}`))
    const SIGNATURE = Buffer.from('Une image de signature, pour de faux.').toString('base64')
    const recette = fauxStockage(src)
    const production = fauxStockage(dst)
    await dst`delete from storage.objects where bucket_id = 'documents'`
    await src.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      for (const t of ['public.documents', 'public.emails', 'public.modeles_mails', 'public.signatures_mails']) await tx.unsafe(`delete from ${t}`)
      const doc = (n: number, plus: Record<string, unknown>) => tx`insert into public.documents ${tx({
        id: DOC(n), client_id: op21.client_id, operation_id: op21.id, categorie: 'devis', nom: `Document ${n}.pdf`, storage_path: `${DOC(n)}/document.pdf`, type_mime: 'application/pdf',
        taille_octets: contenus[n - 1]?.length ?? 10, statut: 'disponible', ...plus,
      } as unknown as Record<string, string>)}`
      await doc(1, { sha256: empreinteFichier(contenus[0]), notion_ref: `${PAGE(21)}:${empreinteFichier(contenus[0])}`, created_at: '2025-05-05' })
      await doc(2, { ajoute_par: COMPTES.florian, categorie: 'financement' })
      await doc(3, { ajoute_par: COMPTES.florian, supprime_le: CORBEILLE, supprime_par: COMPTES.jules })
      await doc(4, { ajoute_par: COMPTES.florian, statut: 'televersement' })
      for (const [rang, id] of [DOC(1), DOC(9)].entries()) {
        const valeurs = { propriete: 'Devis validés', nom: 'devis.pdf', rang }
        await tx`insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte, valeurs) values ('suivi_projets', ${PAGE(21)}, ${rang}, 'documents', ${id}, ${sha256(canonique(valeurs))}, ${tx.json(valeurs)})`
      }
      const [mail] = await tx`insert into public.emails (cle_idempotence, client_id, operation_id, utilisateur_id, expediteur, destinataires, objet, corps, pieces_jointes, pieces_noms, statut, simule)
                              values (gen_random_uuid(), ${op21.client_id}::uuid, ${op21.id}::uuid, ${COMPTES.florian}::uuid, 'florian.test@capsul-france.com', '{client@example.com}', 'Essai', 'Bonjour', array[${DOC(5)}, ${DOC(6)}]::uuid[], '{Document 5.pdf,Document 6.pdf}', 'envoye', true) returning id::text`
      await doc(5, { ajoute_par: COMPTES.florian, categorie: 'fiche_projet', email_id: mail.id })
      await tx`insert into public.activites (client_id, operation_id, type, evenement, donnees) values
        (${op21.client_id}::uuid, ${op21.id}::uuid, 'evenement', 'email_envoye', ${tx.json({ email_id: mail.id, simule: true })}),
        (${op21.client_id}::uuid, ${op21.id}::uuid, 'evenement', 'document_supprime', ${tx.json({ document_id: DOC(5), categorie: 'fiche_projet' })}),
        (${op21.client_id}::uuid, ${op21.id}::uuid, 'evenement', 'document_supprime', ${tx.json({ document_id: DOC(6), categorie: 'fiche_projet' })})`
      await tx`insert into public.modeles_mails (user_id, base, nom, objet, corps) values (${COMPTES.florian}::uuid, 'proposition', 'Proposition', 'Un bien pour vous', 'Bonjour [prénoms],')`
      await tx`insert into public.signatures_mails (user_id, type_mime, contenu, largeur, hauteur) values (${COMPTES.florian}::uuid, 'image/png', ${SIGNATURE}, 320, 90)`
    })
    for (const n of [1, 2, 3]) await recette.stockage.deposer(`${DOC(n)}/document.pdf`, contenus[n - 1], 'application/pdf')
    const stockages = { recette: recette.stockage, production: production.stockage }
    // Production : vide, mêmes comptes (nom complet et rôle) et mêmes villes (slug), sous d'autres identifiants
    await dst.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      for (const t of ['public.modeles_mails', 'public.signatures_mails', 'public.documents', 'public.taches', 'public.activites', 'public.operation_partenaires', 'public.operation_membres', 'public.operations', 'public.client_villes', 'public.contacts', 'public.clients', 'public.partenaires']) await tx.unsafe(`delete from ${t}`)
      await tx`truncate reprise.anomalies, reprise.correspondances, reprise.notion_brut restart identity`
    })
    const comptes = await src<{ id: string; email: string; nom: string; role: string; actif: boolean; fonctions: string[] }[]>`
      select id::text, email, full_name as nom, role, actif, fonctions from public.users order by email`
    const idCible = (id: string) => `c${id.slice(1)}`
    for (const c of comptes) {
      await dst`insert into auth.users (id, email, raw_user_meta_data, aud, role)
                values (${idCible(c.id)}, ${c.email}, ${dst.json({ full_name: c.nom })}, 'authenticated', 'authenticated') on conflict (id) do nothing`
      await dst`update public.users set actif = ${c.actif}, fonctions = ${c.fonctions}::text[], role = ${c.role} where id = ${idCible(c.id)}::uuid`
    }
    const villesSource = await src<{ id: string; slug: string; nom: string }[]>`select id::text, slug, nom from public.villes`
    for (const v of villesSource) await dst`insert into public.villes (nom, slug) values (${v.nom}, ${v.slug}) on conflict (slug) do nothing`
    // Fiches d'analyse de la production : une à l'adresse d'une opération ouverte, une ailleurs
    const ouverte = (await src`select o.id::text, o.adresse, c.nom from public.operations o join public.clients c on c.id = o.client_id where o.statut = 'en_cours' order by o.adresse limit 1`)[0]
    await dst`delete from public.projects`
    await dst`insert into public.projects (name, city, adresse, charge_id, created_at, prix_achat) values ('Fiche du banc', 'Reims', ${`${ouverte.adresse}, Reims`}, ${idCible(COMPTES.florian)}::uuid, '2026-11-02', 1), ('Autre fiche', 'Reims', '999 rue Introuvable', ${idCible(COMPTES.florian)}::uuid, '2026-11-02', 1)`
    const villeCible = new Map((await dst<{ id: string; slug: string }[]>`select id::text, slug from public.villes`).map((v) => [v.slug, v.id]))

    verifier('Copie : identifiants de comptes et de villes remplacés partout (valeur, « compte:rôle », jeton de mention), le reste gardé', (() => {
      const manquants = new Set<string>()
      const r = remplacerIdentifiants({ a: 'u1', b: ['u1:deco', 'x'], c: 'Voir <@00000000-0000-4000-8000-000000000001> et <@00000000-0000-4000-8000-000000000009>', d: 'v1' },
        new Map([['u1', 'p1'], ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000aa']]), new Set(['00000000-0000-4000-8000-000000000009']), manquants)
      return [r, [...manquants]]
    })(), [{ a: 'u1', b: ['u1:deco', 'x'], c: 'Voir <@00000000-0000-4000-8000-0000000000aa> et <@00000000-0000-4000-8000-000000000009>', d: 'v1' }, ['00000000-0000-4000-8000-000000000009']])

    const compter = async () => (await dst<{ n: number }[]>`select ((select count(*) from public.clients) + (select count(*) from public.operations) + (select count(*) from reprise.correspondances))::int as n`)[0].n
    // Un compte cité sans équivalent en production : refus, rien n'est écrit
    await dst`update public.users set full_name = 'Autre nom' where id = ${idCible(COMPTES.jules)}::uuid`
    const refus = await copierVersProduction(source, cible, { appliquer: true, stockages })
    await dst`update public.users set full_name = 'jules TEST' where id = ${idCible(COMPTES.jules)}::uuid`
    verifier('Copie refusée si un compte cité n\'a pas d\'équivalent unique en production (nom complet et rôle)', [
      refus.applique, refus.arrete, refus.refus, await compter(),
    ], [false, true, ['Compte cité sans équivalent unique en production (nom complet et rôle) : jules TEST (charge)'], 0])
    verifier('… avant qu\'un seul fichier soit lu ou rangé', [recette.etat.lus, production.etat.deposes], [0, 0])
    verifier('Copie refusée sans la clé des deux stockages', (await copierVersProduction(source, cible, { appliquer: true })).refus, ['3 document(s) sur la recette, sans la clé des deux stockages'])

    // Une fiche d'analyse créée sur la recette : dite quand elle est seule, refusée quand un dossier y mène
    const [fiche] = await src`insert into public.projects (name, city, adresse, charge_id, prix_achat) values ('Fiche de la recette', 'Reims', '1 rue du Banc', ${COMPTES.florian}::uuid, 1) returning id::text`
    const avecFiche = await copierVersProduction(source, cible, { appliquer: false, stockages })
    await src.begin(async (tx) => { await tx`set local capsul.reprise = 'on'`; await tx`update public.projects set client_id = ${op21.client_id}::uuid where id = ${fiche.id}::uuid` })
    const ficheLiee = await copierVersProduction(source, cible, { appliquer: false, stockages })
    await src`delete from public.projects where id = ${fiche.id}::uuid`
    verifier('Fiche d\'analyse créée sur la recette : annoncée comme non copiée ; liée à un dossier, copie refusée', [
      avecFiche.arrete, avecFiche.avertissements.filter((a) => /^\d+ fiche/.test(a)), ficheLiee.arrete, ficheLiee.refus.map((r) => r.startsWith('1 fiche(s) d\'analyse de la recette liée(s)')),
    ], [false, ['1 fiche(s) d\'analyse créée(s) sur la recette : non copiées, les fiches vivent en production'], true, [true]])

    const simulation = await copierVersProduction(source, cible, { appliquer: false, stockages })
    verifier('Copie, simulation : contrôles au vert, chaque fichier lu et vérifié, rien n\'est écrit ni rangé', [
      simulation.applique, simulation.arrete, simulation.refus, simulation.controles.filter((c) => !c.ok), await compter(), [simulation.fichiers.documents, simulation.fichiers.verifies, simulation.fichiers.ranges], production.etat.deposes,
    ], [false, false, [], [], 0, [3, 3, 0], 0])

    // Ce que la copie laisse de côté se dit : catalogue des villes, fonctions des comptes, corbeille périmée
    await src`insert into public.villes (nom, slug) values ('Ville du banc', 'ville-du-banc')`
    await src`update public.villes set prix_m2_min = 1234 where slug = 'reims'`
    await src`update public.users set fonctions = '{charge,travaux}' where id = ${COMPTES.florian}::uuid`
    await src.begin(async (tx) => { await tx`set local capsul.reprise = 'on'`; await tx`update public.documents set supprime_le = now() - interval '31 days' where id = ${DOC(3)}::uuid` })
    const ecarts = await copierVersProduction(source, cible, { appliquer: false, stockages })
    await src`delete from public.villes where slug = 'ville-du-banc'`
    await src`update public.villes set prix_m2_min = null where slug = 'reims'`
    await src`update public.users set fonctions = '{charge}' where id = ${COMPTES.florian}::uuid`
    await src.begin(async (tx) => { await tx`set local capsul.reprise = 'on'`; await tx`update public.documents set supprime_le = ${CORBEILLE} where id = ${DOC(3)}::uuid` })
    verifier('Copie : ville ajoutée ou changée sur la recette, fonction différente, corbeille de plus de 30 jours : annoncées, sans arrêter', [ecarts.arrete, ecarts.avertissements.filter((a) => !/jamais terminé|mail\(s\)/.test(a))], [false, [
      '1 document(s) à la corbeille depuis plus de 30 jours : non copiés', 'Fonction différente en production, qui fait foi : florian TEST (charge ; sur la recette : charge, travaux)',
      'Ville(s) ajoutée(s) sur la recette, à créer en production si elles servent : ville-du-banc', 'Ville(s) dont les chiffres ou les textes diffèrent de ceux de la production, qui restent : reims']])

    // Fichier manquant, puis abîmé, sur la recette : refus, aucune ligne
    const chemin = (n: number) => `${DOC(n)}/document.pdf`
    recette.fichiers.delete(chemin(2))
    const manque = await copierVersProduction(source, cible, { appliquer: true, stockages })
    recette.fichiers.set(chemin(2), contenus[1])
    recette.fichiers.set(chemin(1), Buffer.from('%PDF-1.4 document X'))
    const abime = await copierVersProduction(source, cible, { appliquer: true, stockages })
    recette.fichiers.set(chemin(1), contenus[0])
    const enDefaut = (b: typeof manque) => [b.applique, b.arrete, b.refus.length, b.refus[0]?.startsWith('1 document(s) dont le fichier manque ou a changé sur la recette'), b.documentsEnDefaut.map((d) => [d.id, d.nom, d.client !== '' && d.operation !== '', d.motif])]
    verifier('Copie refusée si un fichier de la recette manque ou n\'est plus celui de sa ligne : le bilan dit lequel', [enDefaut(manque), enDefaut(abime), await compter()],
      [[false, true, 1, true, [[DOC(2), 'Document 2.pdf', true, 'absent']]], [false, true, 1, true, [[DOC(1), 'Document 1.pdf', true, 'différent']]], 0])
    recette.fichiers.delete(chemin(3))
    const corbeille = await copierVersProduction(source, cible, { appliquer: false, stockages })
    recette.fichiers.set(chemin(3), contenus[2])
    verifier('Un fichier manquant à la corbeille n\'arrête pas la copie : le document est laissé de côté, et compté', [
      corbeille.arrete, corbeille.refus, corbeille.controles.filter((c) => !c.ok), corbeille.documentsEnDefaut, corbeille.avertissements.filter((a) => /corbeille/.test(a)),
    ], [false, [], [], [], ['1 document(s) à la corbeille dont le fichier manque : non copiés']])

    // Quelqu'un écrit sur la recette pendant que les fichiers se copient
    let ecrit = false
    const bouge = await copierVersProduction(source, cible, { appliquer: true, stockages: { ...stockages, recette: { ...recette.stockage, lire: async (c) => {
      if (!ecrit) { ecrit = true; await src`update public.clients set notes = 'Pendant la copie' where id = ${op21.client_id}::uuid` }
      return recette.stockage.lire(c)
    } } } })
    verifier('Copie refusée si la recette a changé pendant la copie des fichiers', [bouge.applique, bouge.refus, await compter()], [false, ['La recette a changé pendant la copie : la figer, puis relancer'], 0])

    // … ou à la toute dernière étape, pendant que les lignes s'écrivent en production
    await dst`create or replace function public.lenteur() returns trigger language plpgsql as $$ begin perform pg_sleep(0.6); return null; end $$`
    await dst`create or replace trigger z_lenteur after insert on public.partenaires for each statement execute function public.lenteur()`
    let fini = false
    const tardive = copierVersProduction(source, cible, { appliquer: true, stockages }).finally(() => { fini = true })
    for (let passages = 0, dort = false; !fini;) {   // le premier passage est l'essai annulé, le second l'écriture
      const enCours = (await dst<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where application_name = 'reprise-copie-ecriture' and wait_event = 'PgSleep'`)[0].n > 0
      if (enCours && !dort && ++passages === 2) await src`update public.clients set notes = 'À la dernière seconde' where id = ${op21.client_id}::uuid`
      dort = enCours
      await new Promise((r) => setTimeout(r, 40))
    }
    const derniere = await tardive
    await dst`drop trigger z_lenteur on public.partenaires`
    await dst`drop function public.lenteur()`
    verifier('Copie refusée si la recette change pendant l\'écriture des lignes, jusqu\'à la dernière seconde', [derniere.applique, derniere.arrete, derniere.refus, await compter()], [false, true, ['La recette a changé pendant la copie : la figer, puis relancer'], 0])

    // Une copie coupée net garde sa transaction ouverte sur le serveur : la suivante le dit, au lieu d'une erreur obscure
    const fantome = postgres(cible, { max: 1, onnotice: () => {} })
    let occupee = ''
    await fantome.begin(async (tx) => {
      await tx`set local capsul.reprise = 'on'`
      await tx`insert into public.clients (id, nom, origine, notion_id) values (${op21.client_id}::uuid, 'Fantôme', 'inconnue', ${PAGE(99)})`
      try { await copierVersProduction(source, cible, { appliquer: true, stockages }) } catch (e) { occupee = (e as Error).message }
      throw new Error('annulé')
    }).catch(() => {})
    await fantome.end({ timeout: 5 })
    verifier('Copie lancée pendant qu\'une autre, coupée, tient encore la base : dit quoi faire', [occupee.startsWith('La base est occupée, sans doute par un passage coupé'), await compter()], [true, 0])

    // Une production qui a déjà un client à elle
    await dst.begin(async (tx) => { await tx`set local capsul.reprise = 'on'`; await tx`insert into public.clients (id, nom, origine, notion_id) values (${PAGE(98)}::uuid, 'Déjà là', 'inconnue', ${PAGE(98)}::uuid)` })
    const pasVide = await copierVersProduction(source, cible, { appliquer: true, stockages })
    await dst.begin(async (tx) => { await tx`set local capsul.reprise = 'on'`; await tx`delete from public.activites`; await tx`delete from public.clients` })
    verifier('Copie refusée sur une production qui n\'est pas vide', [pasVide.applique, pasVide.refus.some((r) => r.startsWith('public.clients n\'est pas vide en production (1 ligne(s))'))], [false, true])

    const deposes = production.etat.deposes
    let photo: PhotoCopie = { projet: 'banc', faite_le: '2026-12-29T18:00:00Z', lignes: {} as PhotoCopie['lignes'] }
    const copie = await copierVersProduction(source, cible, { appliquer: true, stockages, garder: (l) => { photo = { ...photo, lignes: l } } })
    verifier('Copie : les fiches d\'analyse à l\'adresse d\'une opération ouverte sont proposées, jamais reliées', [
      copie.fichesProposees.filter((f) => f.operation === ouverte.adresse).map((f) => [f.auteur, f.fiche, f.creee, f.client]), copie.fichesProposees.some((f) => f.fiche === 'Autre fiche'),
      (await dst`select count(*)::int as n from public.projects where client_id is not null`)[0].n,
    ], [[['florian TEST', 'Fiche du banc', '2026-11-02', ouverte.nom]], false, 0])
    verifier('Copie relancée : les fichiers déjà rangés ne repartent pas', [production.etat.deposes - deposes, copie.fichiers.dejaLa, copie.fichiers.ranges, copie.fichiers.verifies], [0, 3, 0, 3])
    const n = async (sql: postgres.Sql, t: string) => Number((await sql.unsafe(`select count(*)::int as n from ${t}`))[0].n)
    const lignes: [number, number][] = []
    for (const t of ['public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes', 'public.operations', 'public.operation_membres', 'public.operation_partenaires', 'public.activites', 'reprise.notion_brut', 'reprise.correspondances', 'reprise.anomalies', 'public.modeles_taches', 'public.taches']) {
      lignes.push([await n(src, t) - (t === 'public.activites' ? 3 : 0), await n(dst, t)])   // sauf ce que le mail simulé a laissé
    }
    const o21 = (await dst`select charge_id::text, ville_id::text, (select string_agg(m.user_id::text || ':' || m.role, ',' order by m.role) from public.operation_membres m where m.operation_id = o.id) as membres from public.operations o where o.id = ${op21.id}::uuid`)[0]
    const commentaire = (await dst`select contenu, mentions::text[] as mentions, auteur_id::text from public.activites where type = 'commentaire' and contenu like 'Voir avec%'`)[0]
    const etape = (await dst`select auteur_id::text, id::text from public.activites where evenement = 'etape' order by id limit 1`)[0]
    const etapeSource = (await src`select id::text from public.activites where evenement = 'etape' order by id limit 1`)[0]
    const corr = (await dst<{ empreinte: string; valeurs: Record<string, unknown> }[]>`select empreinte, valeurs from reprise.correspondances where table_cible = 'operations' and page_id = ${PAGE(21)}`)[0]
    const villes = (await dst`select count(*)::int as n from public.client_villes cv join public.villes v on v.id = cv.ville_id`)[0].n
    const [nouvelle] = await dst`insert into public.activites (client_id, type, evenement, donnees) values (${op21.client_id}::uuid, 'evenement', 'client_cree', '{}') returning id`
    const maxSource = Number((await dst`select max(id)::int as m from public.activites where id <> ${nouvelle.id}`)[0].m)
    await dst`delete from public.activites where id = ${nouvelle.id}`
    verifier('Copie : lignes identiques, comptes et villes de la production partout, fil et valeurs importées remplacés, empreintes recalculées', [
      copie.applique, copie.arrete, copie.controles.filter((c) => !c.ok), lignes.every(([a, b]) => a === b),
      [o21.charge_id, o21.ville_id, o21.membres], [commentaire.contenu, commentaire.mentions, commentaire.auteur_id], [etape.auteur_id, etape.id === etapeSource.id],
      [corr.valeurs.charge_id, corr.valeurs.ville_id, (corr.valeurs.intervenants as string[]).every((i) => i.startsWith('c')), sha256(canonique(corr.valeurs)) === corr.empreinte],
      villes === lignes[3][1], Number(nouvelle.id) > maxSource, copie.comptes.length > 0, copie.avertissements,
    ], [true, false, [], true,
      [idCible(COMPTES.florian), villeCible.get('reims'), `${idCible(COMPTES.florian)}:charge,${idCible(COMPTE_ENZO)}:deco,${idCible(COMPTES.jules)}:suivi`],
      [`Voir avec <@${idCible(COMPTES.jules)}> demain`, [idCible(COMPTES.jules)], idCible(COMPTES.florian)], [idCible(COMPTES.florian), true],
      [idCible(COMPTES.florian), villeCible.get('reims'), true, true], true, true, true,
      ['1 mail(s) de la recette, simulés : non copiés, ni leurs événements, ni les fiches parties avec eux', '1 envoi(s) de document jamais terminé(s) sur la recette : non copiés']])
    const docs = await dst<{ d: string }[]>`
      select concat_ws(' | ', d.nom, d.categorie, d.confidentiel, d.statut, a.full_name, s.full_name, d.supprime_le::date, d.created_at::date = '2025-05-05', d.sha256 = any(${contenus.map(empreinteFichier)}), d.operation_id = ${op21.id}::uuid) as d
        from public.documents d left join public.users a on a.id = d.ajoute_par left join public.users s on s.id = d.supprime_par order by d.nom`
    verifier('Copie : documents avec leur auteur, leur corbeille et leur date ; empreinte complétée ; ni l\'envoi inachevé, ni rien du mail simulé', [
      docs.map((l) => l.d), [1, 2, 3].every((i) => production.fichiers.get(chemin(i))?.equals(contenus[i - 1])), production.fichiers.size,
      (await dst`select ((select count(*) from public.emails) + (select count(*) from public.activites where evenement in ('email_envoye', 'document_supprime')))::int as n`)[0].n,
    ], [['Document 1.pdf | devis | f | disponible | t | t | t', 'Document 2.pdf | financement | t | disponible | florian TEST | f | t | t', `Document 3.pdf | devis | f | disponible | florian TEST | jules TEST | ${CORBEILLE.slice(0, 10)} | f | t | t`], true, 3, 0])

    verifier('Copie : modèle de mail et signature gardés par leur auteur, sous son compte de production', [
      ...await dst`select user_id::text, base, objet, corps from public.modeles_mails`, ...await dst`select user_id::text, type_mime, contenu, largeur, hauteur from public.signatures_mails`,
    ], [
      { user_id: idCible(COMPTES.florian), base: 'proposition', objet: 'Un bien pour vous', corps: 'Bonjour [prénoms],' },
      { user_id: idCible(COMPTES.florian), type_mime: 'image/png', contenu: SIGNATURE, largeur: 320, hauteur: 90 },
    ])

    const taches = await dst<{ t: string }[]>`
      select concat_ws(' | ', t.titre, t.statut, u.full_name, f.full_name, a.contenu is not null, m.echeance_jours) as t
        from public.taches t left join public.users u on u.id = t.assigne_id left join public.users f on f.id = t.traitee_par
        left join public.activites a on a.id = t.activite_source_id left join public.modeles_taches m on m.id = t.modele_id order by t.titre`
    const titre24 = (await src`select titre from public.modeles_taches where ordre = 24`)[0].titre
    verifier('Copie : tâches avec leur responsable, leur état et leur commentaire ; le modèle changé sur la recette est repris', taches.map((l) => l.t),
      ['À attribuer | a_faire | f', `${titre24} | faite | florian TEST | florian TEST | f | 5`, 'Voir demain | a_faire | jules TEST | t'])

    const encore = await copierVersProduction(source, cible, { appliquer: true, stockages })
    verifier('Copie relancée après avoir abouti : dit qu\'elle est déjà faite, rien n\'est écrit deux fois', [encore.applique, encore.refus, lignes[1][1] === await n(dst, 'public.clients')],
      [false, ['La copie est déjà faite : tous les clients et toutes les opérations de la recette sont en production. Rien à relancer'], true])

    // Défaire la copie (vérification du soir ratée) : simulation, retrait, nouvelle copie ; refusé dès que l'équipe s'en est servie
    const dehors = async () => (await dst<{ n: string }[]>`
      select concat_ws(',', (select count(*) from public.users), (select count(*) from public.villes), (select count(*) from public.projects), (select count(*) from public.modeles_taches)) as n`)[0].n
    const suivi = async () => (await dst<{ n: number }[]>`
      select ((select count(*) from public.clients) + (select count(*) from public.operations) + (select count(*) from public.partenaires) + (select count(*) from public.activites) + (select count(*) from public.documents)
            + (select count(*) from public.taches) + (select count(*) from public.modeles_mails) + (select count(*) from public.signatures_mails) + (select count(*) from public.notifications) + (select count(*) from reprise.notion_brut) + (select count(*) from reprise.correspondances) + (select count(*) from reprise.anomalies))::int as n`)[0].n
    await dst`select private.notifier(array[${idCible(COMPTES.florian)}::uuid], 'taches_du_jour', null, null, null, null, '{"nb":1,"retard":1,"jour":"2026-12-29"}'::jsonb, '/aujourdhui', 'resume', 'taches_du_jour:essai')`
    const [horsSuivi, plein] = [await dehors(), await suivi()]
    const essaiRetrait = await retirerCopie(cible, { photo, stockage: production.stockage, appliquer: false })
    const apresEssai = await suivi()
    const retraitCopie = await retirerCopie(cible, { photo, stockage: production.stockage, appliquer: true })
    verifier('Copie défaite : simulation d\'abord ; puis plus rien du suivi ni de ses fichiers, comptes, villes, fiches et modèles intacts', [
      essaiRetrait.applique, essaiRetrait.refus, apresEssai === plein, retraitCopie.applique, retraitCopie.lignes.clients === lignes[1][1], retraitCopie.rappels, retraitCopie.fichiers, await suivi(), await dehors() === horsSuivi, production.fichiers.size,
    ], [false, [], true, true, true, 1, 3, 0, true, 0])
    const vide = await retirerCopie(cible, { photo, stockage: production.stockage, appliquer: true })
    verifier('… relancée, elle ne trouve rien à retirer', [vide.applique, vide.refus, Object.values(vide.lignes).every((x) => x === 0)], [false, [], true])
    const nouvelle2 = await copierVersProduction(source, cible, { appliquer: true, stockages, garder: (l) => { photo = { ...photo, lignes: l } } })
    await dst`update public.clients set notes = 'Saisi le lundi' where id = ${op21.client_id}::uuid`
    const servie = await retirerCopie(cible, { photo, stockage: production.stockage, appliquer: true })
    verifier('Copie refaite, puis utilisée : plus rien ne se retire', [nouvelle2.applique, nouvelle2.fichiers.ranges, servie.applique, servie.refus, production.fichiers.size],
      [true, 3, false, ['clients : 1 ligne(s) ajoutée(s) ou modifiée(s) en production depuis la copie, 1 modifiée(s) ou supprimée(s)'], 3])
  } finally {
    await src.end({ timeout: 5 })
    await dst.end({ timeout: 5 })
  }
}

async function principal() {
  await testsClient()
  await testsPages()
  testsDecisions()
  testsInventaire()
  testsRegles()
  testsRapprochement()
  testsImport()
  testsOperationsRegles()
  testsFusion()
  const url = process.env.REPRISE_PG_TEST
  if (url) {
    await testsBase(url)
    await testsImportBase(url)
    await testsFusionBase(url)
    await testsImportOperationsBase(url)
    const cible = process.env.REPRISE_PG_TEST_CIBLE
    if (cible) await testsCopieBase(url, cible)
    else console.log('REPRISE_PG_TEST_CIBLE absente : copie vers la production non essayée (voir l\'en-tête).')
  }
  else console.log('REPRISE_PG_TEST absente : enregistrement en base non essayé (voir l\'en-tête).')
  if (echecs > 0) {
    console.error(`\n${echecs} échec(s) sur ${verifications} vérifications`)
    process.exit(1)
  }
  console.log(`✅ Scripts de reprise Notion : ${verifications} vérifications, 0 échec${url ? ' (enregistrement en base compris)' : ''}`)
}

principal().catch((e) => {
  console.error(e)
  process.exit(1)
})
