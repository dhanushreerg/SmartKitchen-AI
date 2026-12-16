import { GlobalNavbar } from "@/components/layout/global-navbar";
import { AppMotionProvider } from "@/components/shared/motion";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "SmartKitchen AI — Your Ingredients. Your Choices. Your Next Delicious Meal.",
  description:
    "Turn everyday ingredients into delicious meals with AI. Discover personalized recipes, reduce food waste, customize your meals and make smarter decisions in your kitchen.",
};

/**
 * Root layout: one global navigation bar and one main landmark for every route.
 * There is no sidebar and no bottom navigation.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans text-ink antialiased">
        <AppMotionProvider>
          <GlobalNavbar />
          <main id="main-content" tabIndex={-1} className="min-h-[calc(100vh-4.5rem)] outline-none">
            {children}
          </main>
        </AppMotionProvider>
      </body>
    </html>
  );
}
