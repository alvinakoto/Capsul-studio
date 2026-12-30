import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Racine explicite : évite que Next remonte sur un package-lock.json parasite
  // situé au-dessus du projet (ex. dans le dossier personnel) et se trompe de workspace.
  turbopack: {
    root: __dirname,
  },
  // Vignettes du dashboard : les photos Supabase (souvent plusieurs Mo) sont
  // redimensionnées et converties par l'optimiseur d'images de Next/Vercel.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'atgedsxwrbatrntupuwe.supabase.co', pathname: '/storage/v1/object/public/project-images/**' },
      // Écran Villes : photos de bandeau et cartes des quartiers du catalogue
      { protocol: 'https', hostname: 'atgedsxwrbatrntupuwe.supabase.co', pathname: '/storage/v1/object/public/villes/**' },
    ],
  },
  // Rapport du simulateur : photos allégées lues sur le disque au moment du rendu
  // (nom de fichier calculé, que le traçage automatique ne voit pas toujours). Les
  // polices et les fonds navy, chemins écrits en dur, sont déjà tracés.
  outputFileTracingIncludes: {
    '/api/diagnostic-pdf': ['./public/rapport/**/*'],
    // Fiche de critères vierge, jointe aux mails
    '/api/mails/fiches': ['./lib/pdf/formulaires/*.pdf'],
  },
};

export default nextConfig;
