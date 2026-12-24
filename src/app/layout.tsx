import type { Metadata, Viewport } from "next";
import {
  AssistantProvider,
  CaptureHandoff,
} from "@/components/assistant-provider";
import { SaleModalProvider } from "@/components/sale-modal-provider";
import { SwRegister } from "@/components/sw-register";
import { Telemetry } from "@/components/telemetry";
import "./globals.css";

export const metadata: Metadata = {
  title: "REKORA — Your business, in good hands",
  description:
    "Record every sale and payment in a few taps so you always know who owes you and how much.",
  applicationName: "REKORA",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#176B52",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-mint selection:text-charcoal">
        <Telemetry />
        <SwRegister />
        <AssistantProvider>
          <CaptureHandoff />
          <SaleModalProvider>{children}</SaleModalProvider>
        </AssistantProvider>
      </body>
    </html>
  );
}
