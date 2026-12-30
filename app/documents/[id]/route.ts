import { estAffichable, nomTelecharge } from '@/lib/data/documents'
import { enteteFichier } from '@/lib/pdf/common/filename'
import { createClient } from '@/lib/supabase/server'

// Un document, ouvert par son adresse : /documents/<id>, ou ?telecharger=1 pour l'enregistrer (v2, sprint 5, spécification
// section 5). Session obligatoire (proxy.ts) ; la ligne puis le fichier sont lus avec les droits de la personne,
// confidentialité comprise, à chaque ouverture : l'adresse copiée ne sert à rien à qui n'a pas de compte ni de droit. Le
// fichier traverse la fonction en flux, morceau par morceau (Range : un long PDF s'affiche sans être chargé en entier),
// donc sans la limite de 4,5 Mo des réponses de Vercel. Rien n'est gardé en cache. Un fichier encore en attente (fiche
// préparée pour un mail) ne s'ouvre que pour la personne qui l'a préparé : la base ne le montre à personne d'autre.

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** En-têtes du stockage utiles au navigateur ; les autres (cache, serveur) ne sortent pas. */
const TRANSMIS = ['content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) return introuvable()

  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return introuvable()
  const { data: d, error } = await supabase.from('documents').select('nom, type_mime, storage_path').eq('id', id).maybeSingle()
  if (error) return indisponible(error)
  if (!d) return introuvable()

  const morceau = request.headers.get('range')
  let fichier: Response
  try {
    fichier = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/authenticated/documents/${d.storage_path}`, {
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        authorization: `Bearer ${session.access_token}`,
        'accept-encoding': 'identity',   // tel quel : la taille annoncée reste vraie
        ...(morceau ? { range: morceau } : {}),
      },
      cache: 'no-store',
      signal: request.signal,
    })
  } catch (err) {
    return indisponible(err)
  }
  if (!fichier.ok && fichier.status !== 416) return indisponible(`stockage : ${fichier.status}`)

  const telecharger = new URL(request.url).searchParams.has('telecharger') || !estAffichable(d.type_mime)
  const entetes = new Headers({
    'content-type': d.type_mime ?? 'application/octet-stream',
    'content-disposition': enteteFichier(nomTelecharge(d.nom, d.type_mime), telecharger ? 'attachment' : 'inline'),
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex',
    'referrer-policy': 'no-referrer',
  })
  for (const nom of TRANSMIS) {
    const valeur = fichier.headers.get(nom)
    if (valeur) entetes.set(nom, valeur)
  }
  return new Response(fichier.body, { status: fichier.status, headers: entetes })
}

// ─── Quand il n'y a rien à ouvrir ─────────────────────────────────────────────
// Le document s'ouvre dans son propre onglet : une vraie page, pas un code d'erreur.

const introuvable = () => page(404, 'Document introuvable', 'Il a été supprimé, ou c’est une pièce confidentielle que vous n’avez pas le droit de voir.')
const indisponible = (err: unknown) => {
  console.error('Lecture d’un document échouée :', err)
  return page(502, 'Ce document ne se charge pas', 'Le stockage n’a pas répondu. Rechargez la page dans un instant.')
}

const page = (status: number, titre: string, texte: string) => new Response(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titre} · Capsul Studio</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F7F5F1;color:#0E2240;font:500 15px/1.5 Montserrat,-apple-system,"Segoe UI",sans-serif}main{max-width:420px;padding:24px;text-align:center}h1{margin:0 0 8px;font-size:20px}p{margin:0 0 20px;color:#5F5F66}a{display:inline-block;padding:12px 20px;border-radius:10px;background:#0E2240;color:#fff;font-weight:600;text-decoration:none}</style></head>
<body><main><h1>${titre}</h1><p>${texte}</p><a href="/">Retour à Capsul Studio</a></main></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } })
