// Faux Microsoft (connexion et envoi de mails), pour test/mails-serveur.ts et pour essayer l'écran sur une machine de
// développement : npx tsx test/faux-microsoft.ts 4020, puis MICROSOFT_ESSAI_URL=http://localhost:4020 et
// MAILS_OUTLOOK=essai au lancement de Studio. Rien ne sort de la machine : les mails reçus sont gardés en mémoire (/recus).
// Ce que répond l'envoi se règle par /reglage?reponse=… : 202, 400, 401, 403, 404, 413, 429, 500, 503, 504, 507, 509, coupure,
// muet ; un autre code d'erreur s'ajoute derrière (403:ErrorQuotaExceeded).

import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface Recu { boite: string; jeton: string; entetes: Record<string, string>; message: Record<string, unknown>; octets: number }

const ERREURS: Record<string, string> = {
  400: 'ErrorInvalidRecipients', 401: 'InvalidAuthenticationToken', 403: 'ErrorAccessDenied', 404: 'ErrorInvalidUser', 413: 'ErrorMessageSizeExceeded',
  429: 'ApplicationThrottled', 500: 'ErrorInternalServerError', 503: 'ServiceUnavailable', 504: 'GatewayTimeout', 507: 'InsufficientStorage', 509: 'BandwidthLimitExceeded',
}

export class FauxMicrosoft {
  recus: Recu[] = []
  jetonsDemandes: URLSearchParams[] = []
  /** Réponses à venir, dans l'ordre ; vide : 202. */
  reponses: string[] = []
  /** Attente demandée avec 429 et 503, en secondes. */
  attente: string | null = '1'
  /** Échange du jeton refusé. */
  jetonRefuse = false
  private serveur: Server | null = null

  async demarrer(port = 0): Promise<string> {
    this.serveur = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const morceaux: Buffer[] = []
      req.on('data', (m) => morceaux.push(m))
      req.on('end', () => {
        const corps = Buffer.concat(morceaux)
        const json = (statut: number, v: unknown, entetes: Record<string, string> = {}) => {
          res.writeHead(statut, { 'content-type': 'application/json', 'request-id': `demande-${this.recus.length + 1}`, ...entetes })
          res.end(JSON.stringify(v))
        }
        if (url.pathname === '/recus') return json(200, this.recus)
        if (url.pathname === '/reglage') {
          this.reponses = (url.searchParams.get('reponse') ?? '').split(',').filter(Boolean)
          this.recus = []
          return json(200, { reponses: this.reponses })
        }
        if (url.pathname.endsWith('/oauth2/v2.0/token')) {
          this.jetonsDemandes.push(new URLSearchParams(corps.toString()))
          if (this.jetonRefuse) return json(400, { error: 'invalid_client', error_codes: [700213], error_description: 'AADSTS700213: owner:capsul-studio' })
          return json(200, { token_type: 'Bearer', expires_in: 3599, access_token: `jeton-${this.jetonsDemandes.length}` })
        }
        const boite = /^\/v1\.0\/users\/([^/]+)\/sendMail$/.exec(url.pathname)?.[1]
        if (!boite || req.method !== 'POST') return json(404, { error: { code: 'ResourceNotFound' } })
        const reponse = this.reponses.shift() ?? '202'
        if (reponse === 'coupure') return req.socket.destroy()
        if (reponse === 'muet') return   // ne répond jamais
        const [statut, erreur] = reponse.split(':')
        if (statut !== '202') return json(Number(statut), { error: { code: erreur ?? ERREURS[statut] ?? 'Error' } }, this.attente && ['429', '503'].includes(statut) ? { 'retry-after': this.attente } : {})
        this.recus.push({ boite: decodeURIComponent(boite), jeton: req.headers.authorization ?? '', entetes: req.headers as Record<string, string>, message: JSON.parse(corps.toString()), octets: corps.length })
        res.writeHead(202, { 'request-id': `demande-${this.recus.length}` })
        res.end()
      })
    })
    await new Promise<void>((pret) => this.serveur!.listen(port, '127.0.0.1', pret))
    return `http://127.0.0.1:${(this.serveur.address() as AddressInfo).port}`
  }

  arreter() {
    this.serveur?.closeAllConnections()
    this.serveur?.close()
  }
}

if (process.argv[1]?.endsWith('faux-microsoft.ts')) {
  void new FauxMicrosoft().demarrer(Number(process.argv[2] ?? 4020)).then((url) => console.log(`Faux Microsoft : ${url}`))
}
