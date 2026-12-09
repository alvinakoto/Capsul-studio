// Inventaire des colonnes de chaque base (spécification v2, section 10) : type, remplissage, valeurs des
// sélections, sommes et bornes des montants, plages de dates, fichiers, mails et téléphones à corriger, et la
// destination de chaque colonne dans Studio ou le motif de son écart (bases.ts).
//
//   npx tsx scripts/reprise-notion/inventaire.ts                         dernière lecture
//   npx tsx scripts/reprise-notion/inventaire.ts <dossier de lecture>
//   npx tsx scripts/reprise-notion/inventaire.ts --public <fichier.md>   version versionnable en plus
//
// Écrit inventaire.md et inventaire.csv dans le dossier de la lecture (ignoré par git). La version --public ne
// contient aucune donnée de personne : ni nom ou valeur de client, ni nom de personne Notion (seulement leur
// nombre) ; seules les options des sélections (villes, étapes, types...) sont citées.
import { existsSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { telephoneE164 } from '../../lib/utils/telephone'
import { BASES, COLONNES, type CodeBase, type Colonne } from './bases'
import { derniereLecture, lireJson, lireJsonl, RACINE } from './commun'
import type { ObjetNotion } from './notion'
import { comparerSchema, texte, type PageLue } from './pages'
import { adressesDuChamp } from './regles'

type Valeur = Record<string, unknown> & { type: string }

export interface Statistique {
  colonne: string
  type: string
  remplies: number
  total: number
  colonneAttendue?: Colonne
  valeurs?: [string, number][]
  personnes?: [string, number][]
  nombre?: { somme: number; min: number; max: number; zeros: number }
  dates?: { min: string; max: string; avecHeure: number; plages: number }
  fichiers?: { total: number; heberges: number; externes: number }
  longueurMax?: number
  emailsInvalides?: number
  /** Champs mail à plusieurs adresses, découpées (section 10, décision du 9 décembre 2026). */
  emailsMultiples?: number
  telephonesNonNormalisables?: number
  relations?: number
}

export interface InventaireBase {
  code: CodeBase
  nom: string
  pages: number
  corbeille: number
  repere: number
  colonnes: Statistique[]
  ecarts: ReturnType<typeof comparerSchema>
}

function optionsDefinies(schema: ObjetNotion | undefined, colonne: string): string[] {
  const p = (schema?.properties as Record<string, Valeur> | undefined)?.[colonne]
  if (!p) return []
  const config = p[p.type] as { options?: { name: string }[] } | undefined
  return (config?.options ?? []).map((o) => o.name)
}

function ajouter(compte: Map<string, number>, cle: string) {
  compte.set(cle, (compte.get(cle) ?? 0) + 1)
}

/** Statistiques d'une colonne sur les pages hors corbeille. */
export function statistique(colonne: string, type: string, pages: PageLue[], schema?: ObjetNotion): Statistique {
  const stat: Statistique = { colonne, type, remplies: 0, total: pages.length }
  const valeurs = new Map<string, number>(optionsDefinies(schema, colonne).map((o) => [o, 0]))
  const personnes = new Map<string, number>()
  const nombres: number[] = []
  const dates: string[] = []
  let avecHeure = 0
  let plages = 0
  const fichiers = { total: 0, heberges: 0, externes: 0 }
  let longueurMax = 0
  let emailsInvalides = 0
  let emailsMultiples = 0
  let telephones = 0
  let relations = 0

  for (const page of pages) {
    const v = page.proprietes[colonne] as Valeur | undefined
    if (!v) continue
    let remplie = false
    switch (v.type) {
      case 'title':
      case 'rich_text': {
        const t = texte(v[v.type])
        if (t.trim()) { remplie = true; longueurMax = Math.max(longueurMax, t.length) }
        break
      }
      case 'number':
        if (typeof v.number === 'number') { remplie = true; nombres.push(v.number) }
        break
      case 'select':
      case 'status': {
        const nom = (v[v.type] as { name?: string } | null)?.name
        if (nom) { remplie = true; ajouter(valeurs, nom) }
        break
      }
      case 'multi_select': {
        const noms = ((v.multi_select as { name: string }[] | null) ?? []).map((o) => o.name)
        if (noms.length) { remplie = true; noms.forEach((n) => ajouter(valeurs, n)) }
        break
      }
      case 'date': {
        const d = v.date as { start?: string; end?: string | null } | null
        if (d?.start) {
          remplie = true
          dates.push(d.start.slice(0, 10))
          if (d.start.length > 10) avecHeure++
          if (d.end) plages++
        }
        break
      }
      case 'people': {
        const liste = (v.people as { id: string; name?: string }[] | null) ?? []
        if (liste.length) { remplie = true; liste.forEach((p) => ajouter(personnes, p.name || `personne ${p.id.slice(0, 8)}`)) }
        break
      }
      case 'files': {
        const liste = (v.files as { type: string }[] | null) ?? []
        if (liste.length) {
          remplie = true
          fichiers.total += liste.length
          fichiers.heberges += liste.filter((f) => f.type === 'file').length
          fichiers.externes += liste.filter((f) => f.type === 'external').length
        }
        break
      }
      case 'email': {
        const { adresses, invalides } = adressesDuChamp(typeof v.email === 'string' ? v.email : '')
        if (adresses.length || invalides.length) {
          remplie = true
          if (invalides.length) emailsInvalides++
          else if (adresses.length > 1) emailsMultiples++
        }
        break
      }
      case 'phone_number': {
        const t = typeof v.phone_number === 'string' ? v.phone_number.trim() : ''
        if (t) { remplie = true; if (!telephoneE164(t)) telephones++ }
        break
      }
      case 'relation': {
        const liste = (v.relation as unknown[] | null) ?? []
        if (liste.length) { remplie = true; relations += liste.length }
        break
      }
      case 'checkbox':
        remplie = v.checkbox === true
        break
      case 'formula': {
        const f = v.formula as Record<string, unknown> | null
        remplie = !!f && f[String(f.type)] !== null && f[String(f.type)] !== ''
        break
      }
      default:
        remplie = v[v.type] !== null && v[v.type] !== undefined
    }
    if (remplie) stat.remplies++
  }

  if (valeurs.size) stat.valeurs = [...valeurs.entries()]
  if (personnes.size) stat.personnes = [...personnes.entries()].sort((a, b) => b[1] - a[1])
  if (nombres.length) {
    stat.nombre = {
      somme: nombres.reduce((s, n) => s + n, 0),
      min: Math.min(...nombres),
      max: Math.max(...nombres),
      zeros: nombres.filter((n) => n === 0).length,
    }
  }
  if (dates.length) {
    dates.sort()
    stat.dates = { min: dates[0], max: dates[dates.length - 1], avecHeure, plages }
  }
  if (fichiers.total) stat.fichiers = fichiers
  if (longueurMax) stat.longueurMax = longueurMax
  if (type === 'email') { stat.emailsInvalides = emailsInvalides; stat.emailsMultiples = emailsMultiples }
  if (type === 'phone_number') stat.telephonesNonNormalisables = telephones
  if (relations) stat.relations = relations
  return stat
}

export function inventorier(pages: PageLue[], schemas: Record<string, ObjetNotion>): InventaireBase[] {
  return BASES.filter((b) => schemas[b.code] || pages.some((p) => p.base === b.code)).map((b) => {
    const toutes = pages.filter((p) => p.base === b.code)
    const actives = toutes.filter((p) => !p.dans_corbeille)
    const schema = schemas[b.code]
    const proprietes = (schema?.properties ?? {}) as Record<string, Valeur>
    const attendues = COLONNES[b.code]
    const noms = [...new Set([...Object.keys(proprietes), ...Object.keys(attendues)])]
      .sort((x, y) => x.localeCompare(y, 'fr'))
    return {
      code: b.code,
      nom: b.nom,
      pages: actives.length,
      corbeille: toutes.length - actives.length,
      repere: b.effectifRepere,
      colonnes: noms.map((nom) => ({
        ...statistique(nom, proprietes[nom]?.type ?? attendues[nom]?.type ?? '?', actives, schema),
        colonneAttendue: attendues[nom],
      })),
      ecarts: schema ? comparerSchema(schema, attendues) : [],
    }
  })
}

// ─── Mise en forme ──────────────────────────────────────────────────────────────────────────────────────────────

const euros = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} €`
const pct = (n: number, total: number) => (total ? `${Math.round((100 * n) / total)} %` : '-')

function details(s: Statistique, prive: boolean): string {
  const morceaux: string[] = []
  if (s.valeurs) morceaux.push(s.valeurs.map(([v, n]) => `${v} : ${n}`).join(', '))
  if (s.personnes) {
    morceaux.push(prive
      ? s.personnes.map(([p, n]) => `${p} : ${n}`).join(', ')
      : `${s.personnes.length} personne${s.personnes.length > 1 ? 's' : ''} différente${s.personnes.length > 1 ? 's' : ''}`)
  }
  if (s.nombre) morceaux.push(`somme ${euros(s.nombre.somme)}, de ${euros(s.nombre.min)} à ${euros(s.nombre.max)}${s.nombre.zeros ? `, ${s.nombre.zeros} à zéro` : ''}`)
  if (s.dates) morceaux.push(`du ${s.dates.min} au ${s.dates.max}${s.dates.avecHeure ? `, ${s.dates.avecHeure} avec heure` : ''}${s.dates.plages ? `, ${s.dates.plages} plages` : ''}`)
  if (s.fichiers) morceaux.push(`${s.fichiers.total} fichiers (${s.fichiers.heberges} hébergés par Notion, ${s.fichiers.externes} liens externes)`)
  if (s.longueurMax) morceaux.push(`jusqu'à ${s.longueurMax} caractères`)
  if (s.emailsMultiples) morceaux.push(`${s.emailsMultiples} champ(s) à plusieurs adresses, découpées`)
  if (s.emailsInvalides) morceaux.push(`${s.emailsInvalides} mail(s) invalide(s) : anomalie bloquante`)
  if (s.telephonesNonNormalisables) morceaux.push(`${s.telephonesNonNormalisables} téléphone(s) impossible(s) à normaliser : dans les notes`)
  if (s.relations) morceaux.push(`${s.relations} liens`)
  return morceaux.join(' ; ')
}

function cellule(t: string): string {
  return t.replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

export function enMarkdown(inventaire: InventaireBase[], { prive, lecture }: { prive: boolean; lecture: string }): string {
  const l: string[] = []
  l.push('# Inventaire des colonnes Notion')
  l.push('')
  l.push(`Lecture du ${lecture}, par l'API officielle (scripts/reprise-notion/lire.ts), puis inventaire.ts. Destinations : spécification v2, section 10 (scripts/reprise-notion/bases.ts).${prive ? '' : ' Version versionnable : aucune donnée de personne, seulement des effectifs et les options des sélections.'}`)
  l.push('')
  l.push('| Base | Pages | Repère de la spécification | Corbeille | Colonnes | Écarts avec l\'inventaire attendu |')
  l.push('|---|---|---|---|---|---|')
  for (const b of inventaire) l.push(`| ${b.nom} | ${b.pages} | ${b.repere} | ${b.corbeille} | ${b.colonnes.length} | ${b.ecarts.length || 'aucun'} |`)
  for (const b of inventaire) {
    l.push('')
    l.push(`## ${b.nom} (\`${b.code}\`)`)
    l.push('')
    l.push(`${b.pages} pages hors corbeille (repère : ${b.repere}).`)
    if (b.ecarts.length) {
      l.push('')
      l.push('Écarts avec l\'inventaire attendu :')
      for (const e of b.ecarts) l.push(`- « ${e.colonne} » : ${e.ecart === 'non_inventoriee' ? `colonne ${e.trouve} absente de l'inventaire (bases.ts)` : e.ecart === 'absente' ? 'colonne attendue, disparue de Notion' : `type ${e.trouve} au lieu de ${e.attendu}`}`)
    }
    l.push('')
    l.push('| Colonne | Type | Remplie | Destination ou écart | Valeurs |')
    l.push('|---|---|---|---|---|')
    for (const s of b.colonnes) {
      const a = s.colonneAttendue
      const destination = a?.ecartee ? `écartée : ${a.ecartee}` : a?.destination ? `${a.destination}${a.remarque ? ` (${a.remarque})` : ''}` : a?.remarque ? `à trancher : ${a.remarque}` : 'non inventoriée'
      l.push(`| ${cellule(s.colonne)} | ${s.type} | ${s.remplies} / ${s.total} (${pct(s.remplies, s.total)}) | ${cellule(destination)} | ${cellule(details(s, prive))} |`)
    }
  }
  return l.join('\n') + '\n'
}

export function enCsv(inventaire: InventaireBase[]): string {
  const echapper = (t: string) => `"${t.replace(/"/g, '""')}"`
  const lignes = [['base', 'colonne', 'type', 'remplies', 'total', 'destination', 'ecartee', 'remarque', 'details'].join(';')]
  for (const b of inventaire) {
    for (const s of b.colonnes) {
      const a = s.colonneAttendue
      lignes.push([b.code, s.colonne, s.type, String(s.remplies), String(s.total), a?.destination ?? '', a?.ecartee ?? '', a?.remarque ?? '', details(s, true)].map(echapper).join(';'))
    }
  }
  return lignes.join('\n') + '\n'
}

function principal() {
  const args = process.argv.slice(2)
  let dossier: string | null = null
  let fichierPublic: string | null = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--public') fichierPublic = args[++i] ?? null
    else dossier = args[i]
  }
  dossier ??= derniereLecture()
  if (!dossier || !existsSync(join(dossier, 'pages.jsonl'))) {
    console.error('Aucune lecture : lancer d\'abord scripts/reprise-notion/lire.ts (ou donner le dossier d\'une lecture).')
    process.exit(2)
  }
  const pages = lireJsonl<PageLue>(join(dossier, 'pages.jsonl'))
  const schemas = lireJson<Record<string, ObjetNotion>>(join(dossier, 'schemas.json'))
  const lecture = lireJson<{ debut: string }>(join(dossier, 'lecture.json')).debut.slice(0, 10)
  const inventaire = inventorier(pages, schemas)
  writeFileSync(join(dossier, 'inventaire.md'), enMarkdown(inventaire, { prive: true, lecture }), 'utf8')
  writeFileSync(join(dossier, 'inventaire.csv'), enCsv(inventaire), 'utf8')
  console.log(`Inventaire : ${relative(RACINE, join(dossier, 'inventaire.md'))} et inventaire.csv`)
  if (fichierPublic) {
    writeFileSync(fichierPublic, enMarkdown(inventaire, { prive: false, lecture }), 'utf8')
    console.log(`Version versionnable : ${fichierPublic}`)
  }
}

if (require.main === module) principal()
