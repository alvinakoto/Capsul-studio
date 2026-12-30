'use client'

import { usePathname } from 'next/navigation'
import Sidebar from './Sidebar'
import BarreNavigationMobile from './BarreNavigationMobile'
import SuiviClavier from './SuiviClavier'
import EcranAttente from './EcranAttente'
import { UtilisateurProvider, useUtilisateur } from './utilisateur'
import { BandeauIncidents, NotificationsProvider } from './notifications'
import { AttenteProvider } from './attente'
import { RechercheProvider } from './recherche'
import { SuiviProvider } from './suivi'
import { SuiviNavigation } from './retour'
import { AjoutDocumentsProvider } from '@/components/documents/AjoutDocuments'
import { EcrireMailProvider } from '@/components/mails/EcrireMail'
import { NouvelleTacheProvider } from '@/components/taches/NouvelleTache'
import type { ModeMails } from '@/lib/serveur/modeMails'

const NO_SIDEBAR_PATHS = ['/login', '/inscription', '/mot-de-passe-oublie', '/reinitialiser-mot-de-passe']

/**
 * `suiviActif` : drapeau SUIVI_ACTIF, lu côté serveur par app/layout.tsx
 * (lib/drapeauSuivi.ts) et transmis à la navigation.
 * Hors pages d'authentification, le compte connecté est lu une fois
 * (UtilisateurProvider) ; un compte inactif voit l'écran d'attente. Les
 * notifications du compte (compteur, bandeau des admins) et ce qui l'attend
 * (pastille d'« Aujourd'hui ») sont lus une fois aussi (NotificationsProvider,
 * AttenteProvider). La recherche, la saisie d'une tâche, l'ajout de documents et
 * l'écriture d'un mail s'ouvrent de partout (RechercheProvider,
 * NouvelleTacheProvider, AjoutDocumentsProvider, EcrireMailProvider).
 * `mails` : comment partent les mails aux clients (lib/serveur/modeMails.ts).
 */
export default function AppLayout({ children, suiviActif, mails }: { children: React.ReactNode; suiviActif: boolean; mails: ModeMails }) {
  const pathname = usePathname()
  const showSidebar = !NO_SIDEBAR_PATHS.includes(pathname)

  if (!showSidebar) return <>{children}</>

  return (
    <SuiviProvider actif={suiviActif} mails={mails}>
      <UtilisateurProvider>
        <Application suiviActif={suiviActif}>{children}</Application>
      </UtilisateurProvider>
    </SuiviProvider>
  )
}

function Application({ children, suiviActif }: { children: React.ReactNode; suiviActif: boolean }) {
  const { actif } = useUtilisateur()
  // Seulement si la base dit explicitement « inactif » : un état inconnu laisse l'application
  if (actif === false) return <EcranAttente />

  return (
    <NotificationsProvider>
    <AttenteProvider>
    <RechercheProvider>
    <NouvelleTacheProvider>
    <AjoutDocumentsProvider>
    <EcrireMailProvider>
    <div className="flex min-h-screen">
      <a href="#contenu" className="cs-evitement">Aller au contenu</a>
      <Sidebar suiviActif={suiviActif} />
      {/* Décalé de la barre latérale en grand écran, de la barre du bas sinon
          (--cs-sidebar / --cs-nav-bas, globals.css). Les marges latérales
          évitent l'encoche de l'iPhone à l'horizontale. */}
      <main
        id="contenu"
        tabIndex={-1}
        className="flex-1 min-w-0 min-h-screen overflow-y-auto outline-none"
        style={{
          marginLeft: 'var(--cs-sidebar)',
          paddingBottom: 'var(--cs-nav-bas)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
      >
        <BandeauIncidents />
        {children}
      </main>
      <BarreNavigationMobile suiviActif={suiviActif} />
      <SuiviClavier />
      <SuiviNavigation />
    </div>
    </EcrireMailProvider>
    </AjoutDocumentsProvider>
    </NouvelleTacheProvider>
    </RechercheProvider>
    </AttenteProvider>
    </NotificationsProvider>
  )
}
