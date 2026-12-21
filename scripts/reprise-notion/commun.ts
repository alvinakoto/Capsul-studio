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
