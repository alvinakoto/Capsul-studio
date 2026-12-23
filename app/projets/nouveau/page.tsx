'use client'

import { Suspense } from 'react'
import WizardShell from '@/components/wizard/WizardShell'
import { useSearchParams } from 'next/navigation'
import { LienRetour } from '@/components/layout/retour'
import { useMots } from '@/components/layout/mots'
import { useTitrePage } from '@/lib/hooks/titrePage'

export default function NouveauProjetPage() {
  const mots = useMots()
  useTitrePage(mots.nouveau)
  return (
    <div className="max-w-[1180px] mx-auto px-4 md:px-10 py-8">
      <div className="mb-8">
        <LienRetour href="/projets" libelle={mots.liste} />
        <p className="cs-eyebrow">Nouvelle analyse</p>
        <h1 className="cs-h1 mt-1.5">{mots.nouveau}</h1>
        <p className="text-[13.5px] mt-1" style={{ color: 'var(--cs-mist)' }}>
          Renseignez les informations du bien. Les montants marqués « Estimation » apparaissent comme tels sur la fiche client.
        </p>
      </div>
      {/* useSearchParams exige un Suspense sur une page rendue à la construction */}
      <Suspense fallback={null}>
        <Wizard />
      </Suspense>
    </div>
  )
}

/** « Nouvelle fiche pour ce client » (v2) : ?client=<id> préremplit le champ Client du Bloc A. */
function Wizard() {
  const client = useSearchParams().get('client')
  return <WizardShell initialData={client ? { client_id: client } : undefined} />
}
