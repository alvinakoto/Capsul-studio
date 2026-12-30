// Défait la copie de la recette vers la production (copier-vers-production.ts), pour la refaire : une erreur vue à la
// vérification du soir, ou une bascule reportée. Les fiches d'analyse, les photos, les comptes, les villes et les modèles de
// tâches ne sont pas touchés.
//
//   npx tsx scripts/reprise-notion/retirer-copie.ts                         simulation : compte seulement
//   npx tsx scripts/reprise-notion/retirer-copie.ts --appliquer             retire pour de vrai
//   ... --repetition <référence>   sur la base Supabase jetable qui joue la production
//   ... --copie <fichier>          photo de la copie (défaut : la plus récente, donnees/copie-<horodatage>-production.json)
//
// Seulement ce que la copie a mis, et seulement tel quel : chaque ligne du suivi est comparée à la photo prise par la copie.
// Dès qu'une seule a été ajoutée, modifiée ou supprimée depuis (quelqu'un s'est servi du suivi), rien n'est retiré. Les
// rappels créés entre-temps par les tâches planifiées partent avec. Une transaction pour les lignes, puis les fichiers du
// stockage : sans leur ligne, personne ne les voit plus.
//
// Mêmes variables que la copie (.env.local) : DATABASE_URL_PRODUCTION et SUPABASE_SERVICE_ROLE_KEY_PRODUCTION, ou
// …_REPETITION. À ne lancer en production qu'avec l'accord d'Alvin.
import postgres from 'postgres'
import { existsSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { clefSuspecte, stockageSupabase, type Stockage } from '../stockage'
import { canonique, chargerEnv, connexionSuspecte, DONNEES, erreurDeBase, INSTANTANE, lireJson, OUVERTE_AU_PLUS, RACINE, variable } from './commun'
import { MODELES, nomDe, photographier, TABLES_COPIEES, type PhotoCopie } from './copier-vers-production'
import { PROJETS } from './importer'

export interface BilanRetraitCopie {
  applique: boolean
  /** Ce qui a changé depuis la copie : rien n'est retiré tant qu'il y en a. */
  refus: string[]
  /** Lignes retirées (ou à retirer), par table. */
  lignes: Record<string, number>
  rappels: number
  fichiers: number
}

class Annulation extends Error {}

/** Des dépendants vers ce dont ils dépendent ; les modèles de tâches restent, ils étaient là avant. */
const ORDRE = [
  'public.taches', 'public.documents', 'public.activites', 'public.operation_partenaires', 'public.operation_membres', 'public.operations',
  'public.client_villes', 'public.contacts', 'public.clients', 'public.partenaires', 'public.modeles_mails', 'public.signatures_mails',
  'reprise.anomalies', 'reprise.correspondances', 'reprise.notion_brut',
] as const

export async function retirerCopie(cible: string, { photo, stockage, appliquer }: { photo: PhotoCopie; stockage: Stockage; appliquer: boolean }): Promise<BilanRetraitCopie> {
  const bilan: BilanRetraitCopie = { applique: false, refus: [], lignes: {}, rappels: 0, fichiers: 0 }
  const sql = postgres(cible, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-copie-retrait' } })
  let chemins: string[] = []
  try {
    await stockage.verifier()
    await sql.begin(INSTANTANE, async (tx) => {
      await tx`set local capsul.reprise = 'on'`   // ni événement, ni notification
      await tx`set local lock_timeout = '5s'`
      await tx`set local statement_timeout = '120s'`
      await tx.unsafe(`set local idle_in_transaction_session_timeout = '${OUVERTE_AU_PLUS}'`)

      const actuelles = await photographier(tx)
      for (const t of TABLES_COPIEES) {
        if (t === MODELES) continue
        bilan.lignes[nomDe(t)] = actuelles[t].length
      }
      if (Object.values(bilan.lignes).every((n) => n === 0)) throw new Annulation()   // déjà vide
      for (const t of TABLES_COPIEES) {
        if (t === MODELES) continue
        const avant = new Set((photo.lignes[t] ?? []).map(canonique))
        const intactes = actuelles[t].filter((l) => avant.has(canonique(l))).length
        const [depuis, disparues] = [actuelles[t].length - intactes, avant.size - intactes]
        if (depuis || disparues) bilan.refus.push(`${nomDe(t)} : ${depuis} ligne(s) ajoutée(s) ou modifiée(s) en production depuis la copie, ${disparues} modifiée(s) ou supprimée(s)`)
      }
      const [n] = await tx<{ mails: number; fiches: number; rappels: number; autres: number }[]>`
        select (select count(*) from public.emails)::int as mails, (select count(*) from public.projects where client_id is not null)::int as fiches,
               (select count(*) from public.notifications where type in ('echeance', 'taches_du_jour'))::int as rappels,
               (select count(*) from public.notifications where type not in ('echeance', 'taches_du_jour'))::int as autres`
      if (n.mails) bilan.refus.push(`${n.mails} mail(s) écrit(s) depuis Studio`)
      if (n.fiches) bilan.refus.push(`${n.fiches} fiche(s) d'analyse déjà rattachée(s) à un client`)
      if (n.autres) bilan.refus.push(`${n.autres} notification(s) venue(s) de l'équipe`)
      bilan.rappels = n.rappels
      chemins = actuelles['public.documents'].map((d) => String(d.storage_path))
      bilan.fichiers = chemins.length
      if (bilan.refus.length) throw new Annulation()

      await tx`delete from public.notifications`
      for (const t of ORDRE) await tx.unsafe(`delete from ${t}`)
      const restes = (await Promise.all(ORDRE.map(async (t) => Number((await tx.unsafe(`select count(*)::int as n from ${t}`))[0].n)))).reduce((a, b) => a + b, 0)
      if (restes) throw new Error(`${restes} ligne(s) encore là après le retrait : tout est annulé.`)
      if (!appliquer) throw new Annulation()
      bilan.applique = true
    })
  } catch (e) {
    bilan.applique = false
    if (!(e instanceof Annulation)) throw erreurDeBase(e)
  } finally {
    await sql.end({ timeout: 5 })
  }
  if (bilan.applique) await stockage.retirer(chemins)
  return bilan
}

// ─── Commande ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Photo de la copie la plus récente, ou null. */
export function dernierePhoto(dossier: string = DONNEES): string | null {
  const f = (existsSync(dossier) ? readdirSync(dossier) : []).filter((x) => /^copie-\d{8}-\d{6}-production\.json$/.test(x)).sort().at(-1)
  return f ? join(dossier, f) : null
}

async function principal() {
  const args = process.argv.slice(2)
  let appliquer = false
  let repetition: string | null = null
  let fichier: string | null = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--appliquer') appliquer = true
    else if (args[i] === '--copie') fichier = args[++i] ?? null
    else if (args[i] === '--repetition') {
      repetition = args[++i] ?? ''
      if (!/^[a-z]{20}$/.test(repetition) || Object.values(PROJETS).includes(repetition)) { console.error('--repetition : référence (20 lettres) d\'un projet Supabase jetable, ni la recette ni la production'); process.exit(2) }
    } else { console.error(`Option inconnue : ${args[i]} (voir l'en-tête du script)`); process.exit(2) }
  }
  chargerEnv()
  const suffixe = repetition ? '_REPETITION' : '_PRODUCTION'
  const [reference, quoi] = repetition ? [repetition, 'la base jetable de la répétition'] : [PROJETS.production, 'la production']
  const url = variable(`DATABASE_URL${suffixe}`, `connexion Postgres de ${quoi}, ajoutée par Alvin dans .env.local`)
  const cle = variable(`SUPABASE_SERVICE_ROLE_KEY${suffixe}`, `clé secrète de ${quoi}, ajoutée par Alvin dans .env.local`)
  for (const [nom, souci] of [[`DATABASE_URL${suffixe}`, connexionSuspecte(url, reference)], [`SUPABASE_SERVICE_ROLE_KEY${suffixe}`, clefSuspecte(cle, reference)]]) {
    if (souci) { console.error(`${nom} (${quoi}) : ${souci}. Rien n'est retiré.`); process.exit(2) }
  }
  fichier ??= dernierePhoto()
  if (!fichier || !existsSync(fichier)) { console.error('Photo de la copie introuvable (donnees/copie-<horodatage>-production.json) : sans elle, rien ne dit ce que la copie a mis. Rien n\'est retiré.'); process.exit(2) }
  const photo = lireJson<PhotoCopie>(fichier)
  if (photo.projet !== reference) { console.error(`${relative(RACINE, fichier)} est la photo d'une autre base que ${quoi}. Rien n'est retiré.`); process.exit(2) }

  const b = await retirerCopie(url, { photo, stockage: stockageSupabase(`https://${reference}.supabase.co`, cle), appliquer })
  const total = Object.values(b.lignes).reduce((x, y) => x + y, 0)
  if (!total) { console.log(`Rien à retirer : le suivi de ${quoi} est vide.`); return }
  console.log(`${b.applique ? `Copie retirée de ${quoi}` : b.refus.length ? 'Retrait refusé, rien n\'est retiré' : 'Simulation, rien n\'est retiré'} (copie du ${photo.faite_le.slice(0, 16).replace('T', ' à ')} UTC).`)
  for (const [t, n] of Object.entries(b.lignes)) if (n) console.log(`  ${t} : ${n} ligne(s)`)
  console.log(`  rappels des tâches planifiées : ${b.rappels} ; fichiers au stockage : ${b.fichiers}`)
  for (const r of b.refus) console.log(`Refus : ${r}`)
  if (b.refus.length) process.exit(1)
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
