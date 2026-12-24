import { createHash, timingSafeEqual } from 'crypto'

// Commun aux routes /api/cron/* qui envoient des mails (v2, spécification section 6) : secret de l'appelant et envoi par
// Resend. Mails rapides : lib/serveur/mailsRapides.ts ; mail du matin : lib/serveur/mailDuMatin.ts.
// Importer, ne jamais recopier.

export interface MailAEnvoyer {
  a: string
  objet: string
  texte: string
  html: string
  /** Clé d'idempotence (en-tête Idempotency-Key de Resend) : le même envoi, retenté, ne part pas deux fois. */
  cle: string
}

/** Comparaison du secret à temps constant (empreintes de même longueur). */
export function secretValide(entete: string | null, attendu: string): boolean {
  const recu = entete?.startsWith('Bearer ') ? entete.slice(7) : ''
  const a = createHash('sha256').update(recu).digest()
  const b = createHash('sha256').update(attendu).digest()
  return recu.length > 0 && timingSafeEqual(a, b)
}

const ESSAIS = 4

/** Envoi par l'API de Resend (production seulement). Trop d'envois à la seconde (429) : on attend, puis on retente. */
export async function envoyerParResend(cle: string, mail: MailAEnvoyer): Promise<void> {
  for (let essai = 1; ; essai++) {
    const reponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json', 'Idempotency-Key': mail.cle },
      body: JSON.stringify({
        from: 'Capsul Studio <studio@capsul-france.com>',
        to: [mail.a],
        subject: mail.objet,
        text: mail.texte,
        html: mail.html,
      }),
    })
    if (reponse.ok) return
    if (reponse.status === 429 && essai < ESSAIS) {
      const attente = Number(reponse.headers.get('retry-after'))
      await new Promise((r) => setTimeout(r, Math.min(attente > 0 ? attente : 1, 5) * 1000))
      continue
    }
    const corps = await reponse.text().catch(() => '')
    throw new Error(`Resend ${reponse.status} ${corps.slice(0, 200)}`)
  }
}
