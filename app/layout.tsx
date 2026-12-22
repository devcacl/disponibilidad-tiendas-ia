import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Base del proyecto", description: "Panel de datos con asistente de IA" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="bg-slate-50 font-sans antialiased">{children}</body>
    </html>
  );
}
