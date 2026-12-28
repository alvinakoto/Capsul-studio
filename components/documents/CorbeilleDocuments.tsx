'use client'

import { useState } from 'react'
import { IconeDocument } from './icones'
import { LienDocument } from './LienDocument'
import { Alerte } from '@/components/clients/champs'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { JOURS_CORBEILLE, detailCorbeille, type DocumentDossier } from '@/lib/data/documents'
import type { Compte } from '@/lib/supabase/charge'
import { messageErreurDocument, peutModifierDocument, retablirDocument } from '@/lib/supabase/documents'

// Corbeille d'un dossier (v2, sprint 5) : ce qui a été supprimé depuis moins de 30 jours, à rétablir d'un appui.

export default function CorbeilleDocuments({ ouverte, onOuverte, documents, nom, moi, peutModifier, onEcrit }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  documents: DocumentDossier[]
  /** « vous », « Quentin » ; null : inconnu. */
  nom: (id: string | null) => string | null
  moi: Compte | null
  peutModifier: boolean
  onEcrit: (d: DocumentDossier) => void
}) {
  const [envoi, setEnvoi] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const retablir = async (d: DocumentDossier) => {
    setErreur(null)
    setEnvoi(d.id)
    try { onEcrit(await retablirDocument(d.id)) } catch (err) { setErreur(messageErreurDocument(err)) } finally { setEnvoi(null) }
  }
  return (
    <Feuille open={ouverte} onOpenChange={(o) => { setErreur(null); onOuverte(o) }}>
      <FeuilleContenu titre="Corbeille" description={`Un document supprimé se rétablit pendant ${JOURS_CORBEILLE} jours, puis il est effacé pour de bon.`}>
        {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
        <ul className="divide-y divide-[var(--cs-line-soft)] border-y border-[var(--cs-line-soft)]">
          {documents.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-3">
              <IconeDocument mime={d.mime} nom={d.nom} confidentiel={d.confidentiel} />
              <div className="min-w-0 flex-1">
                <LienDocument d={d} className="block text-[14px] font-semibold leading-snug text-[var(--cs-navy)] underline-offset-2 [overflow-wrap:anywhere] hover:underline">{d.nom}</LienDocument>
                <p className="mt-px text-[13px] font-medium leading-snug" style={{ color: 'var(--cs-mist)' }}>{detailCorbeille(d, nom(d.supprimePar))}</p>
              </div>
              {peutModifierDocument(d, moi, peutModifier) && (
                <button type="button" className="cs-btn shrink-0" disabled={envoi !== null} onClick={() => void retablir(d)} aria-label={`Rétablir ${d.nom}`}>{envoi === d.id ? 'Un instant…' : 'Rétablir'}</button>
              )}
            </li>
          ))}
        </ul>
      </FeuilleContenu>
    </Feuille>
  )
}
