'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import { UploadIcon } from 'lucide-react'
import { useAjoutDocuments, type AmorceDocuments } from './AjoutDocuments'

// Fichiers déposés n'importe où sur la fiche d'une opération ou d'un client (v2, sprint 5) : la page l'annonce dès qu'on les
// survole, et la fenêtre d'ajout s'ouvre au lâcher. Une fois ouverte, la fenêtre a sa propre zone : les fichiers suivants
// vont à son dossier, quelle que soit la page derrière. Déposés sur une page qui n'attend rien, ils seraient ouverts par
// le navigateur à la place de Studio : tant qu'une zone est là, jamais.

const porteDesFichiers = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
type Fenetre = 'documents' | 'mail' | 'autre'
/** Fenêtre au premier plan : celle des documents, celle d'un mail, ou une autre, qui garde la main ; null, la page. */
const fenetreOuverte = (): Fenetre | null => {
  const devant = [...document.querySelectorAll('[role="dialog"][data-state="open"]')].at(-1)
  if (!devant) return null
  return devant.querySelector('[data-ajout-documents]') ? 'documents' : devant.querySelector('[data-ecrire-mail]') ? 'mail' : 'autre'
}

export default function ZoneDepot({ dossier, noms, place = null, titre = 'Déposez pour ajouter au dossier', onFichiers }: Partial<Pick<AmorceDocuments, 'dossier' | 'noms'>> & {
  /** Fenêtre à qui est cette zone ; null : la page, quand rien n'est ouvert par-dessus. */
  place?: 'documents' | 'mail' | null
  titre?: string
  /** Au lieu d'ouvrir l'ajout au dossier (mail : les fichiers s'y joignent ensuite) ; null : rien à déposer ici. */
  onFichiers?: ((fichiers: File[]) => void) | null
}) {
  const ajouter = useAjoutDocuments()
  const [survol, setSurvol] = useState(false)
  const deposer = useEffectEvent((fichiers: File[]) => { if (onFichiers) onFichiers(fichiers); else if (dossier) ajouter?.({ dossier, noms, fichiers }) })
  const permis = ajouter !== null
  const ferme = onFichiers === null

  useEffect(() => {
    if (!permis) return
    let minuterie: number | undefined
    const quitter = () => { window.clearTimeout(minuterie); setSurvol(false) }
    // La fenêtre d'un mail ou des documents a sa propre zone ; une autre refuse, sans laisser le navigateur ouvrir le fichier
    const accueil = (): 'ici' | 'ailleurs' | 'refus' => {
      const devant = fenetreOuverte()
      return devant === place ? (ferme ? 'refus' : 'ici') : devant === 'autre' ? 'refus' : 'ailleurs'
    }
    const survoler = (e: DragEvent) => {
      const a = accueil()
      if (!porteDesFichiers(e) || a === 'ailleurs') return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = a === 'refus' ? 'none' : 'copy'
      setSurvol(a === 'ici')
      // `dragleave` se perd quand la souris sort vite de la fenêtre : sans nouvelle, l'annonce s'efface
      window.clearTimeout(minuterie)
      minuterie = window.setTimeout(quitter, 400)
    }
    const lacher = (e: DragEvent) => {
      const a = accueil()
      if (!porteDesFichiers(e) || a === 'ailleurs') return
      e.preventDefault()
      quitter()
      if (a === 'ici') deposer(fichiersDeposes(e.dataTransfer))
    }
    window.addEventListener('dragover', survoler)
    window.addEventListener('drop', lacher)
    return () => {
      quitter()
      window.removeEventListener('dragover', survoler)
      window.removeEventListener('drop', lacher)
    }
  }, [permis, place, ferme])

  if (!survol) return null
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[80] grid place-items-center p-6" style={{ left: 'var(--cs-sidebar)', backgroundColor: 'rgba(14,34,64,.35)' }} aria-hidden="true">
      <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--cs-gold)] bg-white px-10 py-8 text-center shadow-[0_30px_80px_-24px_rgba(14,34,64,.55)]">
        <UploadIcon size={26} strokeWidth={2} style={{ color: 'var(--cs-gold-ink)' }} />
        <p className="cs-h2">{titre}</p>
        {dossier && <p className="cs-sub">{dossier.nom}</p>}
      </div>
    </div>,
    document.body,
  )
}

/** Fichiers seulement : un dossier déposé arrive comme un fichier illisible. */
function fichiersDeposes(t: DataTransfer | null): File[] {
  if (!t) return []
  const elements = [...t.items].filter((i) => i.kind === 'file')
  if (elements.length === 0) return [...t.files]
  return elements.flatMap((i) => (i.webkitGetAsEntry?.()?.isDirectory ? [] : i.getAsFile() ?? []))
}
