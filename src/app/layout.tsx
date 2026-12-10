import { Noto_Serif_JP, UnifrakturCook } from "next/font/google";
import "@/app/globals.css";
import ThornsBackground from "@/components/ThornsBackground";
import Link from "next/link";
import { Metadata } from "next";
import SecretMessage from "@/components/SecretMessage";

const notoSerif = Noto_Serif_JP({
  subsets: ["latin"],
  preload: true,
  variable: "--font-noto-serif-jp"
});

const unifrakturCook = UnifrakturCook({
  weight: "700",
  subsets: ["latin"],
  variable: "--font-unifraktur-cook"
});

export const metadata: Metadata = {
  icons: "/images/favicon.ico"
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className={`${notoSerif.variable} ${unifrakturCook.variable}`}>
      <body className={`${notoSerif.className} min-h-svh flex flex-col`}>
        <ThornsBackground />
        <SecretMessage />
        {children}
        <footer className="flex flex-row space-x-3 mt-3 justify-center text-center font-display">
          <Link href="/policy">
            Copyright © {new Date().getFullYear()} Natakurage All rights &quot;reversed&quot;.
          </Link>
        </footer>
      </body>
    </html>
  );
}
