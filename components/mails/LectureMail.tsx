'use client'

import { ExternalLinkIcon } from 'lucide-react'
import { LienDocument } from '@/components/documents/LienDocument'
import { IconeDocument } from '@/components/documents/icones'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import type { ContexteFil, MailFil } from '@/lib/data/activites'
import { avecLiens } from '@/lib/data/mentions'
import { dateLongue, heure } from '@/lib/utils/dates'

/** Un mail envoyé, relu en entier depuis le fil : à qui, quand, son texte et ses pièces, telles que le client les a reçues. */
export default function LectureMail({ mail, moi, ctx, onFermer }: { mail: MailFil | null; moi: string | null; ctx: Pick<ContexteFil, 'nomCompte' | 'document'>; onFermer: () => void }) {
  if (!mail) return null
  const quand = mail.envoyeLe ?? mail.creeLe
  const auteur = mail.auteurId === moi ? 'vous' : ctx.nomCompte(mail.auteurId) ?? 'un ancien compte'
  return (
    <Feuille open onOpenChange={(o) => { if (!o) onFermer() }}>
      <FeuilleContenu titre={mail.objet} moyenne description={`${mail.simule ? 'Mail simulé, rien n’est parti. Écrit' : 'Envoyé'} par ${auteur} le ${dateLongue(quand)} à ${heure(new Date(quand))}`}>
        <dl className="grid grid-cols-[62px_minmax(0,1fr)] gap-x-3 gap-y-1 border-y border-[var(--cs-line-soft)] py-3 text-[14px]">
          <dt className="font-semibold" style={{ color: 'var(--cs-mist)' }}>À</dt>
          <dd className="font-medium [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{mail.destinataires.join(', ')}</dd>
          {mail.copies.length > 0 && (
            <>
              <dt className="font-semibold" style={{ color: 'var(--cs-mist)' }}>Copie</dt>
              <dd className="font-medium [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{mail.copies.join(', ')}</dd>
            </>
          )}
        </dl>
        <p className="mt-4 whitespace-pre-wrap text-[14.5px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>
          {avecLiens(mail.corps).map((m, i) => (m.type === 'lien'
            ? <a key={i} href={m.url} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2" style={{ color: 'var(--cs-navy)' }}>{m.texte}</a>
            : m.type === 'texte' && <span key={i}>{m.texte}</span>))}
        </p>
        {mail.pieces.length > 0 && (
          <ul className="mb-1 mt-5 border-t border-[var(--cs-line-soft)]" aria-label="Pièces jointes">
            {mail.pieces.map((p) => {
              const d = ctx.document(p.id)
              const ligne = (
                <>
                  <IconeDocument mime={d?.mime ?? null} nom={p.nom} confidentiel={false} />
                  <span className="min-w-0 flex-1 text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>
                    {p.nom}
                    {(!d || d.supprimeLe) && <span className="block text-[13px] font-medium" style={{ color: 'var(--cs-mist)' }}>{d ? 'À la corbeille' : 'N’est plus au dossier'}</span>}
                  </span>
                </>
              )
              return (
                <li key={p.id} className="border-b border-[var(--cs-line-soft)] last:border-b-0">
                  {d && !d.supprimeLe
                    ? <LienDocument d={d} className="flex min-h-12 items-center gap-3 rounded-md py-2 hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)]">{ligne}<ExternalLinkIcon size={14} strokeWidth={2} className="shrink-0 text-[var(--cs-mist)]" aria-hidden="true" /></LienDocument>
                    : <span className="flex min-h-12 items-center gap-3 py-2">{ligne}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </FeuilleContenu>
    </Feuille>
  )
}
