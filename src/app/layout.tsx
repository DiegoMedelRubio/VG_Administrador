import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";

// La app es privada (con login): nada se pre-genera en el build.
// Así el build no intenta prerenderizar páginas que usan Supabase.
export const dynamic = "force-dynamic";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Vilgoa · Gestión",
  description: "Gestión integral de Vilgoa — pedidos, gastos, facturas y taller.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Vilgoa", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#08090e",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={inter.variable}>
      <body className="app-bg min-h-screen font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
