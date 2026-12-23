import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { suiviActif } from '@/lib/drapeauSuivi'

export default async function HomePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  // Suivi allumé : les opérations ; éteint : les projets, comme aujourd'hui (accueil(), components/layout/navigation.ts)
  redirect(suiviActif() ? '/operations' : '/projets')
}
