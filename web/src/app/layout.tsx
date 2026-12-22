import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  axes: ["wdth"], variable: "--font-archivo", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Air Canvas",
  description: "Draw in the air with your finger, and solve handwritten maths with AI.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
