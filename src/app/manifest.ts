import type { MetadataRoute } from "next";

/**
 * Web App Manifest (Next 16 serves this at /manifest.webmanifest). Makes Lotline
 * installable as a PWA. `theme_color` / `background_color` match the ink-950
 * app background (globals.css: --color-ink-950 = #06080c) so the standalone
 * shell and splash read as the same dark cinematic surface.
 *
 * NOTE: the referenced icons — public/icon-192.png and public/icon-512.png —
 * still need to be added to public/ for install prompts to show an icon.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lotline",
    short_name: "Lotline",
    description:
      "Property intelligence for real estate agents — comps, property tax, investment math, remodel estimates, and an AI Concierge in one cinematic workspace.",
    start_url: "/",
    display: "standalone",
    theme_color: "#06080c",
    background_color: "#06080c",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
