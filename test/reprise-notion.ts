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
import postgres from 'postgres'
import { COLONNES } from '../scripts/reprise-notion/bases'
import { enregistrerLecture } from '../scripts/reprise-notion/base-postgres'
import { inventorier, enMarkdown, statistique } from '../scripts/reprise-notion/inventaire'
import { clientNotion, ErreurNotion, VERSION_NOTION, type ClientNotion, type ObjetNotion } from '../scripts/reprise-notion/notion'
import { comparerSchema, lirePage, type PageLue } from '../scripts/reprise-notion/pages'
import { adressesDuChamp, cleDeNom, comparerNoms, ecartDeLettres, personnesDuNom, repartirAdresses, similariteTrigrammes } from '../scripts/reprise-notion/regles'
import { lireDecisions, rapprocher, type PageSource } from '../scripts/reprise-notion/rapprochement'
import { bilan, decisionsARemplir, enMarkdown as rapportRapprochement } from '../scripts/reprise-notion/rapprocher'

let echecs = 0
let verifications = 0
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

async function principal() {
  await testsClient()
  await testsPages()
  testsInventaire()
  testsRegles()
  testsRapprochement()
  const url = process.env.REPRISE_PG_TEST
  if (url) await testsBase(url)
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
