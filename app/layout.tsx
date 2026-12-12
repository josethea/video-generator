import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "mytake·ai",
  description: "De tu narración a un video listo para YouTube",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <header className="h-14 border-b border-white/10 flex items-center px-5 gap-6 bg-[#0d0e14]">
          <Link href="/" className="font-semibold tracking-tight text-lg">
            mytake<span className="text-amber-400">·</span>ai
          </Link>
          <nav className="flex gap-4 text-sm text-white/60">
            <Link href="/" className="hover:text-white">Canales y videos</Link>
            <Link href="/canales/nuevo" className="hover:text-white">Nuevo canal</Link>
            <Link href="/marca" className="hover:text-white">Marca por defecto</Link>
          </nav>
          <Link
            href="/proyectos/nuevo"
            className="ml-auto text-sm bg-amber-400 text-black font-medium rounded-md px-3 py-1.5 hover:bg-amber-300"
          >
            + Nuevo video
          </Link>
        </header>
        {children}
      </body>
    </html>
  );
}
