import React from 'react'
import { Document } from '@react-pdf/renderer'
import { DiagnosticPayload, MarketData } from './types'
import { preparerRapport, type EntreeSommaire, type Rapport } from './rapport'
import { PageCouverture } from './pages/PageCouverture'
import { PageSynthese } from './pages/PageSynthese'
import { PageCashflow } from './pages/PageCashflow'
import { PageFinancement } from './pages/PageFinancement'
import { PageProjection } from './pages/PageProjection'
import { PageLeviers } from './pages/PageLeviers'
import { PageMarche } from './pages/PageMarche'
import { PageApropos } from './pages/PageApropos'
import { PageContact } from './pages/PageContact'
import { registerFonts } from '@/lib/pdf/common/fonts'
import { CONSEILLER } from './contact'

registerFonts()

interface DefinitionPage {
  titre: string
  desc: string
  rendu: (num: number, sommaire: EntreeSommaire[]) => React.ReactElement
}

/** Pages présentes pour ce prospect, dans l'ordre. Le sommaire et la numérotation s'en déduisent. */
function pagesDuRapport(r: Rapport): DefinitionPage[] {
  return [
    {
      titre: "L'essentiel",
      desc: '',
      rendu: (num, sommaire) => <PageSynthese key="synthese" r={r} num={num} sommaire={sommaire} />,
    },
    {
      titre: 'Chaque mois',
      desc: 'Où va votre loyer, ligne par ligne',
      rendu: (num) => <PageCashflow key="mois" r={r} num={num} />,
    },
    {
      titre: 'Votre financement',
      desc: r.avecCredit ? 'Coût du projet, crédit et mensualité' : 'Coût du projet et achat comptant',
      rendu: (num) => <PageFinancement key="financement" r={r} num={num} />,
    },
    ...(r.projection
      ? [{
          titre: 'Dans le temps',
          desc: 'Ce que vous possédez à la fin du crédit',
          rendu: (num: number) => <PageProjection key="projection" r={r} num={num} />,
        }]
      : []),
    ...(r.pistes.length > 0
      ? [{
          titre: r.comptePistes,
          desc: r.cashFlow < 0 ? 'Pour réduire votre effort mensuel' : 'Pour aller plus loin',
          rendu: (num: number) => <PageLeviers key="pistes" r={r} num={num} />,
        }]
      : []),
    ...(r.market.villeConnue
      ? [{
          titre: 'La ville',
          desc: `Votre projet face au marché de ${r.market.villeNom}`,
          rendu: (num: number) => <PageMarche key="ville" r={r} num={num} />,
        }]
      : []),
    {
      titre: 'Capsul',
      desc: 'Des projets livrés et notre façon de travailler',
      rendu: (num) => <PageApropos key="capsul" r={r} num={num} />,
    },
  ]
}

// `market` : comparatif marché de la ville du projet, lu dans le catalogue par la
// route (chargerMarketData) avant le rendu, react-pdf ne gérant pas l'asynchrone.
export function DiagnosticDocument({ payload, market }: { payload: DiagnosticPayload; market: MarketData }) {
  const r = preparerRapport(payload, market)
  const pages = pagesDuRapport(r)
  // Couverture = page 1, puis les pages ci-dessus, puis la page de contact
  const sommaire: EntreeSommaire[] = [
    ...pages.slice(1).map((page, i) => ({ num: i + 3, titre: page.titre, desc: page.desc })),
    { num: pages.length + 2, titre: 'Parlons de votre projet', desc: `Un échange de 15 minutes avec ${CONSEILLER.prenom}` },
  ]

  return (
    <Document title={`Rapport de rentabilité Capsul · ${r.prenom}`} author="Capsul France">
      <PageCouverture r={r} />
      {pages.map((page, i) => page.rendu(i + 2, sommaire))}
      <PageContact r={r} />
    </Document>
  )
}
