'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CheckIcon } from 'lucide-react'
import { Alerte } from '@/components/clients/champs'
import CompositeurCommentaire from '@/components/operations/CompositeurCommentaire'
import { Initiales } from '@/components/ui/initiales'
import { Quand } from '@/components/ui/quand'
import { contenuAvecJetons, extraitCommentaire, nomMention } from '@/lib/data/mentions'
import type { Compte } from '@/lib/supabase/charge'
import { messageErreurCommentaire, publierCommentaire } from '@/lib/supabase/fil'
import type { Notification } from '@/lib/supabase/notifications'

// « On vous attend » (lot 3 de la reprise de l'interface, décembre 2026) : les mentions pas encore lues, avec de quoi
// répondre sans quitter la page. La réponse part dans le fil du dossier, comme si on l'y avait écrite, et mentionne qui
// a écrit. Ouvrir le message, y répondre ou dire « Vu » le retire d'ici (notification lue).

export default function Mentions({ mentions, comptes, moi, onLue }: {
  mentions: Notification[]
  comptes: Compte[]
  moi: string | null
  /** Marque la mention lue ; `reponse` : une réponse vient de partir. */
  onLue: (n: Notification, reponse: boolean) => void
}) {
  const [ouverte, setOuverte] = useState<number | null>(null)
  return (
    <ul className="cs-card divide-y divide-[var(--cs-line-soft)]">
      {mentions.map((n) => (
        <Mention
          key={n.id} n={n} comptes={comptes} moi={moi} ouverte={ouverte === n.id}
          onOuverte={(o) => setOuverte(o ? n.id : null)} onLue={(reponse) => { setOuverte(null); onLue(n, reponse) }}
        />
      ))}
    </ul>
  )
}

function Mention({ n, comptes, moi, ouverte, onOuverte, onLue }: {
  n: Notification
  comptes: Compte[]
  moi: string | null
  ouverte: boolean
  onOuverte: (o: boolean) => void
  onLue: (reponse: boolean) => void
}) {
  const [erreur, setErreur] = useState<string | null>(null)
  const auteur = comptes.find((c) => c.id === n.donnees.auteur) ?? null
  const prenom = auteur ? nomMention(auteur, comptes) : null
  const extrait = extraitCommentaire(n.contenu, comptes)
  const dossier = n.operationAdresse ?? n.clientNom

  const repondre = async (texte: string): Promise<boolean> => {
    setErreur(null)
    if (!n.clientId) return false
    try {
      await publierCommentaire({ clientId: n.clientId, operationId: n.operationId }, contenuAvecJetons(texte, comptes))
      onLue(true)
      return true
    } catch (err) {
      setErreur(messageErreurCommentaire(err))
      return false
    }
  }

  return (
    <li className="px-4 py-3.5">
      {/* Sur téléphone, les boutons passent sous le message : il garde toute la largeur */}
      <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap">
        <span className="mt-0.5"><Initiales nom={auteur?.nom ?? 'Ancien compte'} grand /></span>
        <Link href={n.lien} onClick={() => onLue(false)} className="group min-w-0 flex-1 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]">
          <span className="block text-[14.5px] font-bold leading-snug group-hover:underline underline-offset-2" style={{ color: 'var(--cs-navy)' }}>{prenom ?? 'Un ancien compte'} vous a mentionné</span>
          {extrait
            ? <span className="mt-0.5 block text-[14px] leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{`«\u00a0${extrait}\u00a0»`}</span>
            : <span className="cs-hint mt-0.5 block">Son message a été retiré depuis.</span>}
          <span className="cs-hint mt-1 block [overflow-wrap:anywhere]">{dossier && `${dossier} · `}<Quand iso={n.creeLe} /></span>
        </Link>
        {!ouverte && (
          <div className="flex shrink-0 items-center gap-1 max-sm:w-full max-sm:pl-11 sm:flex-col sm:items-end">
            {n.clientId && <button type="button" className="cs-btn" onClick={() => onOuverte(true)} aria-label={`Répondre à ${prenom ?? 'ce message'}${dossier ? `, ${dossier}` : ''}`}>Répondre</button>}
            <button
              type="button" onClick={() => onLue(false)} aria-label={`Marquer comme vu : ${prenom ?? 'un ancien compte'}${dossier ? `, ${dossier}` : ''}`}
              className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-[13px] font-semibold text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)] pointer-coarse:min-h-11"
            >
              <CheckIcon size={14} strokeWidth={2.4} aria-hidden="true" />
              Vu
            </button>
          </div>
        )}
      </div>
      {ouverte && (
        <div className="mt-3">
          {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
          <CompositeurCommentaire
            cleBrouillon={`reponse.${n.id}`} comptes={comptes} moi={moi} amorce={auteur?.actif && prenom ? `@${prenom} ` : ''}
            onEnvoyer={repondre} onAnnuler={() => onOuverte(false)} libelleEnvoyer="Répondre" placeholder="Écrire une réponse" autoFocus
          />
        </div>
      )}
    </li>
  )
}
