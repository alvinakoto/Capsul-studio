# Police de l'interface

Montserrat, version 9.000 (Copyright 2011 The Montserrat Project Authors, https://github.com/JulietaUla/Montserrat), sous licence SIL Open Font License 1.1 (https://openfontlicense.org). Le copyright et le texte de la licence restent dans les métadonnées de chaque fichier.

Chargée par `next/font/local` dans `app/layout.tsx`, sans aucun appel à Google pendant la construction : `next/font/google` téléchargeait la police à chaque construction, et une construction Vercel a échoué le 9 décembre 2026 faute de pouvoir joindre Google Fonts.

Les fichiers viennent des TTF de `public/fonts/` (ceux des PDF), réduits au jeu « latin » de Google Fonts, celui que `next/font/google` préchargeait, et convertis en WOFF2 (environ 29 Ko par graisse) :

```bash
pip install fonttools brotli
for w in Regular Medium SemiBold Bold ExtraBold; do
  pyftsubset public/fonts/Montserrat-$w.ttf \
    --unicodes="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" \
    --layout-features='*' --name-IDs='*' --flavor=woff2 \
    --output-file=app/fonts/Montserrat-$w.woff2
done
```

Un caractère hors de ce jeu (lettres d'Europe centrale comme ł ou ş, cyrillique, la plupart des flèches) s'affiche dans la police de repli. Aucun des 721 noms et intitulés lus dans Notion le 9 décembre 2026 n'en contenait.
