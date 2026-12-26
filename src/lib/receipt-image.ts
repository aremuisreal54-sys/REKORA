"use client";

import { useState } from "react";

export const RECEIPT_MAX_EDGE_PX = 1600;
export const RECEIPT_JPEG_QUALITY = 0.82;
/** Matches the server cap in /api/ai/extract-payment with headroom for JSON. */
export const RECEIPT_MAX_BASE64_LENGTH = 2_800_000;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;

/**
 * Decodes an image the owner picked and re-encodes it as a downscaled JPEG.
 * Phone screenshots are routinely 3–8 MB PNGs; sending them raw would be slow
 * on mobile data and can exceed the server's request limit. Re-encoding also
 * normalises formats the server does not accept (e.g. HEIC photos on iPhone).
 *
 * The image never leaves the device except as the prepared JPEG sent for
 * extraction. Returns null when the browser cannot decode the file.
 */
export async function prepareReceiptImage(
  file: File
): Promise<{
  base64: string;
  mimeType: "image/jpeg";
  width: number;
  height: number;
} | null> {
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error(
      "That image is too large to open. Please take a smaller screenshot."
    );
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const scale = Math.min(
      1,
      RECEIPT_MAX_EDGE_PX / Math.max(image.naturalWidth, image.naturalHeight)
    );
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", RECEIPT_JPEG_QUALITY)
    );
    if (!blob) return null;
    const base64 = await blobToBase64(blob);
    if (base64.length > RECEIPT_MAX_BASE64_LENGTH) {
      throw new Error(
        "That screenshot is too detailed to send. Please crop it to the receipt and try again."
      );
    }
    return { base64, mimeType: "image/jpeg", width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("We couldn't open that image. Please try another screenshot."));
    image.src = url;
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(blob);
  });
}

/** Small inline preview of the prepared image, revoked by the caller. */
export function useObjectUrl() {
  const [url, setUrl] = useState<string | null>(null);
  return {
    url,
    set(blob: Blob | null) {
      setUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return blob ? URL.createObjectURL(blob) : null;
      });
    },
  };
}
