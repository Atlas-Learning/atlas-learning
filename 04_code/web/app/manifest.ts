import type { MetadataRoute } from "next";

// Icônes d'app du kit V02 (lot F2). `icon.svg` et `apple-icon.png` à côté de ce fichier
// fournissent le favicon et l'icône iOS.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Atlas Learning",
    short_name: "Atlas",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f3ee",
    theme_color: "#1f3f77",
    icons: [
      { src: "/kit/V02/F2/maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/kit/V02/F2/ios.png", sizes: "1024x1024", type: "image/png", purpose: "any" },
    ],
  };
}
