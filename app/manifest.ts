import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Savor",
    short_name: "Savor",
    description: "Seasonal, feel-good food from neighborhood kitchens, delivered with care.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3f5f2",
    theme_color: "#1f3a2c",
    lang: "en",
    categories: ["food", "lifestyle", "shopping"],
    icons: [
      {
        src: "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any"
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable"
      }
    ]
  };
}
