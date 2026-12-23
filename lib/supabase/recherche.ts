import { createClient } from './client'
import {
  LIBELLES_CATEGORIE_PARTENAIRE, LIBELLES_ETAPE_COURTS, LIBELLES_STATUT_CLIENT, LIBELLES_STATUT_OPERATION, estClientActif,
  type CategoriePartenaire, type Etape, type StatutClient, type StatutClientDeduit, type StatutOperation,
} from '@/lib/data/suivi'
import type { Trouvable } from '@/lib/data/rechercheGlobale'
import { libelleTypeBien } from '@/lib/data/typesBien'
import { chiffresTelephone } from '@/lib/utils/telephone'

// Ce que « Rechercher » parcourt (lot 3 de la reprise de l'interface, décembre 2026) : les opérations, les clients avec
// leurs personnes, les fiches d'analyse visibles et les partenaires, en quelques colonnes. Lu à l'ouverture de la
// recherche, sous la RLS habituelle, et gardé en mémoire le temps de la session. Règles : lib/data/rechercheGlobale.ts.

const suite = (...parties: (string | null | undefined)[]) => parties.filter(Boolean).join(' · ') || null

async function operations(): Promise<Trouvable[]> {
  const { data, error } = await createClient().from('operations_tableau').select('id, adresse, client_nom, ville_nom, etape, statut')
  if (error) throw error
  return (data as { id: string; adresse: string; client_nom: string; ville_nom: string | null; etape: Etape; statut: StatutOperation }[]).map((o) => ({
    type: 'operation', id: o.id, titre: o.adresse, detail: suite(o.client_nom, o.ville_nom),
    marque: o.statut === 'en_cours' ? LIBELLES_ETAPE_COURTS[o.etape] : LIBELLES_STATUT_OPERATION[o.statut],
    ancien: o.statut === 'terminee' || o.statut === 'abandonnee',
  }))
}

interface PersonneLue { prenom: string | null; nom: string | null; email: string | null; telephone: string | null }

async function clients(): Promise<Trouvable[]> {
  const supabase = createClient()
  const [lus, statuts] = await Promise.all([
    supabase.from('clients').select('id, nom, contacts(prenom, nom, email, telephone)').eq('stade', 'client'),
    supabase.from('clients_liste').select('id, statut_affiche').eq('stade', 'client'),
  ])
  if (lus.error) throw lus.error
  if (statuts.error) throw statuts.error
  const statut = new Map((statuts.data as { id: string; statut_affiche: string }[]).map((l) => [l.id, l.statut_affiche]))
  return (lus.data as unknown as { id: string; nom: string; contacts: PersonneLue[] | null }[]).map((c) => {
    const personnes = c.contacts ?? []
    const affiche = statut.get(c.id) ?? null
    return {
      type: 'client', id: c.id, titre: c.nom, detail: null,
      marque: affiche ? LIBELLES_STATUT_CLIENT[affiche as StatutClient | StatutClientDeduit] ?? null : null,
      autres: personnes.flatMap((p) => [p.prenom, p.nom, p.email]).filter(Boolean).join(' '),
      telephones: personnes.flatMap((p) => (p.telephone ? chiffresTelephone(p.telephone) : [])),
      ancien: affiche !== null && !estClientActif(affiche),
    }
  })
}

async function fiches(): Promise<Trouvable[]> {
  const { data, error } = await createClient().from('projects').select('id, name, city, adresse, type_bien').order('created_at', { ascending: false })
  if (error) throw error
  return (data as { id: string; name: string | null; city: string | null; adresse: string | null; type_bien: string | null }[]).map((f) => ({
    type: 'fiche', id: f.id, titre: f.name?.trim() || f.adresse || 'Fiche sans nom', detail: suite(f.city, libelleTypeBien(f.type_bien)), autres: f.adresse ?? undefined,
  }))
}

async function partenaires(): Promise<Trouvable[]> {
  const { data, error } = await createClient().from('partenaires').select('id, nom, categories, actif')
  if (error) throw error
  return (data as { id: string; nom: string; categories: CategoriePartenaire[] | null; actif: boolean }[]).map((p) => ({
    type: 'partenaire', id: p.id, titre: p.nom, detail: (p.categories ?? []).map((c) => LIBELLES_CATEGORIE_PARTENAIRE[c]).join(', ') || null,
    marque: p.actif ? null : 'Désactivé', ancien: !p.actif,
  }))
}

/**
 * Tout ce qui se cherche. Une lecture qui échoue n'empêche pas les autres : `incomplet` le dit. Toutes en échec : l'erreur.
 */
export async function chargerTrouvables(): Promise<{ trouvables: Trouvable[]; incomplet: boolean }> {
  const lectures = await Promise.allSettled([operations(), clients(), fiches(), partenaires()])
  const reussies = lectures.filter((l): l is PromiseFulfilledResult<Trouvable[]> => l.status === 'fulfilled')
  for (const l of lectures) if (l.status === 'rejected') console.error('Recherche, lecture échouée :', l.reason)
  if (reussies.length === 0) throw new Error('Recherche : aucune lecture n’a abouti')
  return { trouvables: reussies.flatMap((l) => l.value), incomplet: reussies.length < lectures.length }
}
