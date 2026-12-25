import { Fragment } from 'react'

// Nom d'un client ou d'un partenaire, adresse : « Alexandre/Claire/Antoine » se coupe après une barre, jamais au milieu
// d'un prénom. Un navigateur ne coupe pas après « / » : la règle overflow-wrap:anywhere prenait alors la première lettre
// venue. Elle reste, pour un mot vraiment trop long. Rien n'est ajouté au texte : ni copié, ni lu à voix haute.

export function Nom({ children: texte }: { children: string }) {
  const morceaux = texte.split(/([/\\|+&_]+)/)   // les séparateurs sont aux rangs impairs
  return morceaux.map((m, i) => <Fragment key={i}>{m}{i % 2 === 1 && <wbr />}</Fragment>)
}
