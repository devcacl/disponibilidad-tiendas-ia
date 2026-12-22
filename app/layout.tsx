import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rappid · Disponibilidad de tiendas",
  description: "Dashboard de disponibilidad de tiendas con asistente de IA. Prototipo para prueba técnica.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
