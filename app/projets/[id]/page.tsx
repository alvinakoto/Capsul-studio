'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import { getProjectById } from '@/lib/supabase/projects'
import ProjetHeader from '@/components/projects/ProjetHeader'
import ScenarioPanel from '@/components/projects/ScenarioPanel'
import ImmeublePanel from '@/components/projects/ImmeublePanel'
import type { EnvoiFiche } from '@/components/mails/EnvoyerFiche'
import { useModeMails } from '@/components/layout/suivi'
import { lireImmeuble } from '@/lib/data/immeuble'
import { chargerEquipe } from '@/lib/supabase/charge'
import { createClient } from '@/lib/supabase/client'
import { chargerClient, peutModifierClient, type Client } from '@/lib/supabase/clients'
import { intervientSurClient } from '@/lib/supabase/operations'
import { useTitrePage } from '@/lib/hooks/titrePage'
import { useNoterRecent } from '@/components/layout/recents'

/** Le client d'une fiche, si je peux lui écrire ; null sinon. */
async function clientAEcrire(clientId: string, moi: string): Promise<Client | null> {
  const [client, equipe, intervient] = await Promise.all([chargerClient(clientId), chargerEquipe(createClient()), intervientSurClient(clientId, moi)])
  return client && peutModifierClient(client.chargeId, equipe.moi, equipe.comptes, intervient) ? client : null
}

export default function ProjetDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [project, setProject] = useState<any>(null)
  // Fiche d'un collègue rattachée à un client (v2) : consultation seulement
  const [consultation, setConsultation] = useState<{ proprietaire: string } | null>(null)
  const [client, setClient] = useState<{ id: string; nom: string } | null>(null)
  // Son client, à qui j'ai le droit d'écrire depuis Studio (v2, sprint 5)
  const mails = useModeMails() !== 'absent'
  const [destinataire, setDestinataire] = useState<Client | null>(null)
  const lier = useCallback((c: Client) => { setClient(c); setDestinataire(c) }, [])
  const [loading, setLoading] = useState(true)
  useTitrePage(project?.name)
  const [supprimee, setSupprimee] = useState(false)
  useNoterRecent(
    project?.name ? { type: 'fiche', id, titre: project.name, detail: project.city ?? null } : null,
    supprimee ? { type: 'fiche', id } : null,
  )

  useEffect(() => {
    const fetch = async () => {
      try {
        const supabase = createBrowserClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
        )
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { router.push('/login'); return }

        const data = await getProjectById(id)
        if (data.charge_id !== user.id) {
          const { moi, comptes } = await chargerEquipe(supabase)
          if (!moi?.admin) setConsultation({ proprietaire: comptes.find((c) => c.id === data.charge_id)?.nom ?? 'un collègue' })
        }
        if (data.client_id) {
          const { data: ligne } = await supabase.from('clients').select('id, nom').eq('id', data.client_id).maybeSingle()
          if (ligne) setClient(ligne as { id: string; nom: string })
          // Rien de tout cela n'empêche de lire la fiche : sans réponse, elle s'ouvre sans son bouton d'envoi
          if (ligne && mails) setDestinataire(await clientAEcrire(data.client_id, user.id).catch((err) => { console.error(err); return null }))
        }
        setProject(data)
      } catch (err) {
        console.error(err)
        // Aucune ligne : fiche supprimée, elle quitte les derniers dossiers ouverts
        if ((err as { code?: string } | null)?.code === 'PGRST116') setSupprimee(true)
        router.push('/projets')
      } finally {
        setLoading(false)
      }
    }
    fetch()
  }, [id, mails])

  if (!id || id === 'page' || id === 'nouveau') {
    router.push('/projets')
    return
  }

  if (loading) return (
    <div className="max-w-[1180px] mx-auto px-4 md:px-10 py-8 space-y-4">
      {[80, 320].map((h) => (
        <div
          key={h}
          className="rounded-xl animate-pulse"
          style={{ height: h, backgroundColor: '#EDE9E1' }}
        />
      ))}
    </div>
  )

  if (!project) return null

  // Immeuble détaillé lot par lot : simulateur dédié
  const immeuble = lireImmeuble(project.immeuble)
  const envoi: EnvoiFiche | undefined = !mails ? undefined
    : destinataire ? { client: destinataire, onLiee: lier }
      : project.client_id || client || consultation ? undefined : { client: null, onLiee: lier }

  return (
    <div className="max-w-[1180px] mx-auto px-4 md:px-10 py-8 space-y-10">
      <ProjetHeader project={project} consultation={consultation} client={client} />
      {immeuble
        ? <ImmeublePanel project={project} immeubleInitial={immeuble} lectureSeule={!!consultation} envoi={envoi} />
        : <ScenarioPanel project={project} lectureSeule={!!consultation} envoi={envoi} />}
    </div>
  )
}
