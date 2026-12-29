// Outils partagés des scripts de reprise : dossiers, variables d'environnement, empreintes, fichiers JSONL.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** Racine du dépôt (les scripts se lancent depuis la racine, avec npx tsx). */
export const RACINE = resolve(__dirname, '..', '..')

/**
 * Données lues dans Notion : jamais dans le dépôt (noms, mails et téléphones de clients). Le dossier est ignoré
 * par git (.gitignore) ; Alvin le garde sur son poste ou dans SharePoint.
 */
export const DONNEES = join(RACINE, 'scripts', 'reprise-notion', 'donnees')
export const LECTURES = join(DONNEES, 'lectures')

/** Charge .env.local (secrets de la reprise), sans écraser une variable déjà posée. */
export function chargerEnv(): void {
  const fichier = join(RACINE, '.env.local')
  if (existsSync(fichier)) process.loadEnvFile(fichier)
}

/** Variable obligatoire, ou arrêt avec un message qui dit quoi faire. */
export function variable(nom: string, aide: string): string {
  const valeur = process.env[nom]?.trim()
  if (!valeur) {
    console.error(`Variable ${nom} absente : ${aide}`)
    process.exit(2)
  }
  return valeur
}

/**
 * Ce qui empêche une connexion Postgres de servir au projet Supabase `reference`, ou null. Le mot de passe est dedans :
 * elle n'est jamais répétée.
 */
export function connexionSuspecte(url: string, reference: string): string | null {
  if (/\[YOUR-PASSWORD\]/i.test(url)) return 'le mot de passe de la base n\'est pas rempli ([YOUR-PASSWORD])'
  let u: URL
  try { u = new URL(url) } catch { return 'adresse illisible : un caractère spécial du mot de passe est sans doute à encoder (@ devient %40, # %23, / %2F, ? %3F, % %25)' }
  if (!/^postgres(ql)?:$/.test(u.protocol)) return 'ce n\'est pas une adresse Postgres (postgresql://…)'
  if (!`${u.username}@${u.hostname}`.includes(reference)) return `elle ne vise pas le projet ${reference}`
  // En mode transaction, chaque requête peut changer de connexion : les requêtes préparées s'y perdent
  if (u.port === '6543') return 'c\'est la connexion « Transaction pooler » : prendre « Direct connection » ou « Session pooler » (port 5432)'
  return null
}

/**
 * Transaction d'un script qui écrit : elle voit la base telle qu'elle était à son début, sans ce que l'équipe y fait pendant
 * ce temps (les contrôles ne comptent alors que ce que le script a écrit), et une ligne modifiée des deux côtés annule tout.
 */
export const INSTANTANE = 'isolation level repeatable read'
/**
 * Coupée net (réseau, ordinateur en veille), une écriture laisse sa transaction ouverte sur le serveur, avec ses verrous :
 * elle s'y éteint au bout de 30 secondes sans nouvelle. À poser en tête (idle_in_transaction_session_timeout).
 */
export const OUVERTE_AU_PLUS = '30s'
/** Erreurs de la base dont le remède est de relancer, dites clairement. */
export function erreurDeBase(e: unknown): unknown {
  const code = (e as { code?: string })?.code
  if (code === '55P03') return new Error('La base est occupée, sans doute par un passage coupé à l\'instant. Rien n\'est écrit : attendre une minute, puis relancer.')
  if (code === '40001') return new Error('Quelqu\'un a modifié la même ligne dans Studio pendant ce passage. Rien n\'est écrit : relancer.')
  return e
}

/** JSON aux clés triées, à toutes les profondeurs : même valeur, même texte. */
export function canonique(valeur: unknown): string {
  return JSON.stringify(trier(valeur))
}

function trier(valeur: unknown): unknown {
  if (Array.isArray(valeur)) return valeur.map(trier)
  if (valeur && typeof valeur === 'object') {
    return Object.fromEntries(Object.keys(valeur as object).sort().map((cle) => [cle, trier((valeur as Record<string, unknown>)[cle])]))
  }
  return valeur
}

export function sha256(texte: string): string {
  return createHash('sha256').update(texte, 'utf8').digest('hex')
}

/** Horodatage de dossier : 20261205-143012 (heure de Paris). */
export function horodatage(date = new Date()): string {
  const parties = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(date)
  const p = (type: string) => parties.find((x) => x.type === type)?.value ?? '00'
  return `${p('year')}${p('month')}${p('day')}-${p('hour')}${p('minute')}${p('second')}`
}

export function ecrireJsonl(fichier: string, lignes: unknown[]): void {
  writeFileSync(fichier, lignes.map((l) => JSON.stringify(l)).join('\n') + (lignes.length ? '\n' : ''), 'utf8')
}

export function lireJsonl<T>(fichier: string): T[] {
  return readFileSync(fichier, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as T)
}

export function ecrireJson(fichier: string, valeur: unknown): void {
  writeFileSync(fichier, JSON.stringify(valeur, null, 2) + '\n', 'utf8')
}

export function lireJson<T>(fichier: string): T {
  return JSON.parse(readFileSync(fichier, 'utf8')) as T
}

export function creerDossier(dossier: string): string {
  mkdirSync(dossier, { recursive: true })
  return dossier
}

/** Dossier de la lecture la plus récente, ou null. */
export function derniereLecture(): string | null {
  if (!existsSync(LECTURES)) return null
  const dossiers = readdirSync(LECTURES).filter((d) => /^\d{8}-\d{6}$/.test(d)).sort()
  return dossiers.length ? join(LECTURES, dossiers[dossiers.length - 1]) : null
}

/**
 * decisions.csv d'une lecture : le sien, sinon celui de la lecture la plus récente qui en a un. Les décisions visent des
 * pages de Notion : elles valent d'une lecture à l'autre, et un import qui les oublierait déferait ce qui a été tranché.
 */
export function trouverDecisions(dossier: string, lectures: string = LECTURES): { fichier: string; autreLecture: string | null } | null {
  const sien = join(dossier, 'decisions.csv')
  if (existsSync(sien)) return { fichier: sien, autreLecture: null }
  const autre = (existsSync(lectures) ? readdirSync(lectures) : []).filter((d) => /^\d{8}-\d{6}$/.test(d) && existsSync(join(lectures, d, 'decisions.csv'))).sort().at(-1)
  return autre ? { fichier: join(lectures, autre, 'decisions.csv'), autreLecture: autre } : null
}
