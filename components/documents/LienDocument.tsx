import type { ReactNode } from 'react'
import { adresseDocument, estAffichable, type DocumentDossier } from '@/lib/data/documents'

/**
 * Ouvre un document dans un nouvel onglet ; un Word ou un Excel, que le navigateur ne montre pas, s'enregistre, et la page
 * reste où elle est (la route l'envoie en pièce jointe). Toujours une balise <a> : <Link> chargerait le fichier d'avance.
 * Sans attribut `download` : session expirée, il enregistrerait la page de connexion à la place du document.
 */
export function LienDocument({ d, className, titre, children }: { d: Pick<DocumentDossier, 'id' | 'mime'>; className?: string; titre?: string; children: ReactNode }) {
  return (
    <a href={adresseDocument(d.id)} title={titre} className={className} {...(estAffichable(d.mime) ? { target: '_blank', rel: 'noopener' } : {})}>
      {children}
    </a>
  )
}
