import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Collector Archive · Gestor de Colecciones",
    short_name: "Collector",
    description:
      "Archivo visual de colecciones, wishlist, compras mensuales y tienda propia con tarjeta RFID.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#f6f3ee",
    theme_color: "#f6f3ee",
    lang: "es",
    dir: "ltr",
    categories: ["lifestyle", "shopping", "utilities", "entertainment"],
    icons: [
      {
        src: "/icons/orbit-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/orbit-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/orbit-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/orbit-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Mi Colección",
        short_name: "Colección",
        description: "Abrir tus piezas guardadas y expuestas",
        url: "/?section=collection",
        icons: [
          {
            src: "/icons/orbit-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Wishlist visual",
        short_name: "Wishlist",
        description: "Ver tu muro visual de deseos y griales",
        url: "/?section=wishlist",
        icons: [
          {
            src: "/icons/orbit-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Compras del mes",
        short_name: "Compras",
        description: "Revisar gastos y compras mensuales",
        url: "/?section=purchases",
        icons: [
          {
            src: "/icons/orbit-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Subir mis fotos",
        short_name: "Subir fotos",
        description: "Añadir fotos reales desde el teléfono",
        url: "/?action=upload",
        icons: [
          {
            src: "/icons/orbit-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
    ],
  };
}
