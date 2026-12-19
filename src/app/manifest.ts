import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "REKORA — Your business, in good hands",
    short_name: "REKORA",
    description:
      "Record every sale and payment in a few taps so you always know who owes you and how much.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFF4E5",
    theme_color: "#176B52",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
