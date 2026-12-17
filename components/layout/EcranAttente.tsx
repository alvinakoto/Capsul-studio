'use client'

import AuthLayout from './AuthLayout'
import { useUtilisateur } from './utilisateur'

// Compte connecté mais inactif (users.actif = false) : la base ne lui laisse
// rien lire ni écrire (socle v2). Affiché par AppLayout à la place de
// l'application, hors pages d'authentification.

export default function EcranAttente() {
  const { nom, email, deconnecter } = useUtilisateur()
  return (
    <AuthLayout>
      <p className="cs-eyebrow">Espace chargés de projets</p>
      <h1 className="cs-h1 mt-1.5 mb-4">Compte en attente d’activation</h1>
      <p className="text-[14px] leading-relaxed" style={{ color: 'var(--cs-ink)' }}>
        Votre compte n’est pas encore activé. Demandez à Alvin ou à Lucas de l’activer : vous aurez alors accès aux fiches et aux clients.
      </p>
      {(nom || email) && (
        <p className="mt-4 text-[13px] [overflow-wrap:anywhere]" style={{ color: 'var(--cs-mist)' }}>
          Connecté en tant que <strong style={{ color: 'var(--cs-navy)' }}>{nom ?? email}</strong>
          {nom && email ? ` (${email})` : ''}.
        </p>
      )}
      <div className="mt-7 grid gap-3">
        <button type="button" onClick={() => window.location.reload()} className="cs-btn cs-btn-primary cs-btn-lg w-full">
          Mon compte est activé : réessayer
        </button>
        <button type="button" onClick={deconnecter} className="cs-btn cs-btn-lg w-full">
          Se déconnecter
        </button>
      </div>
    </AuthLayout>
  )
}
