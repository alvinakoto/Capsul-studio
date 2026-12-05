import { MailIcon, MessageCircleIcon, PhoneIcon } from 'lucide-react'
import { afficherTelephone, lienTel, lienWhatsApp } from '@/lib/utils/telephone'
import { nomPersonne, type Personne } from '@/lib/supabase/clients'

// Appeler, écrire sur WhatsApp, envoyer un mail : un appui depuis la fiche client.

export default function ActionsContact({ personne }: { personne: Personne }) {
  const nom = nomPersonne(personne) || 'cette personne'
  const { telephone, email } = personne
  if (!telephone && !email) return <p className="cs-hint">Ni téléphone ni mail enregistré.</p>
  return (
    <div className="flex flex-wrap gap-2">
      {telephone && (
        <a href={lienTel(telephone)} className="cs-btn" aria-label={`Appeler ${nom} au ${afficherTelephone(telephone)}`}>
          <PhoneIcon size={15} strokeWidth={2} aria-hidden="true" />
          Appeler
        </a>
      )}
      {telephone && (
        <a
          href={lienWhatsApp(telephone)}
          target="_blank"
          rel="noopener noreferrer"
          className="cs-btn"
          aria-label={`Écrire à ${nom} sur WhatsApp (nouvel onglet)`}
        >
          <MessageCircleIcon size={15} strokeWidth={2} aria-hidden="true" />
          WhatsApp
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} className="cs-btn" aria-label={`Envoyer un mail à ${nom} (${email})`}>
          <MailIcon size={15} strokeWidth={2} aria-hidden="true" />
          Mail
        </a>
      )}
    </div>
  )
}
