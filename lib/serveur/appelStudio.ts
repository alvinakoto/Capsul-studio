import 'server-only'

/**
 * Vrai si la demande vient d'une page de Studio : en JSON, et depuis la même adresse. Les cookies de session ne partent
 * déjà pas avec une demande d'un autre site ; une écriture qui sort de Studio (un mail) le vérifie elle-même.
 */
export function vientDeStudio(request: Request, type = 'application/json'): boolean {
  const origine = request.headers.get('origin')
  const hote = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origine || !hote || !request.headers.get('content-type')?.startsWith(type)) return false
  try {
    return new URL(origine).host === hote
  } catch {
    return false
  }
}
