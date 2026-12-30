'use client'

import { useState } from 'react'
import { ExternalLinkIcon } from 'lucide-react'
import { Alerte } from '@/components/clients/champs'
import { PiedFeuille } from '@/components/ui/feuille'
import { RAISON_INCERTAIN } from '@/lib/data/mails'
import { aTrancher, messageErreurMails, trancherEnvoi, type MailDossier } from '@/lib/supabase/mails'

// Microsoft n'a pas répondu : le mail est peut-être parti. Studio ne le renvoie jamais seul ; la personne regarde dans Outlook et
// dit ce qu'il en est. Dans la fenêtre, puis sur la fiche tant que ce n'est pas tranché.

const ENVOYES = 'https://outlook.office.com/mail/sentitems'

/** « Il y est » ou « Il n'y est pas » ; `surTranche` : vrai si le mail est parti. */
function useTrancher(id: string, surTranche: (parti: boolean) => void) {
  const [action, setAction] = useState<boolean | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const dire = async (parti: boolean) => {
    setAction(parti)
    setErreur(null)
    try {
      const statut = await trancherEnvoi(id, parti)
      if (statut === 'envoye' || statut === 'echec') return surTranche(statut === 'envoye')
      setErreur('Trop tôt pour le dire : un mail met parfois deux minutes à apparaître dans vos éléments envoyés. Regardez-y de nouveau un peu plus tard.')
    } catch (err) {
      setErreur(messageErreurMails(err))
    }
    setAction(null)
  }
  return { action, erreur, dire }
}

const LienEnvoyes = () => (
  <a href={ENVOYES} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-[var(--cs-navy)] underline-offset-2 hover:underline">
    Voir mes éléments envoyés<ExternalLinkIcon size={13} strokeWidth={2.2} aria-hidden="true" />
  </a>
)

/** À la place du mail, dans la fenêtre. */
export default function EnvoiIncertain({ id, noms, objet, onTranche, onFermer }: { id: string; noms: string; objet: string; onTranche: (parti: boolean) => void; onFermer: () => void }) {
  const { action, erreur, dire } = useTrancher(id, onTranche)
  return (
    <div className="pb-2">
      <Alerte ton="attention">{RAISON_INCERTAIN}</Alerte>
      <p className="mt-4 text-[14px] leading-relaxed" style={{ color: 'var(--cs-ink)' }}>Le mail à {noms} : <b style={{ color: 'var(--cs-navy)' }}>{objet}</b>. Y est-il ?</p>
      <LienEnvoyes />
      <PiedFeuille>
        {erreur && <div className="mb-1 w-full"><Alerte ton="erreur">{erreur}</Alerte></div>}
        <button type="button" className="cs-btn cs-btn-lg mr-auto px-4 max-sm:hidden" disabled={action !== null} onClick={onFermer}>Plus tard</button>
        <button type="button" className="cs-btn cs-btn-lg px-4 max-sm:flex-1" disabled={action !== null} onClick={() => void dire(false)}>Non, le reprendre</button>
        <button type="button" className="cs-btn cs-btn-primary cs-btn-lg px-5 max-sm:flex-1" disabled={action !== null} onClick={() => void dire(true)}>Oui, il est parti</button>
      </PiedFeuille>
    </div>
  )
}

/** Sur la fiche d'un client ou d'une opération : ses propres envois restés sans réponse. */
export function MailsIncertains({ mails, moi, onTranche }: { mails: MailDossier[]; moi: string | null; onTranche: () => void }) {
  const [ouverture] = useState(() => Date.now())
  return aTrancher(mails.filter((m) => m.auteurId === moi), ouverture).map((m) => <UnIncertain key={m.id} mail={m} onTranche={onTranche} />)
}

function UnIncertain({ mail, onTranche }: { mail: MailDossier; onTranche: () => void }) {
  const { action, erreur, dire } = useTrancher(mail.id, onTranche)
  const ditNon = mail.statut === 'echec'
  return (
    <Alerte ton="attention">
      <span className="block">
        {ditNon ? <>Noté : « {mail.objet} » n’est pas parti. S’il apparaît finalement dans vos éléments envoyés, dites-le.</>
          : <>Envoi incertain : « {mail.objet} ». Est-il dans vos éléments envoyés, dans Outlook ?</>}
      </span>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="cs-btn !h-[34px]" disabled={action !== null} onClick={() => void dire(true)}>{ditNon ? 'Il est parti' : 'Oui, il est parti'}</button>
        {!ditNon && <button type="button" className="cs-btn !h-[34px]" disabled={action !== null} onClick={() => void dire(false)}>Non</button>}
        <LienEnvoyes />
      </span>
      {erreur && <span className="mt-1.5 block" style={{ color: 'var(--cs-neg)' }}>{erreur}</span>}
    </Alerte>
  )
}
