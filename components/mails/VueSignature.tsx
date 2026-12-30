'use client'

import { useEffect, useRef, useState } from 'react'
import { ImageIcon, Trash2Icon } from 'lucide-react'
import { RetourMail } from './RetourMail'
import { Alerte } from '@/components/clients/champs'
import ZoneDepot from '@/components/documents/ZoneDepot'
import { PiedFeuille } from '@/components/ui/feuille'
import { SIGNATURE_ENVOI_MAX, lignesSignature, tailleAffichee, type ImageSignature, type Signataire } from '@/lib/data/signature'
import { SOCIETE } from '@/lib/data/societe'
import { envoyerSignature, messageErreurMails, retirerSignature } from '@/lib/supabase/mails'

// Signature de la personne : l'image qu'elle a déjà dans Outlook, ou ses coordonnées en texte tant qu'elle n'en a pas mis.

/** Telle que le client la verra, au bas du texte. */
export function ApercuSignature({ signataire, image }: { signataire: Signataire; image: ImageSignature | null }) {
  const lignes = lignesSignature(signataire)
  if (image) {
    const t = tailleAffichee(image)
    // eslint-disable-next-line @next/next/no-img-element -- image en data:, rien à optimiser
    return <img src={`data:${image.type};base64,${image.contenu}`} width={t.largeur} height={t.hauteur} alt={`Votre signature : ${lignes.join(', ')}`} className="h-auto min-w-0 max-w-[min(100%,520px)]" />
  }
  const [nom, societe, ...suite] = lignes
  return (
    <div className="min-w-0 text-[13px] leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-mist)' }}>
      <span className="font-bold" style={{ color: 'var(--cs-navy)' }}>{nom}</span><br />
      {[societe, ...suite.filter((l) => l !== signataire.email)].join(' · ')}
      <span className="mt-0.5 block text-[12px]">{SOCIETE.nom}, {SOCIETE.adresse}. SIRET {SOCIETE.siret}</span>
    </div>
  )
}

export default function VueSignature({ moi, signataire, image, onOccupee, onImage, onRetour }: {
  moi: string
  signataire: Signataire
  image: ImageSignature | null
  /** Une image s'enregistre : la fenêtre ne se ferme pas, un échec passerait inaperçu. */
  onOccupee: (o: boolean) => void
  onImage: (i: ImageSignature | null) => void
  onRetour: () => void
}) {
  const selecteur = useRef<HTMLInputElement>(null)
  const [action, setAction] = useState<'envoi' | 'retrait' | null>(null)
  useEffect(() => { onOccupee(action !== null); return () => onOccupee(false) }, [action, onOccupee])
  const [erreur, setErreur] = useState<string | null>(null)
  const faire = async (quoi: 'envoi' | 'retrait', action: () => Promise<ImageSignature | null>) => {
    setAction(quoi)
    setErreur(null)
    try { onImage(await action()) } catch (err) { setErreur(messageErreurMails(err)) } finally { setAction(null) }
  }
  const choisir = (fichier: File | undefined) => {
    if (!fichier) return
    if (!fichier.type.startsWith('image/')) return setErreur('Ce fichier n’est pas une image. Choisissez un PNG ou un JPEG.')
    if (fichier.size > SIGNATURE_ENVOI_MAX) return setErreur('Cette image dépasse 4 Mo. Choisissez-en une plus légère.')
    void faire('envoi', () => envoyerSignature(moi, fichier))
  }
  return (
    <div>
      <RetourMail onRetour={onRetour} attend={action !== null} />
      <ZoneDepot place="mail" titre="Déposez pour en faire votre signature" onFichiers={action === null ? ([f]) => choisir(f) : null} />
      <div className="overflow-hidden rounded-xl border border-[var(--cs-line)] bg-white px-4 py-4" aria-busy={action !== null}><ApercuSignature signataire={signataire} image={image} /></div>
      <p className="cs-hint mt-2.5">{image ? 'Le client voit cette image au bas de chaque mail. Vos coordonnées la remplacent si sa messagerie bloque les images.' : 'Vos coordonnées partent en texte. Vous pouvez mettre à la place l’image de votre signature Outlook, en PNG de préférence.'}</p>
      {erreur && <Alerte ton="erreur" className="mt-3">{erreur}</Alerte>}
      <input
        ref={selecteur} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-hidden="true" tabIndex={-1}
        onChange={(e) => {
          const fichier = e.currentTarget.files?.[0]
          e.currentTarget.value = ''   // la même image peut être choisie de nouveau
          choisir(fichier)
        }}
      />
      <div className="mt-3.5 flex flex-wrap gap-2">
        <button type="button" className="cs-btn" disabled={action !== null} onClick={() => selecteur.current?.click()}>
          <ImageIcon size={15} strokeWidth={2} aria-hidden="true" />{action === 'envoi' ? 'Enregistrement…' : image ? 'Changer l’image' : 'Mettre mon image'}
        </button>
        {image && (
          <button type="button" className="cs-btn cs-btn-danger" disabled={action !== null} onClick={() => void faire('retrait', async () => { await retirerSignature(moi); return null })}>
            <Trash2Icon size={14} strokeWidth={2} aria-hidden="true" />{action === 'retrait' ? 'Retrait…' : 'Retirer'}
          </button>
        )}
      </div>
      <PiedFeuille><button type="button" className="cs-btn cs-btn-primary cs-btn-lg px-6 max-sm:flex-1" disabled={action !== null} onClick={onRetour}>Terminé</button></PiedFeuille>
    </div>
  )
}
