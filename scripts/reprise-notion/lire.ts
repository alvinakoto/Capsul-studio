// Lecture de Notion par l'API officielle (spécification v2, section 10, sprint 1).
//
//   npx tsx scripts/reprise-notion/lire.ts                  toutes les bases, texte des pages compris
//   npx tsx scripts/reprise-notion/lire.ts --base interactions --base clients_capsul
//   npx tsx scripts/reprise-notion/lire.ts --sans-contenu   propriétés seulement (plus rapide)
//   npx tsx scripts/reprise-notion/lire.ts --sans-base      instantané local seulement, même avec DATABASE_URL
//
// Écrit un instantané dans scripts/reprise-notion/donnees/lectures/<horodatage>/ (dossier ignoré par git :
// noms, mails et téléphones de clients) : pages.jsonl, schemas.json, lecture.json. Puis, si DATABASE_URL est
// posée (.env.local), enregistre les pages dans reprise.notion_brut, en une transaction.
// Variables (.env.local) : NOTION_TOKEN (obligatoire), DATABASE_URL (facultative). Voir le README du dossier.
import { join } from 'node:path'
import { BASES, COLONNES, type CodeBase } from './bases'
import { enregistrerLecture } from './base-postgres'
import { chargerEnv, connexionSuspecte, creerDossier, ecrireJson, ecrireJsonl, horodatage, LECTURES, variable } from './commun'
import { PROJETS } from './importer'
import { clientNotion, type ObjetNotion } from './notion'
import { comparerSchema, lirePage, type EcartSchema, type PageLue } from './pages'

function options() {
  const args = process.argv.slice(2)
  const bases: CodeBase[] = []
  let contenu = true
  let enBase = true
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--base') {
      const code = args[++i] as CodeBase
      if (!BASES.some((b) => b.code === code)) {
        console.error(`Base inconnue : ${code}. Bases : ${BASES.map((b) => b.code).join(', ')}.`)
        process.exit(2)
      }
      bases.push(code)
    } else if (a === '--sans-contenu') contenu = false
    else if (a === '--sans-base') enBase = false
    else {
      console.error(`Option inconnue : ${a} (voir l'en-tête de scripts/reprise-notion/lire.ts).`)
      process.exit(2)
    }
  }
  return { bases: bases.length ? bases : BASES.map((b) => b.code), contenu, enBase }
}

async function principal() {
  chargerEnv()
  const { bases, contenu, enBase } = options()
  const jeton = variable('NOTION_TOKEN', 'jeton de l\'intégration Notion de la reprise, dans .env.local (README du dossier).')
  const urlBase = enBase ? process.env.DATABASE_URL?.trim() || null : null
  const souci = urlBase ? connexionSuspecte(urlBase, PROJETS.recette) : null   // la production n'est jamais remplie depuis Notion
  if (souci) { console.error(`DATABASE_URL (la recette) : ${souci}. Rien n'est lu.`); process.exit(2) }
  const debut = new Date()
  const dossier = creerDossier(join(LECTURES, horodatage(debut)))
  const client = clientNotion({ jeton, journal: (m) => console.log(`  ${m}`) })

  const pages: PageLue[] = []
  const schemas: Record<string, ObjetNotion> = {}
  const ecarts: Partial<Record<CodeBase, EcartSchema[]>> = {}
  const parBase: Record<string, { pages: number; corbeille: number; repere: number; fichiers: number }> = {}

  for (const code of bases) {
    const b = BASES.find((x) => x.code === code)!
    console.log(`${b.nom} (${code})`)
    const schema = await client.sourceDeDonnees(b.sourceDeDonnees)
    schemas[code] = schema
    ecarts[code] = comparerSchema(schema, COLONNES[code])
    for (const e of ecarts[code]!) {
      console.log(`  colonne « ${e.colonne} » : ${e.ecart}${e.trouve ? ` (${e.trouve})` : ''}${e.attendu ? `, attendu ${e.attendu}` : ''}`)
    }
    const brutes = await client.pagesDeLaSource(b.sourceDeDonnees)
    let n = 0
    for (const brute of brutes) {
      pages.push(await lirePage(client, code, brute, { contenu }))
      if (++n % 20 === 0) console.log(`  ${n} / ${brutes.length} pages`)
    }
    const lues = pages.filter((p) => p.base === code)
    parBase[code] = {
      pages: lues.length,
      corbeille: lues.filter((p) => p.dans_corbeille).length,
      repere: b.effectifRepere,
      fichiers: lues.reduce((s, p) => s + p.fichiers.length, 0),
    }
    console.log(`  ${lues.length} pages (repère de la spécification : ${b.effectifRepere}), ${parBase[code].fichiers} fichiers`)
  }

  ecrireJsonl(join(dossier, 'pages.jsonl'), pages)
  ecrireJson(join(dossier, 'schemas.json'), schemas)
  const fin = new Date()
  const bilan = {
    debut: debut.toISOString(),
    fin: fin.toISOString(),
    duree_s: Math.round((fin.getTime() - debut.getTime()) / 1000),
    appels_api: client.appels(),
    contenu_lu: contenu,
    bases: parBase,
    ecarts_schema: ecarts,
    enregistrement: null as unknown,
  }

  if (urlBase) {
    console.log('Enregistrement dans reprise.notion_brut…')
    const resultat = await enregistrerLecture(urlBase, { pages, basesLues: bases, debut, ecarts })
    bilan.enregistrement = { ...resultat, absentes: resultat.absentes.length }
    console.log(`  ${resultat.nouvelles} nouvelles, ${resultat.modifiees} modifiées, ${resultat.inchangees} inchangées, ${resultat.absentes.length} absentes de cette lecture, ${resultat.anomalies} anomalies`)
  } else {
    console.log(enBase ? 'DATABASE_URL absente : instantané local seulement.' : 'Option --sans-base : instantané local seulement.')
  }
  ecrireJson(join(dossier, 'lecture.json'), bilan)
  console.log(`Instantané : ${dossier} (${pages.length} pages, ${bilan.appels_api} appels, ${bilan.duree_s} s)`)
}

principal().catch((err) => {
  console.error(`Lecture interrompue : ${(err as Error).message}`)
  process.exit(1)
})
