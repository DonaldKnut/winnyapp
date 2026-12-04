import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import { ToastProvider } from "@/app/components/toast-provider";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Savor",
    template: "%s · Savor"
  },
  description: "Seasonal, feel-good food from neighborhood kitchens, delivered with care.",
  applicationName: "Savor",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Savor"
  },
  formatDetection: {
    telephone: false
  },
  icons: {
    icon: [{ url: "/icons/icon-192.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/icon-192.svg" }]
  },
  openGraph: {
    title: "Savor",
    description: "Seasonal, feel-good food from neighborhood kitchens, delivered with care.",
    type: "website"
  }
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#1f3a2c" }
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col app-shell">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
