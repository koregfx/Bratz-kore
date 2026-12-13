import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  Chakra_Petch,
  Cinzel,
  Cormorant_Garamond,
  DM_Sans,
  Fraunces,
  Fredoka,
  IBM_Plex_Mono,
  JetBrains_Mono,
  Newsreader,
  Quicksand,
  Space_Grotesk,
} from "next/font/google";
import "./globals.css";
import "./mobile.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dm-sans",
});

const ibmMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-mono",
});

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  preload: false,
  display: "swap",
  variable: "--font-fredoka",
});

const quicksand = Quicksand({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  preload: false,
  display: "swap",
  variable: "--font-quicksand",
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  preload: false,
  display: "swap",
  variable: "--font-bricolage",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  preload: false,
  display: "swap",
  variable: "--font-fraunces",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  preload: false,
  display: "swap",
  variable: "--font-space-grotesk",
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  preload: false,
  display: "swap",
  variable: "--font-cormorant",
});

const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  preload: false,
  display: "swap",
  variable: "--font-cinzel",
});

const chakraPetch = Chakra_Petch({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  preload: false,
  display: "swap",
  variable: "--font-chakra-petch",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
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
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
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
            __html: `(function(){try{var r=localStorage.getItem("dolls_registry_prefs_v1");if(!r)return;var p=JSON.parse(r);var t=(p&&typeof p.themeAccent==="string"?p.themeAccent:"").trim().toLowerCase();var m={bratz:"crimson",monster:"violet",neon:"teal"};t=m[t]||t;var v=["crimson","y2k-pink","violet","teal","matcha","amber","slate","obsidian","monster-night","cyber-teal"];if(v.indexOf(t)!==-1){document.documentElement.dataset.theme=t;}}catch(e){}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
