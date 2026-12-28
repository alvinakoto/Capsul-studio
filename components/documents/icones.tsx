import { FileSpreadsheetIcon, FileTextIcon, ImageIcon, type LucideIcon } from 'lucide-react'
import { formatDocument, natureFichier, type NatureFichier } from '@/lib/data/documents'

// Pictogramme d'un document : sa nature se voit avant de lire son nom, en or quand il est confidentiel.

const ICONES: Record<NatureFichier, LucideIcon> = { pdf: FileTextIcon, texte: FileTextIcon, image: ImageIcon, tableur: FileSpreadsheetIcon }

export function IconeDocument({ mime, nom, confidentiel }: { mime: string | null; nom: string; confidentiel: boolean }) {
  const Icone = ICONES[natureFichier(mime ?? formatDocument({ name: nom, type: '' })?.mime ?? null)]
  return (
    <span
      className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] border pointer-coarse:h-10 pointer-coarse:w-10" aria-hidden="true"
      style={confidentiel
        ? { backgroundColor: '#F6EBD6', borderColor: '#EBD9B6', color: 'var(--cs-gold-ink)' }
        : { backgroundColor: 'var(--cs-ivory)', borderColor: 'var(--cs-line-soft)', color: 'var(--cs-navy)' }}
    >
      <Icone size={17} strokeWidth={2} />
    </span>
  )
}
