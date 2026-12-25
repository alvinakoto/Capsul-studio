'use client'

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ChevronDownIcon, FolderKanbanIcon, HandshakeIcon, LayoutGridIcon, SearchIcon, UsersRoundIcon, XIcon, type LucideIcon } from 'lucide-react'
import { useRecents } from './recents'
import { useSuiviActif } from './suivi'
import { useUtilisateur } from './utilisateur'
import { TITRES_TROUVABLE, chercherPartout, indexer, lienTrouvable, premiers, type Index, type Trouvable, type TypeTrouvable } from '@/lib/data/rechercheGlobale'
import { chargerTrouvables } from '@/lib/supabase/recherche'
import { Nom } from '@/components/ui/nom'

// « Rechercher » : un seul champ pour les clients, les opérations, les fiches et les partenaires (lot 3 de la reprise de
// l'interface, décembre 2026). Ouvert par la barre latérale, par ⌘K ou Ctrl+K partout, et par la loupe
// d'« Aujourd'hui » sur téléphone. Avant de taper, les derniers dossiers ouverts. Flèches et Entrée au clavier ; au-delà
// des premiers résultats, « Afficher les 60 autres opérations » les déplie sur place. Règles : lib/data/rechercheGlobale.ts.

interface Recherche { ouvrir: () => void }
const Contexte = createContext<Recherche | null>(null)

/** Relue à l'ouverture si la dernière lecture a plus de 10 secondes ; l'ancienne sert en attendant. */
const FRAICHEUR = 10_000
/** Derniers dossiers proposés avant de taper. */
const NB_RECENTS = 6

export function RechercheProvider({ children }: { children: React.ReactNode }) {
  const suivi = useSuiviActif()
  const { actif } = useUtilisateur()
  const permise = suivi && actif === true
  const [ouverte, setOuverte] = useState(false)

  useEffect(() => {
    if (!permise) return
    const surTouche = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()   // la recherche du navigateur s'ouvrirait
      setOuverte((o) => !o)
    }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [permise])

  const valeur = useMemo<Recherche | null>(() => (permise ? { ouvrir: () => setOuverte(true) } : null), [permise])
  return (
    <Contexte.Provider value={valeur}>
      {children}
      {permise && <Dialogue ouverte={ouverte} onOuverte={setOuverte} />}
    </Contexte.Provider>
  )
}

const surMac = () => /mac|iphone|ipad/i.test(navigator.platform)
const jamais = () => () => undefined

/** « Rechercher », en tête de la barre latérale, avec son raccourci. */
export function BoutonRechercher() {
  const recherche = useContext(Contexte)
  const mac = useSyncExternalStore(jamais, surMac, () => true)
  return (
    <button
      type="button" onClick={recherche?.ouvrir} aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K"
      className="flex h-[38px] w-full items-center gap-2.5 rounded-lg bg-white/10 px-3 text-[13px] font-medium text-[rgba(247,245,241,0.85)] transition-colors hover:bg-white/[0.16] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-gold)]"
    >
      <SearchIcon size={15} strokeWidth={2} aria-hidden="true" />
      Rechercher
      <kbd className="ml-auto font-sans text-[13px] font-medium text-[rgba(247,245,241,0.7)]" aria-hidden="true">{mac ? '⌘ K' : 'Ctrl K'}</kbd>
    </button>
  )
}

/** La loupe, en tête d'« Aujourd'hui » sur téléphone. */
export function LoupeRechercher({ className = '' }: { className?: string }) {
  const recherche = useContext(Contexte)
  return (
    <button
      type="button" onClick={recherche?.ouvrir} aria-haspopup="dialog" aria-label="Rechercher un client, une opération ou une fiche"
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--cs-navy)] transition-colors hover:bg-[var(--cs-stone)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)] ${className}`}
    >
      <SearchIcon size={21} strokeWidth={2.1} aria-hidden="true" />
    </button>
  )
}

const ICONES: Record<TypeTrouvable, LucideIcon> = { operation: FolderKanbanIcon, client: UsersRoundIcon, fiche: LayoutGridIcon, partenaire: HandshakeIcon }

/** « Afficher les 60 autres opérations ». */
const NOMS: Record<TypeTrouvable, string> = { operation: 'opérations', client: 'clients', fiche: 'fiches', partenaire: 'partenaires' }

type Choix = { cle: string } & ({ trouve: Pick<Trouvable, 'type' | 'id' | 'titre' | 'detail' | 'marque' | 'ancien'> } | { type: TypeTrouvable; autres: number })
interface Groupe { cle: string; titre: string; choix: (Choix & { rang: number })[] }

/** Numérote les choix d'un groupe à l'autre, pour les flèches. */
function numeroter(groupes: { cle: string; titre: string; choix: Choix[] }[]): Groupe[] {
  return groupes.map((g, i) => {
    const avant = groupes.slice(0, i).reduce((n, x) => n + x.choix.length, 0)
    return { ...g, choix: g.choix.map((c, k) => ({ ...c, rang: avant + k })) }
  })
}

function Dialogue({ ouverte, onOuverte }: { ouverte: boolean; onOuverte: (o: boolean) => void }) {
  const [index, setIndex] = useState<{ index: Index; incomplet: boolean } | null>(null)
  const [erreur, setErreur] = useState(false)
  const lueLe = useRef(0)

  const lire = useCallback(() => {
    if (Date.now() - lueLe.current < FRAICHEUR) return
    lueLe.current = Date.now()
    chargerTrouvables()
      .then(({ trouvables, incomplet }) => { setIndex({ index: indexer(trouvables), incomplet }); setErreur(false) })
      .catch(() => { lueLe.current = 0; setErreur(true) })
  }, [])
  useEffect(() => { if (ouverte) lire() }, [ouverte, lire])

  return (
    <DialogPrimitive.Root open={ouverte} onOpenChange={onOuverte}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(14,34,64,0.45)] duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Content
          className={
            'fixed inset-x-0 top-0 bottom-[var(--cs-clavier,0px)] z-50 flex flex-col bg-white pt-[env(safe-area-inset-top)] duration-150 data-open:animate-in data-open:fade-in-0 motion-reduce:animate-none '
            + 'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-[11vh] sm:max-h-[72vh] sm:w-[min(620px,calc(100vw-32px))] sm:-translate-x-1/2 sm:overflow-hidden sm:rounded-[16px] sm:border sm:border-[var(--cs-line)] sm:shadow-[0_24px_70px_-24px_rgba(14,34,64,.55)]'
          }
        >
          <DialogPrimitive.Title className="sr-only">Rechercher</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Clients, opérations, fiches d’analyse et partenaires : un nom, une adresse, une ville ou un numéro de téléphone.</DialogPrimitive.Description>
          <Contenu index={index?.index ?? null} incomplet={!!index?.incomplet} erreur={erreur && !index} onFermer={() => onOuverte(false)} onRelire={lire} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/** Remonté à chaque ouverture : la recherche repart vide. */
function Contenu({ index, incomplet, erreur, onFermer, onRelire }: { index: Index | null; incomplet: boolean; erreur: boolean; onFermer: () => void; onRelire: () => void }) {
  const router = useRouter()
  const recents = useRecents()
  const id = useId()
  const [requete, setRequete] = useState('')
  const [choisi, setChoisi] = useState(0)
  const [deplies, setDeplies] = useState<readonly TypeTrouvable[]>([])
  const liste = useRef<HTMLDivElement | null>(null)
  const champ = useRef<HTMLInputElement | null>(null)
  const tape = requete.trim() !== ''

  const changer = (v: string) => { setRequete(v); setChoisi(0); setDeplies([]) }

  const groupes = useMemo<Groupe[]>(() => {
    if (!tape) {
      return recents.length === 0 ? [] : numeroter([{
        cle: 'recents', titre: 'Derniers dossiers ouverts', choix: recents.slice(0, NB_RECENTS).map((r) => ({ cle: `${r.type}-${r.id}`, trouve: r })),
      }])
    }
    return numeroter(chercherPartout(index ?? [], requete).map(({ type, resultats }) => {
      const { montres, autres } = premiers(resultats, deplies.includes(type))
      const suite: Choix[] = autres > 0 ? [{ cle: `suite-${type}`, type, autres }] : []
      return { cle: type, titre: TITRES_TROUVABLE[type], choix: [...montres.map((t): Choix => ({ cle: `${type}-${t.id}`, trouve: t })), ...suite] }
    }))
  }, [tape, recents, index, requete, deplies])
  const choix = useMemo(() => groupes.flatMap((g) => g.choix), [groupes])
  const actif = Math.min(choisi, choix.length - 1)

  // Le choix au clavier reste à l'écran
  useEffect(() => {
    if (actif >= 0) liste.current?.querySelector(`[data-rang="${actif}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [actif, choix])

  // Déplié : le choix reste où il est, sur le premier des nouveaux
  const deplier = (type: TypeTrouvable) => setDeplies((d) => [...d, type])

  const surTouche = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (choix.length > 0) setChoisi((actif + (e.key === 'ArrowDown' ? 1 : -1) + choix.length) % choix.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const c = choix[actif]
      if (!c) return
      if (!('trouve' in c)) { deplier(c.type); return }
      onFermer()
      router.push(lienTrouvable(c.trouve.type, c.trouve.id))
    }
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--cs-line-soft)] px-3 py-2 sm:px-4 sm:py-1.5">
        <SearchIcon size={18} strokeWidth={2.1} className="ml-1 shrink-0" style={{ color: 'var(--cs-mist)' }} aria-hidden="true" />
        <input
          ref={champ} type="text" role="combobox" value={requete} autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go"
          aria-label="Rechercher" aria-expanded={choix.length > 0} aria-controls={`${id}-liste`} aria-autocomplete="list"
          aria-activedescendant={choix.length > 0 ? `${id}-${actif}` : undefined}
          placeholder="Client, adresse, ville, téléphone…"
          onChange={(e) => changer(e.target.value)}
          onKeyDown={surTouche}
          className="h-11 min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none placeholder:font-normal placeholder:text-[var(--cs-mist)]"
          style={{ color: 'var(--cs-ink)' }}
        />
        {requete && (
          <button
            type="button" aria-label="Effacer" onClick={() => { changer(''); champ.current?.focus() }}
            className="cs-cible flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--cs-mist)] hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)]"
          >
            <XIcon size={16} strokeWidth={2.1} aria-hidden="true" />
          </button>
        )}
        <DialogPrimitive.Close className="h-11 shrink-0 rounded-lg px-2 text-[14px] font-semibold text-[var(--cs-navy)] hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)] sm:h-8 sm:text-[13px] sm:text-[var(--cs-mist)]">
          Fermer
        </DialogPrimitive.Close>
      </div>

      <div ref={liste} id={`${id}-liste`} role="listbox" aria-label={tape ? 'Résultats' : 'Derniers dossiers ouverts'} className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-3 empty:hidden">
        {groupes.map((g) => (
          <div key={g.cle} role="group" aria-labelledby={`${id}-${g.cle}`}>
            <p id={`${id}-${g.cle}`} className="cs-label px-2.5 pb-1 pt-3.5">{g.titre}</p>
            {g.choix.map((c) => {
              const commun = {
                role: 'option' as const, id: `${id}-${c.rang}`, 'data-rang': c.rang, 'aria-selected': c.rang === actif, tabIndex: -1,
                onMouseMove: () => { if (c.rang !== actif) setChoisi(c.rang) },
                // Le champ garde le focus (les flèches continuent), et le clavier du téléphone reste comme il est
                onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
                className: `flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left ${c.rang === actif ? 'bg-[var(--cs-ivory)]' : ''}`,
              }
              return 'trouve' in c ? (
                <Link key={c.cle} {...commun} href={lienTrouvable(c.trouve.type, c.trouve.id)} onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) onFermer() }}><Ligne t={c.trouve} /></Link>
              ) : (
                <button key={c.cle} type="button" {...commun} onClick={() => deplier(c.type)}>
                  <ChevronDownIcon size={17} strokeWidth={2} className="shrink-0" style={{ color: 'var(--cs-gold-ink)' }} aria-hidden="true" />
                  <span className="text-[13.5px] font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>Afficher les {c.autres} autres {NOMS[c.type]}</span>
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <p className="cs-hint px-5 py-4 empty:hidden" role="status">
        {erreur ? (
          <>Impossible de lire les dossiers. <button type="button" className="cs-link" onClick={onRelire}>Réessayer</button></>
        ) : !tape ? (
          recents.length === 0 ? 'Un nom, une adresse, une ville ou un numéro de téléphone.' : ''
        ) : !index ? (
          'Recherche…'
        ) : choix.length === 0 ? (
          `Rien ne correspond à « ${requete.trim()} »${incomplet ? ' dans ce qui a pu être lu' : ''}.`
        ) : incomplet ? (
          'Une partie des dossiers n’a pas pu être lue : la liste est peut-être incomplète.'
        ) : ''}
      </p>
    </>
  )
}

function Ligne({ t }: { t: Pick<Trouvable, 'type' | 'titre' | 'detail' | 'marque' | 'ancien'> }) {
  const Icone = ICONES[t.type]
  return (
    <>
      <Icone size={17} strokeWidth={1.9} className="shrink-0" style={{ color: 'var(--cs-mist)' }} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}><Nom>{t.titre}</Nom></span>
        {t.detail && <span className="block text-[13px] leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-mist)' }}><Nom>{t.detail}</Nom></span>}
      </span>
      {t.marque && <span className="shrink-0 text-[13px] font-medium" style={{ color: 'var(--cs-mist)' }}>{t.marque}</span>}
    </>
  )
}
