'use client'

import { useState } from 'react'
import { LockIcon, SmartphoneIcon } from 'lucide-react'
import { RetourMail } from './RetourMail'
import { reserveFiche, type DonneesMail } from './redaction'
import { CaseTache, Deplier, libelleSuite } from '@/components/taches/LigneTache'
import { PiedFeuille } from '@/components/ui/feuille'
import { libelleCategorie, phraseEnvoi, rangerDocuments, tailleFichier, type DocumentDossier } from '@/lib/data/documents'
import { FICHE_CRITERES, TAILLE_MAX_MAIL } from '@/lib/data/mails'
import type { FicheAEnvoyer } from '@/lib/supabase/operations'

// Joindre à un mail : les fiches d'analyse du client, les documents du dossier, ou un fichier de l'appareil, qui passe d'abord
// par la fenêtre des documents (son type, sa confidentialité) et reste donc au dossier.

const MONTRES = 6

export default function VueJoindre({ donnees, operationId, jointes, onFiche, onFormulaire, onDocument, onFichier, onRetour }: {
  donnees: DonneesMail
  operationId: string | null
  /** Identifiants des fiches et documents déjà joints. */
  jointes: string[]
  onFiche: (f: FicheAEnvoyer, joindre: boolean) => void
  /** La fiche de critères vierge. */
  onFormulaire: (joindre: boolean) => void
  onDocument: (d: DocumentDossier, joindre: boolean) => void
  /** Choisir un fichier de l'appareil ; null : pas permis. */
  onFichier: (() => void) | null
  onRetour: () => void
}) {
  const [tous, setTous] = useState(false)
  const { dossier: siens, client, envoyes } = rangerDocuments(donnees.documents, operationId)
  // Sur un client, les documents de ses opérations se joignent aussi
  const documents = operationId ? [...siens, ...client] : donnees.documents.filter((d) => !d.supprimeLe && !d.emailId)
  const montres = tous ? documents : documents.filter((d, i) => i < MONTRES || jointes.includes(d.id))
  const coche = (id: string) => jointes.includes(id)
  return (
    <div>
      <RetourMail onRetour={onRetour} />
      {donnees.fiches.length > 0 && (
        <section aria-labelledby="joindre-fiches" className="mb-4">
          <h3 id="joindre-fiches" className="cs-h3">Fiches d’analyse</h3>
          <ul className="mt-1">
            {donnees.fiches.map((f) => {
              const reserve = reserveFiche(f)
              return (
                <Ligne key={f.id} titre={f.adresse ?? f.nom} coche={coche(f.id)} desactivee={!!reserve?.bloquante && !coche(f.id)} onChange={(oui) => onFiche(f, oui)}
                  detail={[f.ville, reserve?.texte, donnees.envois.has(f.id) ? phraseEnvoi(donnees.envois.get(f.id)!) : null].filter(Boolean).join(' · ')} />
              )
            })}
          </ul>
        </section>
      )}
      <section aria-labelledby="joindre-formulaire" className="mb-4">
        <h3 id="joindre-formulaire" className="cs-h3">À remplir par le client</h3>
        <ul className="mt-1"><Ligne titre={FICHE_CRITERES.nom} detail="PDF vierge, que le client vous renvoie" coche={coche(FICHE_CRITERES.cle)} onChange={onFormulaire} /></ul>
      </section>
      <section aria-labelledby="joindre-documents">
        <h3 id="joindre-documents" className="cs-h3">Documents du dossier</h3>
        {documents.length === 0 && <p className="cs-hint mt-1.5">Aucun document{envoyes.length > 0 ? ', à part les fiches déjà envoyées' : ''}.</p>}
        <ul className="mt-1">
          {montres.map((d) => {
            const lourd = (d.taille ?? 0) > TAILLE_MAX_MAIL
            return (
              <Ligne
                key={d.id} titre={d.nom} coche={coche(d.id)} desactivee={lourd && !coche(d.id)} confidentiel={d.confidentiel} onChange={(oui) => onDocument(d, oui)}
                detail={[d.categorie !== 'autre' && libelleCategorie(d.categorie), d.taille ? tailleFichier(d.taille) : null, lourd && 'trop lourd pour un mail'].filter(Boolean).join(' · ')}
              />
            )
          })}
        </ul>
        {!tous && documents.length > montres.length && <Deplier ouvert={false} onClick={() => setTous(true)}>{libelleSuite(false, documents.length - montres.length)}</Deplier>}
      </section>
      {onFichier && (
        <button type="button" className="cs-btn mt-4" onClick={onFichier}>
          <SmartphoneIcon size={15} strokeWidth={2} className="sm:hidden" aria-hidden="true" />
          Fichier de cet appareil
        </button>
      )}
      <PiedFeuille>
        <button type="button" className="cs-btn cs-btn-primary cs-btn-lg px-6 max-sm:flex-1" onClick={onRetour}>Terminé{jointes.length > 0 ? `, ${jointes.length} pièce${jointes.length > 1 ? 's' : ''}` : ''}</button>
      </PiedFeuille>
    </div>
  )
}

function Ligne({ titre, detail, coche, desactivee = false, confidentiel = false, onChange }: { titre: string; detail: string; coche: boolean; desactivee?: boolean; confidentiel?: boolean; onChange: (oui: boolean) => void }) {
  return (
    <li className="flex items-start gap-3 border-t border-[var(--cs-line-soft)] py-2.5 first:border-t-0">
      <CaseTache cochee={coche} libelle={`Joindre ${titre}${detail ? `, ${detail}` : ''}${confidentiel ? ', confidentiel' : ''}`} desactivee={desactivee} onChange={() => onChange(!coche)} />
      <div className={`min-w-0 flex-1 pt-px leading-snug ${desactivee ? '' : 'cursor-pointer'}`} onClick={desactivee ? undefined : () => onChange(!coche)}>
        <p className="text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: desactivee ? 'var(--cs-mist)' : 'var(--cs-navy)' }}>{titre}</p>
        {(detail || confidentiel) && (
          <p className="text-[13px] font-medium" style={{ color: 'var(--cs-mist)' }}>
            {confidentiel && <><LockIcon size={12} strokeWidth={2.2} className="-mt-0.5 mr-1 inline-block" style={{ color: 'var(--cs-gold-ink)' }} aria-hidden="true" />Confidentiel{detail && ' · '}</>}
            {detail}
          </p>
        )}
      </div>
    </li>
  )
}
