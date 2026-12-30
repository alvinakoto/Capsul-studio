'use client'

import { LockIcon, PaperclipIcon } from 'lucide-react'
import { PuceRetirable, Puces } from './puces'
import { clePiece, copieConfidentielle, fichierDe, type Etat, type Piece, type Redacteur } from './redaction'
import { Alerte } from '@/components/clients/champs'
import { adresseDocument, phraseEnvoi, tailleFichier } from '@/lib/data/documents'

/** Les pièces d'un mail, sous le texte : ce que le client recevra, et ce qu'il faut savoir avant de l'envoyer. */
export default function PiecesJointes({ etat, r, envois, tropLourd, onJoindre, onRetirer, onReessayer }: {
  /** Copies tapées comprises : elles verront les pièces aussi. */
  etat: Etat
  r: Redacteur
  /** Dernier envoi de chaque fiche. */
  envois: Map<string, string>
  tropLourd: string | null
  onJoindre: () => void
  onRetirer: (cle: string) => void
  onReessayer: (ficheId: string) => void
}) {
  const { pieces, copies } = etat
  const partent = pieces.filter((p) => !r.indisponible(p))
  const pretes = partent.flatMap((p) => fichierDe(p) ?? [])
  const confidentielle = copieConfidentielle({ pieces: partent, copies })
  return (
    <div data-pieces className="mt-3.5">
      <p className="flex items-baseline justify-between gap-3 text-[13.5px] font-semibold" style={{ color: 'var(--cs-mist)' }}>
        Pièces jointes
        {pretes.length > 1 && pretes.length === partent.length && <span className="text-[13px] font-medium tabular-nums">{tailleFichier(pretes.reduce((s, f) => s + f.taille, 0))}</span>}
      </p>
      <Puces libelle="Pièces jointes" className="mt-2">
        {pieces.map((p) => (
          <PieceJointe
            key={clePiece(p)} p={p} refus={r.indisponible(p)?.court ?? null} envoyeeLe={p.type === 'fiche' ? envois.get(p.ficheId) : undefined}
            onRetirer={() => onRetirer(clePiece(p))} onReessayer={() => onReessayer(clePiece(p))}
          />
        ))}
        <button type="button" data-vue="joindre" className="cs-ajout" onClick={onJoindre}><PaperclipIcon size={14} strokeWidth={2.2} aria-hidden="true" />Joindre</button>
      </Puces>
      {tropLourd && <Alerte ton="erreur" className="mt-2.5">{tropLourd}</Alerte>}
      {confidentielle && (
        <p className="mt-2.5 flex items-start gap-1.5 text-[13.5px] font-medium leading-snug" style={{ color: 'var(--cs-gold-deep)' }}>
          <LockIcon size={13} strokeWidth={2.3} className="mt-[3px] shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{confidentielle.adresses.join(', ')} {confidentielle.adresses.length > 1 ? 'recevront' : 'recevra'} aussi {confidentielle.pieces.length > 1 ? 'des pièces confidentielles' : 'une pièce confidentielle'} : {confidentielle.pieces.join(', ')}.</span>
        </p>
      )}
    </div>
  )
}

/** Une pièce : un appui l'ouvre telle que le client la recevra. */
function PieceJointe({ p, refus, envoyeeLe, onRetirer, onReessayer }: { p: Piece; refus: string | null; envoyeeLe?: string; onRetirer: () => void; onReessayer: () => void }) {
  const erreur = p.type === 'fiche' ? p.erreur : null
  const fichier = refus ? null : fichierDe(p)
  return (
    <PuceRetirable
      cle={clePiece(p)} retrait={`Retirer ${p.nom}`} onRetirer={onRetirer} href={fichier ? adresseDocument(fichier.id) : undefined} titre={fichier ? `Ouvrir ${p.nom}` : undefined}
      detail={refus || erreur ? undefined : !fichier ? 'préparation…' : fichier.taille > 0 ? tailleFichier(fichier.taille) : undefined}
      signale={envoyeeLe && `déjà ${phraseEnvoi(envoyeeLe).toLowerCase()}`} confidentiel={p.type === 'document' && p.confidentiel} piece
      refus={refus ?? erreur} action={erreur && !refus && <button type="button" className="cs-btn my-1 !h-8 shrink-0" onClick={onReessayer}>Réessayer</button>}
    >
      {p.nom}
    </PuceRetirable>
  )
}
