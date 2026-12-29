// Sauvegarde des documents de Studio, une fois par mois (spécification v2, section 12) : les sauvegardes quotidiennes de
// Supabase ne contiennent pas les fichiers. À lancer par un admin, vers un dossier réservé aux admins (il contient les pièces
// confidentielles et les noms des clients), par exemple un dossier SharePoint synchronisé sur l'ordinateur.
//
//   npx tsx scripts/sauvegarder-documents.ts <dossier>              copie ce qui est nouveau depuis la dernière fois
//   npx tsx scripts/sauvegarder-documents.ts <dossier> --verifier   relit aussi toute la sauvegarde et la compare
//   options : --recette                 la base de recette au lieu de la production (essai)
//             --confirmer-retraits      accepte le retrait de nombreux fichiers (voir plus bas)
//
// La clé secrète est demandée au lancement (Supabase, projet capsul-studio, Settings, API Keys, « secret ») : collée au
// clavier, jamais affichée, jamais enregistrée. Rien n'est modifié dans Studio.
//
// Dans le dossier : documents/<identifiant>/<fichier>, exactement comme au stockage de Studio (un fichier perdu se remet au
// même chemin), et index.csv, qui dit à quel client et à quelle opération appartient chacun (s'ouvre dans Excel).
// À chaque passage, chaque fichier déjà sauvegardé est cherché au stockage de Studio : s'il y manque, c'est dit.
// Un document effacé pour de bon dans Studio quitte aussi la sauvegarde (données personnelles), et l'écran le nomme ; au-delà de
// 20 d'un coup, ou si la sauvegarde a perdu son index, rien n'est retiré sans --confirmer-retraits.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { MOTS_CATEGORIE, tailleFichier, type CategorieDocument } from '../lib/data/documents'
import { RACINE } from './reprise-notion/commun'
import { PROJETS } from './reprise-notion/importer'
import { clefSuspecte, empreinteFichier, enParallele, stockageSupabase, type Stockage } from './stockage'

export interface DocumentASauver {
  id: string
  storage_path: string
  nom: string
  categorie: CategorieDocument
  taille_octets: number | null
  sha256: string | null
  confidentiel: boolean
  created_at: string
  supprime_le: string | null
  client: string
  operation: string
}

export interface BilanSauvegarde { documents: number; octets: number; nouveaux: number; retires: number; relus: number; problemes: string[]; aConfirmer: number; noms: string[] }

/** index.json : la base sauvegardée, et ce que chaque dossier contient. */
interface Index { projet: string; fichiers: Record<string, { sha256: string; client: string; operation: string; nom: string }> }

const CHEMIN = /^[0-9a-f-]{36}\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/
const RETRAITS_LIBRES = 20
/** Fichiers illisibles d'affilée au bout desquels c'est le service qui est en panne, pas eux. */
const PANNES_D_AFFILEE = 10

/** Écrit un fichier d'un coup : coupé en route, l'ancien reste entier. */
function ecrireDUnCoup(fichier: string, contenu: string | Buffer) {
  writeFileSync(`${fichier}.part`, contenu)
  renameSync(`${fichier}.part`, fichier)
}

/** Index de la dernière fois ; illisible, il est refait (les fichiers sans empreinte en base sont seulement relus). */
function lireIndex(fichier: string): Index | null {
  try { return existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) as Index : null } catch { return null }
}
const csv = (cellules: string[]) => cellules.map((x) => (/[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(';')

/** Met le dossier à l'heure de la liste : copie, vérifie, retire, écrit l'index. `projet` : la base sauvegardée. */
export async function sauvegarder({ documents, stockage, dossier, projet, verifier = false, confirmerRetraits = false, journal = () => {} }: {
  documents: DocumentASauver[]; stockage: Stockage; dossier: string; projet: string; verifier?: boolean; confirmerRetraits?: boolean; journal?: (m: string) => void
}): Promise<BilanSauvegarde> {
  const racine = join(dossier, 'documents')
  const fichierIndex = join(dossier, 'index.json')
  const index = lireIndex(fichierIndex)
  if (index && index.projet !== projet) throw new Error(`Ce dossier est la sauvegarde de la base « ${index.projet} » : en choisir un autre pour « ${projet} ». Rien n'est changé.`)
  mkdirSync(racine, { recursive: true })
  // Empreintes de la dernière fois : un document ajouté depuis l'application n'en a pas en base
  const connues = index?.fichiers ?? {}
  const b: BilanSauvegarde = { documents: documents.length, octets: 0, nouveaux: 0, retires: 0, relus: 0, problemes: [], aConfirmer: 0, noms: [] }
  const fichiers: Index['fichiers'] = {}
  const noter = (d: DocumentASauver, sha256: string) => { fichiers[d.id] = { sha256, client: d.client, operation: d.operation, nom: d.nom } }

  const sauver = async (d: DocumentASauver) => {
    if (!CHEMIN.test(d.storage_path)) { b.problemes.push(`${d.id} : chemin inattendu`); return }
    const fichier = join(racine, d.storage_path)
    const attendue = d.sha256 ?? connues[d.id]?.sha256 ?? null
    const present = existsSync(fichier) && (d.taille_octets === null || statSync(fichier).size === d.taille_octets)
    if (present && attendue && (!verifier || empreinteFichier(readFileSync(fichier)) === attendue)) {
      if (verifier) b.relus++
      noter(d, attendue)
      b.octets += statSync(fichier).size
      if (!await stockage.existe(d.storage_path)) b.problemes.push(`${d.id} : fichier absent du stockage de Studio, gardé dans la sauvegarde (à remettre au même chemin)`)
      return
    }
    const octets = await stockage.lire(d.storage_path)
    if (!octets) { b.problemes.push(`${d.id} : fichier absent du stockage de Studio${existsSync(fichier) ? ', une copie abîmée ou d\'une autre taille reste dans la sauvegarde' : ''}`); return }
    const sha = empreinteFichier(octets)
    if ((d.sha256 && d.sha256 !== sha) || (d.taille_octets !== null && octets.length !== d.taille_octets)) { b.problemes.push(`${d.id} : fichier du stockage différent de son empreinte ou de sa taille, non copié`); return }
    mkdirSync(dirname(fichier), { recursive: true })
    ecrireDUnCoup(fichier, octets)
    noter(d, sha)
    b.octets += octets.length
    if (++b.nouveaux % 50 === 0) journal(`${b.nouveaux} fichiers copiés`)
  }
  // Un fichier que le service ne rend pas n'empêche pas de sauvegarder les autres
  let pannes = 0
  await enParallele(documents, 6, async (d) => {
    try { await sauver(d); pannes = 0 } catch (e) {
      if (++pannes >= PANNES_D_AFFILEE) throw e
      const { message } = e as Error
      b.problemes.push(message.includes(d.id) ? message : `${d.id} : ${message}`)
      if (connues[d.id]) fichiers[d.id] = connues[d.id]
    }
  })

  // Ce que Studio a effacé pour de bon
  const gardes = new Set(documents.map((d) => d.id))
  const partis = readdirSync(racine).filter((id) => /^[0-9a-f-]{36}$/.test(id) && !gardes.has(id))
  b.noms = partis.map((id) => (connues[id] ? [connues[id].client, connues[id].operation, connues[id].nom].filter(Boolean).join(', ') : id))
  if (!confirmerRetraits && (partis.length > RETRAITS_LIBRES || (partis.length && !index))) {
    b.aConfirmer = partis.length
    for (const id of partis) if (connues[id]) fichiers[id] = connues[id]
  } else for (const id of partis) { rmSync(join(racine, id), { recursive: true, force: true }); b.retires++ }

  const lignes = [...documents].sort((x, y) => x.client.localeCompare(y.client, 'fr') || x.operation.localeCompare(y.operation, 'fr') || x.nom.localeCompare(y.nom, 'fr'))
    .map((d) => [d.client, d.operation, MOTS_CATEGORIE[d.categorie].libelle, d.nom, d.created_at.slice(0, 10), d.confidentiel ? 'oui' : '', d.supprime_le ? 'oui' : '', d.storage_path])
  ecrireDUnCoup(join(dossier, 'index.csv'), `\ufeff${[['Client', 'Opération', 'Type', 'Document', 'Ajouté le', 'Confidentiel', 'À la corbeille', 'Fichier (dans documents/)'], ...lignes].map(csv).join('\n')}\n`)
  ecrireDUnCoup(fichierIndex, JSON.stringify({ projet, fichiers } satisfies Index))
  return b
}

/** Documents disponibles, corbeille comprise, avec le nom de leur client et l'adresse de leur opération. `reseau` : pour les tests. */
export async function listerPourSauvegarde(url: string, cle: string, reseau?: typeof fetch): Promise<DocumentASauver[]> {
  const base = createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, ...(reseau ? { global: { fetch: reseau } } : {}) })
  const tout = async <T>(table: string, colonnes: string): Promise<T[]> => {
    const l: T[] = []
    for (let i = 0; ; i += 1000) {
      const { data, error } = await base.from(table).select(colonnes).order('id').range(i, i + 999)
      if (error) throw new Error(`Lecture de ${table} refusée : ${error.message}`)
      l.push(...(data as T[]))
      if (data.length < 1000) return l
    }
  }
  const documents = await tout<DocumentASauver & { statut: string; client_id: string; operation_id: string | null }>('documents',
    'id, storage_path, nom, categorie, taille_octets, sha256, confidentiel, created_at, supprime_le, statut, client_id, operation_id')
  const clients = new Map((await tout<{ id: string; nom: string }>('clients', 'id, nom')).map((c) => [c.id, c.nom]))
  const operations = new Map((await tout<{ id: string; adresse: string }>('operations', 'id, adresse')).map((o) => [o.id, o.adresse]))
  return documents.filter((d) => d.statut === 'disponible')
    .map((d) => ({ ...d, client: clients.get(d.client_id) ?? '', operation: d.operation_id ? operations.get(d.operation_id) ?? '' : '' }))
}

// ─── Commande ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Lit une ligne au clavier sans l'afficher. */
function demanderSecret(question: string): Promise<string> {
  const { stdin, stdout } = process
  if (!stdin.isTTY) { console.error('À lancer dans un terminal : la clé se colle au clavier.'); process.exit(2) }
  return new Promise((resoudre) => {
    let saisie = ''
    stdout.write(question)
    stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    stdin.resume()
    const lire = (touches: string) => {
      for (const t of touches) {
        if (t === '\u0003') { stdin.setRawMode(false); stdout.write('\n'); process.exit(130) }
        if (t === '\r' || t === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', lire); stdout.write('\n'); resoudre(saisie.trim()); return }
        saisie = t === '\u007f' ? saisie.slice(0, -1) : saisie + t
      }
    }
    stdin.on('data', lire)
  })
}

async function principal() {
  const args = process.argv.slice(2)
  const connues = ['--verifier', '--recette', '--confirmer-retraits']
  const inconnues = args.filter((a) => a.startsWith('--') && !connues.includes(a))
  const dossiers = args.filter((a) => !a.startsWith('--'))
  if (inconnues.length || dossiers.length !== 1) { console.error(`Préciser un dossier, et lui seul${inconnues.length ? ` ; option inconnue : ${inconnues.join(' ')}` : ''} (voir l'en-tête du script)`); process.exit(2) }
  const [dossier] = dossiers
  if (!existsSync(dossier)) { console.error(`Dossier introuvable : ${dossier}`); process.exit(2) }
  if (`${realpathSync(dossier)}${sep}`.startsWith(`${realpathSync(RACINE)}${sep}`)) { console.error('Ce dossier est dans celui du projet : des documents de clients n\'ont rien à y faire. Choisir un dossier réservé aux admins.'); process.exit(2) }
  const projet = args.includes('--recette') ? 'recette' : 'production'
  const url = `https://${PROJETS[projet]}.supabase.co`
  const cle = await demanderSecret(`Clé secrète Supabase (${projet}), collée puis Entrée : `)
  const souci = clefSuspecte(cle, PROJETS[projet])
  if (souci) { console.error(`Clé refusée : ${souci}. Rien n'est fait.`); process.exit(2) }

  const stockage = stockageSupabase(url, cle)
  await stockage.verifier()
  const documents = await listerPourSauvegarde(url, cle)
  console.log(`${documents.length} documents dans Studio (${projet}).`)
  const b = await sauvegarder({
    documents, stockage, dossier, projet, verifier: args.includes('--verifier'), confirmerRetraits: args.includes('--confirmer-retraits'), journal: (m) => console.log(`  ${m}`),
  })
  const etat = b.problemes.length ? `Sauvegarde incomplète, ${b.problemes.length} document(s) à vérifier` : 'Sauvegarde à jour'
  console.log(`${etat} : ${b.nouveaux} nouveau(x), ${b.retires} retiré(s), ${tailleFichier(b.octets)} en tout${b.relus ? `, ${b.relus} relu(s) et conforme(s)` : ''}.`)
  if (b.aConfirmer) console.log(`${b.aConfirmer} document(s) de la sauvegarde ne sont plus dans Studio. C'est beaucoup, ou la sauvegarde a perdu son index : rien n'est retiré. Vérifier dans Studio, puis relancer avec --confirmer-retraits.`)
  for (const n of b.noms) console.log(`  ${b.aConfirmer ? 'à confirmer' : 'retiré'} : ${n}`)
  for (const p of b.problemes) console.log(`À vérifier : ${p}`)
  if (b.problemes.length || b.aConfirmer) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
