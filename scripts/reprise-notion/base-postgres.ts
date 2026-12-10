// Enregistrement d'une lecture dans reprise.notion_brut (migration v2_reprise), en une transaction, par une
// connexion Postgres directe (Supavisor en mode session pour Supabase : DATABASE_URL de .env.local, avec
// ?sslmode=require). Jamais par l'API : le schéma reprise ne lui est pas ouvert.
// Rejouable : une page inchangée garde sa ligne (seule la date de lecture avance) ; une page qui n'apparaît
// plus dans la lecture garde sa ligne et devient une anomalie « page_absente » à vérifier.
import postgres from 'postgres'
import type { CodeBase } from './bases'
import type { EcartSchema, PageLue } from './pages'

export interface BilanChargement {
  nouvelles: number
  modifiees: number
  inchangees: number
  absentes: { base: CodeBase; page_id: string; titre: string | null }[]
  anomalies: number
}

const LOT = 100

/**
 * Enregistre les pages d'une lecture. `basesLues` : bases lues en entier par cette lecture (une page d'une
 * autre base n'est jamais déclarée absente). `debut` : début de la lecture, posé comme lu_le de chaque page.
 */
export async function enregistrerLecture(
  url: string,
  { pages, basesLues, debut, ecarts }: { pages: PageLue[]; basesLues: CodeBase[]; debut: Date; ecarts: Partial<Record<CodeBase, EcartSchema[]>> },
): Promise<BilanChargement> {
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { application_name: 'reprise-notion' } })
  try {
    return await sql.begin(async (tx) => {
      // Coupe événements, tâches, notifications et mails des tables du suivi (sans effet sur le schéma reprise,
      // posé pour que toute écriture de la reprise se fasse sous ce réglage)
      await tx`set local capsul.reprise = 'on'`

      const avant = new Map<string, string>()
      for (const l of await tx<{ base: string; page_id: string; empreinte: string }[]>`
        select base, page_id::text, empreinte from reprise.notion_brut where base = any(${basesLues})`) {
        avant.set(`${l.base}:${l.page_id}`, l.empreinte)
      }
      let nouvelles = 0
      let modifiees = 0
      let inchangees = 0
      for (const p of pages) {
        const precedente = avant.get(`${p.base}:${p.page_id}`)
        if (precedente === undefined) nouvelles++
        else if (precedente !== p.empreinte) modifiees++
        else inchangees++
      }

      for (let i = 0; i < pages.length; i += LOT) {
        const lot = pages.slice(i, i + LOT).map((p) => ({
          base: p.base, page_id: p.page_id, titre: p.titre, proprietes: p.proprietes, fichiers: p.fichiers,
          contenu: p.contenu, cree_le: p.cree_le, modifie_le: p.modifie_le, dans_corbeille: p.dans_corbeille,
          url: p.url, empreinte: p.empreinte,
        }))
        // Un seul paramètre JSON par lot (sérialisé par le pilote), déplié par Postgres : les types sont
        // contrôlés par la base
        await tx`
          insert into reprise.notion_brut
            (base, page_id, titre, proprietes, fichiers, contenu, cree_le, modifie_le, dans_corbeille, url, empreinte, lu_le)
          select x.base, x.page_id, x.titre, x.proprietes, x.fichiers, x.contenu, x.cree_le, x.modifie_le,
                 x.dans_corbeille, x.url, x.empreinte, ${debut}
            from pg_catalog.jsonb_to_recordset(${tx.json(lot as unknown as postgres.JSONValue)}::jsonb) as x(
              base text, page_id uuid, titre text, proprietes jsonb, fichiers jsonb, contenu text,
              cree_le timestamptz, modifie_le timestamptz, dans_corbeille boolean, url text, empreinte text)
          on conflict (base, page_id) do update set
            titre = excluded.titre, proprietes = excluded.proprietes, fichiers = excluded.fichiers,
            contenu = excluded.contenu, cree_le = excluded.cree_le, modifie_le = excluded.modifie_le,
            dans_corbeille = excluded.dans_corbeille, url = excluded.url, empreinte = excluded.empreinte,
            lu_le = excluded.lu_le`
      }

      const absentes = await tx<{ base: CodeBase; page_id: string; titre: string | null }[]>`
        select base, page_id::text, titre from reprise.notion_brut
         where base = any(${basesLues}) and lu_le < ${debut}
         order by base, page_id`

      const anomalies: { base: string | null; page_id: string | null; gravite: string; code: string; message: string; donnees: unknown }[] = []
      for (const a of absentes) {
        anomalies.push({
          base: a.base, page_id: a.page_id, gravite: 'a_verifier', code: 'page_absente',
          message: 'Page lue lors d\'une lecture précédente, absente de celle-ci (supprimée ou déplacée dans Notion)',
          donnees: { lecture: debut.toISOString() },
        })
      }
      for (const [codeBase, liste] of Object.entries(ecarts)) {
        for (const e of liste ?? []) {
          anomalies.push({
            base: null, page_id: null,
            gravite: e.ecart === 'non_inventoriee' ? 'a_verifier' : 'bloquante',
            code: `colonne_${e.ecart}`,
            message: `${codeBase} : colonne « ${e.colonne} » ${e.ecart === 'non_inventoriee' ? 'absente de l\'inventaire' : e.ecart === 'absente' ? 'disparue de Notion' : `de type ${e.trouve} au lieu de ${e.attendu}`}`,
            donnees: { base: codeBase, ...e, lecture: debut.toISOString() },
          })
        }
      }
      if (anomalies.length) {
        await tx`
          insert into reprise.anomalies (base, page_id, gravite, code, message, donnees, releve_le)
          select x.base, x.page_id, x.gravite, x.code, x.message, x.donnees, ${debut}
            from pg_catalog.jsonb_to_recordset(${tx.json(anomalies as unknown as postgres.JSONValue)}::jsonb) as x(
              base text, page_id uuid, gravite text, code text, message text, donnees jsonb)`
      }
      return { nouvelles, modifiees, inchangees, absentes, anomalies: anomalies.length }
    })
  } finally {
    await sql.end({ timeout: 5 })
  }
}
