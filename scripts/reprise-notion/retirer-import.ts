// Retire l'import d'une base de recette (spécification v2, section 10, reprises à blanc) : les clients et opérations
// reliés à une page Notion par reprise.correspondances, avec leurs personnes, villes recherchées, intervenants et
// événements « Repris de Notion », ces correspondances et les anomalies de l'import. Ce qui a été créé dans Studio
// (sans correspondance) n'est jamais touché ; un commentaire ou une tâche posés sur un client repris empêchent le
// retrait, sans rien changer.
//
//   npx tsx scripts/reprise-notion/retirer-import.ts --cible recette               simulation : compte seulement
//   npx tsx scripts/reprise-notion/retirer-import.ts --cible recette --appliquer   retire pour de vrai
//
// Jamais en production : refusé si DATABASE_URL ne vise pas la recette.
import { chargerEnv, connexionSuspecte, variable } from './commun'
import { PROJETS, retirerImport } from './importer'

async function principal() {
  const args = process.argv.slice(2)
  const i = args.indexOf('--cible')
  const cible = i >= 0 ? args[i + 1] : null
  const appliquer = args.includes('--appliquer')
  if (cible !== 'recette') {
    console.error('Seule la recette se vide : --cible recette (jamais la production).')
    process.exit(2)
  }
  chargerEnv()
  const url = variable('DATABASE_URL', 'connexion Postgres de la recette, dans .env.local')
  const souci = connexionSuspecte(url, PROJETS.recette)
  if (souci) {
    console.error(`DATABASE_URL (la recette) : ${souci}. Rien n'est retiré.`)
    process.exit(2)
  }
  const r = await retirerImport(url, { appliquer })
  console.log(`${r.applique ? 'Retiré' : 'Simulation, rien n\'est retiré'} : ${r.clients} clients, ${r.contacts} personnes, ${r.villes} villes recherchées, ${r.operations} opérations, ${r.evenements} événements repris, ${r.correspondances} correspondances.`)
}

principal().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
