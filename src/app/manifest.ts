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
    // Android Chrome (installed app): "Share to REKORA" sends the chosen
    // screenshot to the service worker, which hands it to Smart Payment
    // Capture. iOS Safari does not support share targets; iPhone uses the
    // gallery/file picker instead.
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        files: [{ name: "receipt", accept: ["image/*"] }],
      },
    },
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
