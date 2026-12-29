import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import "./globals.css";

// Kept in the project: fetching them from Google sometimes failed the build.
const archivo = localFont({
  src: [
    { path: "./fonts/archivo-400.woff2", weight: "400" },
    { path: "./fonts/archivo-500.woff2", weight: "500" },
    { path: "./fonts/archivo-600.woff2", weight: "600" },
    { path: "./fonts/archivo-700.woff2", weight: "700" },
  ],
  variable: "--font-archivo",
});

const sairaCondensed = localFont({
  src: [
    { path: "./fonts/saira-condensed-500.woff2", weight: "500" },
    { path: "./fonts/saira-condensed-600.woff2", weight: "600" },
    { path: "./fonts/saira-condensed-700.woff2", weight: "700" },
  ],
  variable: "--font-saira",
});

export const metadata: Metadata = {
  // metadataBase makes the generated OG image resolve to an absolute URL, which
  // link previews require. Vercel sets VERCEL_URL on every deployment.
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ??
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  ),
  title: {
    default: "The Tipping Post",
    template: "%s · The Tipping Post",
  },
  description: "Tip every match of all four majors. Each slam runs as its own competition.",
  applicationName: "The Tipping Post",
  openGraph: {
    title: "The Tipping Post",
    description: "Tip every match of all four majors. Each slam runs as its own competition.",
    siteName: "The Tipping Post",
    type: "website",
    locale: "en_AU",
  },
  twitter: {
    card: "summary_large_image",
    title: "The Tipping Post",
    description: "Tip every match of all four majors. Each slam runs as its own competition.",
  },
  appleWebApp: {
    capable: true,
    title: "Tipping Post",
    statusBarStyle: "black-translucent",
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#00308F",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${archivo.variable} ${sairaCondensed.variable} h-full antialiased scroll-smooth`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col" style={{ fontFamily: "var(--font-archivo), system-ui, sans-serif" }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
