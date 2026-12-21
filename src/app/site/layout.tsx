import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";

export const metadata: Metadata = {
  title: "REKORA — Your business, in good hands",
  description:
    "Record every sale and payment in a few taps, so you always know who still owes you and how much. Built for online vendors in Nigeria.",
  openGraph: {
    title: "REKORA — Your business, in good hands",
    description:
      "Record every sale and payment in a few taps. Always know who owes you and how much.",
    type: "website",
  },
};

export default function SiteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-screen bg-[#f8fbf9]">
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}
