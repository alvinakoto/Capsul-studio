// Non-régression R4 (spécification v2, section 11) : le PDF diagnostic, route
// publique appelée par Make sans session, lit les chiffres de marché du catalogue
// `villes` avec la clé anonyme. Si cette lecture casse (droits de colonnes,
// policy), le PDF retombe sans erreur sur les moyennes nationales : seul ce
// test le voit.
//   npx tsx test/r4.ts
// Variables lues comme par l'application : NEXT_PUBLIC_SUPABASE_URL et
// NEXT_PUBLIC_SUPABASE_ANON_KEY, depuis l'environnement ou, à défaut, .env.local.
// Code de sortie : 0 si Reims est reconnue, 1 sinon, 2 si le test ne peut pas
// être lancé (variable absente, clé qui n'est pas la clé anonyme).
import { existsSync } from 'fs'
import { chargerMarketData } from '../lib/pdf/diagnostic/marketData'

const VARIABLES = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']

/** Clé de service (clé secrète, ou JWT d'un autre rôle qu'anon) : elle passerait outre les droits que R4 doit vérifier. */
function cleDeService(cle: string): boolean {
  if (cle.startsWith('sb_secret_')) return true
  const parties = cle.split('.')
  if (parties.length !== 3) return false
  try {
    return JSON.parse(Buffer.from(parties[1], 'base64url').toString('utf8')).role !== 'anon'
  } catch {
    return false
  }
}

async function r4(): Promise<number> {
  // Comme Next.js : .env.local complète l'environnement sans l'écraser
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')

  const manquantes = VARIABLES.filter((nom) => !process.env[nom])
  if (manquantes.length > 0) {
    console.error(`R4 non lancé : ${manquantes.join(' et ')} absente(s) de l'environnement et de .env.local.`)
    return 2
  }
  if (cleDeService(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)) {
    console.error('R4 non lancé : NEXT_PUBLIC_SUPABASE_ANON_KEY n’est pas la clé anonyme.')
    return 2
  }

  const marche = await chargerMarketData('Reims')
  if (!marche.villeConnue) {
    console.error(
      'R4 en échec : chargerMarketData(\'Reims\') rend villeConnue = false. Reims est absente du catalogue, '
      + 'invisible pour la clé anonyme, ou la lecture a échoué (erreur ci-dessus le cas échéant). '
      + 'Le PDF diagnostic affiche alors les moyennes nationales.'
    )
    return 1
  }
  console.log(`R4 réussi : ${marche.villeNom}, ${marche.villePrixRange}, rendement brut ${marche.marcheRdtBrut} %.`)
  return 0
}

r4().then(
  (code) => { process.exitCode = code },
  (err) => { console.error('R4 en échec :', err); process.exitCode = 1 },
)
