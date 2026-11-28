import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ScalePodsTooltipProvider } from "@/components/ui/Tooltip";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ScalePods | Sales Pod Outreach Engine",
  description: "Enterprise cold email automation, multi-inbox rotation, and Unibox CRM",
  icons: {
    icon: "/brand/scalepods-icon.png",
    apple: "/brand/scalepods-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-[#09090B] text-zinc-100 font-sans antialiased selection:bg-blue-600/30 selection:text-white min-h-screen">
        <ScalePodsTooltipProvider>{children}</ScalePodsTooltipProvider>
      </body>
    </html>
  );
}
