import { NextRequest } from "next/server";
import { requireMediaAccess } from "@/lib/server/media-access";
import { getSmallMediaPreview } from "@/lib/server/media-preview";

export async function GET(req: NextRequest) {
  try {
    const src = req.nextUrl.searchParams.get("url") ?? "";
    const path = src.split(/[?#]/, 1)[0];
    const key = path.startsWith("/media/") ? path.slice(7) : path.startsWith("/uploads/") ? path.slice(1) : "";
    if (!key || key.includes("\\") || key.split("/").some(part => !part || part === "." || part === "..")) return new Response(null, { status: 404 });
    const asset = await requireMediaAccess(req, key);
    if (asset.clientEncrypted || asset.kind !== "image" || !asset.bucket || !asset.objectKey) return new Response(null, { status: 404 });
    const bytes = await getSmallMediaPreview(asset.bucket, asset.objectKey);
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "image/webp", "Cache-Control": "private, no-store", "Vary": "Cookie",
      "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
    } });
  } catch { return new Response(null, { status: 404 }); }
}
