'use client'

import Link from 'next/link'
import { BoxIcon, FileTextIcon, MailIcon, MessageCircleIcon, PaletteIcon, PhoneIcon } from 'lucide-react'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { nomPersonne, type Personne } from '@/lib/supabase/clients'
import { liensEcrire } from '@/lib/supabase/operations'
import { afficherTelephone, lienTel } from '@/lib/utils/telephone'

// Boutons à un appui de l'en-tête d'une opération (spécification v2, section 9,
// écran 3) : groupe WhatsApp, Canva, 3D, Appeler, Écrire, Fiche liée. Seuls
// ceux qui ont une cible s'affichent. « Écrire » propose deux liens (section 8) :
// l'application de messagerie par défaut, et Outlook sur le web.

export default function ActionsRapides({ personnes, objet, lienWhatsapp, lienCanva, lien3d, ficheId }: {
  personnes: Personne[]
  /** Objet prérempli des mails (« 12 rue X, Reims ») ; vide sur la fiche client. */
  objet: string
  lienWhatsapp?: string | null
  lienCanva?: string | null
  lien3d?: string | null
  ficheId?: string | null
}) {
  const appel = personnes.find((p) => p.principale && p.telephone) ?? personnes.find((p) => p.telephone) ?? null
  const ecrire = liensEcrire(personnes.map((p) => p.email ?? '').filter(Boolean), objet)
  const nbAdresses = new Set(personnes.map((p) => p.email).filter(Boolean)).size

  if (!lienWhatsapp && !lienCanva && !lien3d && !appel && !ecrire && !ficheId) return null
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Actions rapides">
      {lienWhatsapp && (
        <a href={lienWhatsapp} target="_blank" rel="noopener noreferrer" className="cs-btn" aria-label="Groupe WhatsApp de l’opération (nouvel onglet)">
          <MessageCircleIcon size={15} strokeWidth={2} aria-hidden="true" />
          Groupe WhatsApp
        </a>
      )}
      {appel?.telephone && (
        <a href={lienTel(appel.telephone)} className="cs-btn" aria-label={`Appeler ${nomPersonne(appel) || 'le client'} au ${afficherTelephone(appel.telephone)}`}>
          <PhoneIcon size={15} strokeWidth={2} aria-hidden="true" />
          Appeler
        </a>
      )}
      {ecrire && (
        <Feuille>
          <DialogPrimitive.Trigger className="cs-btn">
            <MailIcon size={15} strokeWidth={2} aria-hidden="true" />
            Écrire
          </DialogPrimitive.Trigger>
          <FeuilleContenu
            titre="Écrire au client"
            description={`${nbAdresses} adresse${nbAdresses > 1 ? 's' : ''}${objet ? `, objet « ${objet} »` : ''}. Le mail part de votre messagerie.`}
          >
            <div className="grid gap-2 pb-2">
              <a href={ecrire.mailto} className="cs-btn cs-btn-lg justify-start">
                <MailIcon size={17} strokeWidth={2} aria-hidden="true" />
                Application de messagerie
              </a>
              <a href={ecrire.outlook} target="_blank" rel="noopener noreferrer" className="cs-btn cs-btn-lg justify-start">
                <MailIcon size={17} strokeWidth={2} aria-hidden="true" />
                Outlook sur le web
              </a>
              <p className="cs-hint">Sur iPhone, « Application de messagerie » ouvre Mail tant qu’Outlook n’est pas l’application de messagerie par défaut.</p>
            </div>
          </FeuilleContenu>
        </Feuille>
      )}
      {lienCanva && (
        <a href={lienCanva} target="_blank" rel="noopener noreferrer" className="cs-btn" aria-label="Canva de l’opération (nouvel onglet)">
          <PaletteIcon size={15} strokeWidth={2} aria-hidden="true" />
          Canva
        </a>
      )}
      {lien3d && (
        <a href={lien3d} target="_blank" rel="noopener noreferrer" className="cs-btn" aria-label="Visite 3D (nouvel onglet)">
          <BoxIcon size={15} strokeWidth={2} aria-hidden="true" />
          3D
        </a>
      )}
      {ficheId && (
        <Link href={`/projets/${ficheId}`} className="cs-btn">
          <FileTextIcon size={15} strokeWidth={2} aria-hidden="true" />
          Fiche liée
        </Link>
      )}
    </div>
  )
}
