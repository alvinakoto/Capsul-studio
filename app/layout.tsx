import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import AppLayout from "@/components/layout/AppLayout";
import { suiviActif } from "@/lib/drapeauSuivi";
import { modeMails } from "@/lib/serveur/modeMails";

// Montserrat servie depuis le dépôt (app/fonts/, voir son README) : next/font/google la
// téléchargeait chez Google à chaque construction, et une construction Vercel a échoué faute
// de pouvoir la joindre (9 décembre 2026). Même jeu de caractères (latin) et mêmes graisses.
const montserrat = localFont({
  variable: "--font-montserrat",
  src: [
    { path: "./fonts/Montserrat-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Montserrat-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Montserrat-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "./fonts/Montserrat-Bold.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Montserrat-ExtraBold.woff2", weight: "800", style: "normal" },
  ],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Capsul Studio",
  description: "Outil interne d'analyse d'investissement locatif",
};

// viewport-fit=cover : la page occupe tout l'écran de l'iPhone, les barres fixes
// se décalent elles-mêmes avec env(safe-area-inset-*). Zoom laissé libre.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F7F5F1",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Drapeau SUIVI_ACTIF (variable serveur) : navigation du suivi des clients, éteinte par défaut. `data-suivi` règle
  // aussi les tailles et les contrastes des classes partagées (globals.css)
  const suivi = suiviActif();
  return (
    <html lang="fr" className={`${montserrat.variable} h-full antialiased`} data-suivi={suivi ? "" : undefined}>
      <body className="min-h-full flex flex-col bg-capsul-ivory">
        <AppLayout suiviActif={suivi} mails={modeMails()}>{children}</AppLayout>
      </body>
    </html>
  );
}
