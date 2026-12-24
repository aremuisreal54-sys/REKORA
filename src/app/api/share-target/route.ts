import { NextResponse } from "next/server";
import { authorizeAiRequest } from "@/lib/ai/auth";
import { storeSharedImage, takeSharedImage } from "@/lib/ai/share-handoff";
import { reportError } from "@/lib/monitoring";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 4.5 * 1024 * 1024;

/** Android Chrome PWA share target: receives the user-shared receipt screenshot. */
export async function POST(request: Request) {
  try {
    await authorizeAiRequest(request, "payment");
  } catch (error) {
    reportError(error, { source: "share-target-auth" });
    return NextResponse.json({ error: "Could not verify your session." }, { status: 500 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid shared content." }, { status: 400 });
  }

  const file = form.get("receipt");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Share an image file to import a payment receipt." },
      { status: 400 }
    );
  }
  if (!ALLOWED_TYPES.has(file.type) || file.size > MAX_FILE_BYTES || file.size === 0) {
    return NextResponse.json(
      { error: "Please share a JPEG, PNG or WebP image under 4.5 MB." },
      { status: 400 }
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const token = storeSharedImage(
    bytes.toString("base64"),
    file.type as "image/jpeg" | "image/png" | "image/webp"
  );
  const redirect = new URL("/", request.url);
  redirect.searchParams.set("capture", token);
  return NextResponse.redirect(redirect, 303);
}

/** One-time pickup of the shared image by the open REKORA sheet. */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const entry = takeSharedImage(token);
  if (!entry) {
    return NextResponse.json(
      { error: "That shared screenshot expired. Please share or import it again." },
      { status: 404 }
    );
  }
  return NextResponse.json(entry, {
    headers: { "Cache-Control": "no-store" },
  });
}
