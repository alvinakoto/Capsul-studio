'use client'

import { MailIcon, MessageCircleIcon, PhoneIcon } from 'lucide-react'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { nomPersonne, type Personne } from '@/lib/supabase/clients'
import { liensEcrire } from '@/lib/supabase/operations'
import { afficherTelephone, lienTel, lienWhatsApp } from '@/lib/utils/telephone'

// Joindre un client, depuis la fiche d'une opération et depuis la sienne : appeler, écrire sur WhatsApp, écrire un
// mail (spécification v2, section 8). Importer, ne jamais recopier.

/** Personne à appeler : la principale si elle a un numéro, sinon la première qui en a un. */
export function personneAAppeler(personnes: Personne[]): Personne | null {
  return personnes.find((p) => p.principale && p.telephone) ?? personnes.find((p) => p.telephone) ?? null
}

/** « Appeler », ou le numéro lui-même (`numero`) ; `icone` : pictogramme seul, sur téléphone. */
export function BoutonAppel({ personne, numero = false, icone = false, className = '' }: {
  personne: Personne
  numero?: boolean
  icone?: boolean
  className?: string
}) {
  if (!personne.telephone) return null
  const affiche = afficherTelephone(personne.telephone)
  return (
    <a href={lienTel(personne.telephone)} className={`cs-btn shrink-0 ${icone ? 'px-0' : ''} ${className}`} aria-label={`Appeler ${nomPersonne(personne) || 'le client'} au ${affiche}`}>
      <PhoneIcon size={icone ? 19 : 15} strokeWidth={2} aria-hidden="true" />
      {!icone && (numero ? <span className="tabular-nums">{affiche}</span> : 'Appeler')}
    </a>
  )
}

/** Groupe WhatsApp de l'opération s'il existe, sinon la conversation avec la personne. */
export function BoutonWhatsapp({ groupe, personne, icone = false, className = '' }: {
  groupe?: string | null
  personne: Personne | null
  icone?: boolean
  className?: string
}) {
  const href = groupe || (personne?.telephone ? lienWhatsApp(personne.telephone) : null)
  if (!href) return null
  return (
    <a
      href={href} target="_blank" rel="noopener noreferrer" className={`cs-btn shrink-0 ${icone ? 'px-0' : ''} ${className}`}
      aria-label={groupe ? 'Groupe WhatsApp de l’opération (nouvel onglet)' : `Écrire à ${personne ? nomPersonne(personne) || 'la personne' : 'la personne'} sur WhatsApp (nouvel onglet)`}
    >
      <MessageCircleIcon size={icone ? 19 : 15} strokeWidth={2} aria-hidden="true" />
      {!icone && (groupe ? 'Groupe WhatsApp' : 'WhatsApp')}
    </a>
  )
}

/** Vrai si une personne au moins a une adresse mail. */
export const peutEcrire = (personnes: Personne[]) => personnes.some((p) => p.email)

/** « Écrire un mail » : l'application de messagerie par défaut, ou Outlook sur le web, avec les adresses et l'objet. */
export function FeuilleEcrire({ ouverte, onOuverte, personnes, objet }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  personnes: Personne[]
  /** Objet prérempli (« 12 rue X, Reims »). */
  objet: string
}) {
  const liens = liensEcrire(personnes.map((p) => p.email ?? '').filter(Boolean), objet)
  const nb = new Set(personnes.map((p) => p.email).filter(Boolean)).size
  if (!liens) return null
  return (
    <Feuille open={ouverte} onOpenChange={onOuverte}>
      <FeuilleContenu
        titre="Écrire au client"
        description={`${nb} adresse${nb > 1 ? 's' : ''}${objet ? `, objet « ${objet} »` : ''}. Le mail part de votre messagerie.`}
      >
        <div className="grid gap-2 pb-2">
          <a href={liens.mailto} className="cs-btn cs-btn-lg justify-start">
            <MailIcon size={17} strokeWidth={2} aria-hidden="true" />
            Application de messagerie
          </a>
          <a href={liens.outlook} target="_blank" rel="noopener noreferrer" className="cs-btn cs-btn-lg justify-start">
            <MailIcon size={17} strokeWidth={2} aria-hidden="true" />
            Outlook sur le web
          </a>
          <p className="cs-hint">Sur iPhone, « Application de messagerie » ouvre Mail tant qu’Outlook n’est pas l’application de messagerie par défaut.</p>
        </div>
      </FeuilleContenu>
    </Feuille>
  )
}
