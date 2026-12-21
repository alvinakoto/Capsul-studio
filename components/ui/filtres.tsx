// Filtres des listes (Clients, Opérations, Partenaires) : groupe de boutons à état (« Tous 12 », « En cours 8 »)
// et nombre accolé à une puce. Importer, ne jamais recopier.

/** Nombre accolé à une puce de filtre (« Mes clients 4 »). */
export function Nombre({ n }: { n: number }) {
  return <span className="text-[11px] font-bold tabular-nums opacity-70">{n}</span>
}

/** Bouton d'un groupe de filtres exclusifs, avec son nombre de résultats s'il est donné. */
export function Filtre({ actif, onClick, libelle, nombre }: { actif: boolean; onClick: () => void; libelle: string; nombre?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={`cs-cible inline-flex items-center gap-1.5 rounded-lg px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors ${actif ? '' : 'hover:text-[var(--cs-navy)]'}`}
      style={{ backgroundColor: actif ? 'var(--cs-navy)' : 'transparent', color: actif ? '#fff' : 'var(--cs-mist)' }}
    >
      {libelle}
      {nombre !== undefined && <span className="text-[11px] font-bold opacity-60 tabular-nums">{nombre}</span>}
    </button>
  )
}
