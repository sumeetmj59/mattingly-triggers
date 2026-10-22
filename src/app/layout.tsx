import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import { StoreProvider } from "@/lib/store";
import "./globals.css";

/**
 * Montserrat is the Mattingly face. It is loaded here once, self hosted by
 * Next, so no network request goes to Google at runtime and no flash of a
 * fallback face appears on a slow Geelong connection.
 */
const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-montserrat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Triggers, Mattingly",
  description:
    "Six Australian public registers, scanned every morning, filtered to mid market industrial companies that just changed.",
  icons: { icon: "/brand/favicon.png" },
};

export const viewport: Viewport = {
  themeColor: "#101820",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    /*
     * suppressHydrationWarning sits on the html and body elements and nowhere
     * else, on purpose.
     *
     * Browser extensions write attributes onto these two elements before React
     * hydrates. The one on this machine adds data-qb-installed, so the server
     * HTML and the client tree disagree on an attribute React never wrote, and
     * Next throws a full screen error over a working app.
     *
     * It goes on both because which of the two an extension picks is the
     * extension's choice, not ours. Putting it on body alone left the error
     * standing once already.
     *
     * The suppression is one level deep by design. It compares nothing on these
     * two elements and everything inside them, so a real mismatch in our own
     * markup still fails loudly, which is the whole point of the check.
     */
    <html
      lang="en-AU"
      className={montserrat.variable}
      suppressHydrationWarning
    >
      <body suppressHydrationWarning>
        <StoreProvider>{children}</StoreProvider>
      </body>
    </html>
  );
}
