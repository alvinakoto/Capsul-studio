'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { UploadIcon } from 'lucide-react'
import { useAjoutDocuments, type AmorceDocuments } from './AjoutDocuments'

// Fichiers déposés n'importe où sur la fiche d'une opération ou d'un client (v2, sprint 5) : la page l'annonce dès qu'on les
// survole, et la fenêtre d'ajout s'ouvre au lâcher. Une fois ouverte, la fenêtre a sa propre zone : les fichiers suivants
// vont à son dossier, quelle que soit la page derrière. Déposés sur une page qui n'attend rien, ils seraient ouverts par
// le navigateur à la place de Studio : tant qu'une zone est là, jamais.

const porteDesFichiers = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
/** Fenêtre ouverte par-dessus la page : celle des documents, ou une autre, qui garde la main. */
const fenetreOuverte = (): 'documents' | 'autre' | null => {
  const ouvertes = [...document.querySelectorAll('[role="dialog"][data-state="open"]')]
  if (ouvertes.length === 0) return null
  return ouvertes.every((f) => f.querySelector('[data-ajout-documents]')) ? 'documents' : 'autre'
}

export default function ZoneDepot({ dossier, noms, deLaFenetre = false }: Pick<AmorceDocuments, 'dossier' | 'noms'> & { deLaFenetre?: boolean }) {
  const ajouter = useAjoutDocuments()
  const [survol, setSurvol] = useState(false)
  const deposer = useEffectEvent((fichiers: File[]) => ajouter?.({ dossier, noms, fichiers }))
  const permis = ajouter !== null

  useEffect(() => {
    if (!permis) return
    let minuterie: number | undefined
    const quitter = () => { window.clearTimeout(minuterie); setSurvol(false) }
    const survoler = (e: DragEvent) => {
      const fenetre = fenetreOuverte()
      if (!porteDesFichiers(e) || (fenetre === 'documents' && !deLaFenetre)) return
      e.preventDefault()
      const refuse = fenetre === 'autre'
      if (e.dataTransfer) e.dataTransfer.dropEffect = refuse ? 'none' : 'copy'
      setSurvol(!refuse)
      // `dragleave` se perd quand la souris sort vite de la fenêtre : sans nouvelle, l'annonce s'efface
      window.clearTimeout(minuterie)
      minuterie = window.setTimeout(quitter, 400)
    }
    const lacher = (e: DragEvent) => {
      const fenetre = fenetreOuverte()
      if (!porteDesFichiers(e) || (fenetre === 'documents' && !deLaFenetre)) return
      e.preventDefault()
      quitter()
      if (fenetre !== 'autre') deposer(fichiersDeposes(e.dataTransfer))
    }
    window.addEventListener('dragover', survoler)
    window.addEventListener('drop', lacher)
    return () => {
      quitter()
      window.removeEventListener('dragover', survoler)
      window.removeEventListener('drop', lacher)
    }
  }, [permis, deLaFenetre])

  if (!survol) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] grid place-items-center p-6" style={{ left: 'var(--cs-sidebar)', backgroundColor: 'rgba(14,34,64,.35)' }} aria-hidden="true">
      <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--cs-gold)] bg-white px-10 py-8 text-center shadow-[0_30px_80px_-24px_rgba(14,34,64,.55)]">
        <UploadIcon size={26} strokeWidth={2} style={{ color: 'var(--cs-gold-ink)' }} />
        <p className="cs-h2">Déposez pour ajouter au dossier</p>
        <p className="cs-sub">{dossier.nom}</p>
      </div>
    </div>
  )
}

/** Fichiers seulement : un dossier déposé arrive comme un fichier illisible. */
function fichiersDeposes(t: DataTransfer | null): File[] {
  if (!t) return []
  const elements = [...t.items].filter((i) => i.kind === 'file')
  if (elements.length === 0) return [...t.files]
  return elements.flatMap((i) => (i.webkitGetAsEntry?.()?.isDirectory ? [] : i.getAsFile() ?? []))
}
