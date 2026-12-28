import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { ROUTES_SUIVI, suiviActif } from '@/lib/drapeauSuivi'
import { cheminInterne } from '@/lib/utils/suite'

export async function proxy(request: NextRequest) {
  // Drapeau SUIVI_ACTIF éteint : les routes du suivi n'existent pas (spécification v2, section 9).
  // Fermées ici, côté serveur, avant toute vérification de session : aucun appel réseau pour ces chemins.
  if (!suiviActif() && ROUTES_SUIVI.test(request.nextUrl.pathname)) {
    return new NextResponse('Page introuvable', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  // Si non connecté et pas sur une page publique → redirige vers /login. Les routes /api/cron/* sont appelées par
  // les tâches planifiées de la base, sans session : elles vérifient elles-mêmes leur secret (CRON_SECRET).
  const publicPaths = [
    '/login', '/inscription', '/api/diagnostic-pdf', '/api/cron/',
    '/mot-de-passe-oublie', '/reinitialiser-mot-de-passe',
  ]
  const isPublic = publicPaths.some(p => request.nextUrl.pathname.startsWith(p))
  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    // Suivi allumé : la connexion mène ensuite à la page demandée (lien d'un mail)
    const page = suiviActif() && request.method === 'GET' && !request.nextUrl.pathname.startsWith('/api/')
    const suite = page ? cheminInterne(request.nextUrl.pathname + request.nextUrl.search) : null
    if (suite) url.search = suite === '/' ? '' : `?suite=${encodeURIComponent(suite)}`
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    // Routes du suivi (ROUTES_SUIVI), y compris un chemin terminé par une extension d'image,
    // que la règle précédente laisse passer sans le proxy
    '/(aujourdhui|operations|clients|partenaires|documents|notifications|parametres)/:path*',
  ],
}
