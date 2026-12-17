import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./mobile.css";

const newsreader = localFont({
  src: [
    { path: "./fonts/newsreader/newsreader-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/newsreader/newsreader-latin-wght-italic.woff2", weight: "400 700", style: "italic" },
  ],
  variable: "--font-newsreader",
});

const dmSans = localFont({
  src: [
    { path: "./fonts/dm-sans/dm-sans-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
  ],
  variable: "--font-dm-sans",
});

const ibmMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono/ibm-plex-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-ibm-mono",
});

const fredoka = localFont({
  src: [
    { path: "./fonts/fredoka/fredoka-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-fredoka",
});

const quicksand = localFont({
  src: [
    { path: "./fonts/quicksand/quicksand-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-quicksand",
});

const bricolage = localFont({
  src: [
    { path: "./fonts/bricolage-grotesque/bricolage-grotesque-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-bricolage",
});

const fraunces = localFont({
  src: [
    { path: "./fonts/fraunces/fraunces-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/fraunces/fraunces-latin-wght-italic.woff2", weight: "400 700", style: "italic" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-fraunces",
});

const spaceGrotesk = localFont({
  src: [
    { path: "./fonts/space-grotesk/space-grotesk-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-space-grotesk",
});

const cormorant = localFont({
  src: [
    { path: "./fonts/cormorant-garamond/cormorant-garamond-latin-wght-normal.woff2", weight: "500 700", style: "normal" },
    { path: "./fonts/cormorant-garamond/cormorant-garamond-latin-wght-italic.woff2", weight: "500 700", style: "italic" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-cormorant",
});

const cinzel = localFont({
  src: [
    { path: "./fonts/cinzel/cinzel-latin-wght-normal.woff2", weight: "500 700", style: "normal" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-cinzel",
});

const chakraPetch = localFont({
  src: [
    { path: "./fonts/chakra-petch/chakra-petch-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/chakra-petch/chakra-petch-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/chakra-petch/chakra-petch-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/chakra-petch/chakra-petch-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-chakra-petch",
});

const jetbrainsMono = localFont({
  src: [
    { path: "./fonts/jetbrains-mono/jetbrains-mono-latin-wght-normal.woff2", weight: "400 600", style: "normal" },
  ],
  preload: false,
  display: "swap",
  variable: "--font-jetbrains-mono",
});

const FONT_VARIABLES = [
  newsreader.variable,
  dmSans.variable,
  ibmMono.variable,
  fredoka.variable,
  quicksand.variable,
  bricolage.variable,
  fraunces.variable,
  spaceGrotesk.variable,
  cormorant.variable,
  cinzel.variable,
  chakraPetch.variable,
  jetbrainsMono.variable,
].join(" ");

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f6f3ee",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  applicationName: "Collector Archive",
  title: "Collector Archive · Gestor de Colecciones",
  description:
    "Archivo visual multi-colección con cuentas de usuario, importación de catálogos, objetivos, notas y preferencias guardadas en Supabase.",
  formatDetection: {
    telephone: false,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Collector",
  },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/orbit-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/orbit-apple-180.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={FONT_VARIABLES}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var r=localStorage.getItem("dolls_registry_prefs_v1");if(!r)return;var p=JSON.parse(r);var t=(p&&typeof p.themeAccent==="string"?p.themeAccent:"").trim().toLowerCase();var m={bratz:"crimson",monster:"violet",neon:"teal"};t=m[t]||t;var v=["orbit","orbit-night","crimson","y2k-pink","violet","teal","matcha","amber","slate","obsidian","monster-night","cyber-teal"];if(v.indexOf(t)!==-1){document.documentElement.dataset.theme=t;}}catch(e){}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
