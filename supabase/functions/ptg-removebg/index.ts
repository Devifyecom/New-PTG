// PrintToGift background remover: Supabase Edge Function (Deno) that proxies to remove.bg.
// POST multipart/form-data { file }  ->  200 image/png (transparent cut-out)  |  JSON { error } on failure.
//
// Secrets (supabase secrets set ...):
//   REMOVE_BG_API_KEY     required, your remove.bg API key (never put it in the theme)
//   PTG_ALLOWED_ORIGINS   recommended, comma-separated, e.g. https://printtogift.com,https://tpbrgg-ky.myshopify.com
//
// Each successful call spends remove.bg credits. Customer photos are sent to remove.bg to be processed.

const MAX_BYTES = 10 * 1024 * 1024;
const allowed = (Deno.env.get("PTG_ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

function cors(origin: string | null): Record<string, string> {
  const ok = !allowed.length || (origin && allowed.includes(origin));
  return {
    "Access-Control-Allow-Origin": ok && origin ? origin : allowed[0] ?? "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Vary": "Origin",
  };
}
const json = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

// Only real images: check magic bytes, not the client-supplied type.
function isImage(b: Uint8Array): boolean {
  const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const webp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  return jpg || png || webp;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const h = cors(origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);
  if (allowed.length && (!origin || !allowed.includes(origin))) return json({ error: "Origin not allowed" }, 403, h);

  const key = Deno.env.get("REMOVE_BG_API_KEY");
  if (!key) return json({ error: "Background remover is not configured." }, 503, h);

  let file: File | null = null;
  try { file = (await req.formData()).get("file") as File | null; } catch { /* fall through */ }
  if (!file || typeof file === "string") return json({ error: "Please send an image." }, 400, h);
  if (file.size > MAX_BYTES) return json({ error: "That photo is too large (max 10 MB)." }, 413, h);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isImage(bytes)) return json({ error: "Only JPG, PNG or WEBP photos are supported." }, 415, h);

  const fd = new FormData();
  fd.append("image_file", new Blob([bytes], { type: file.type || "image/jpeg" }), "photo");
  fd.append("size", "auto");
  fd.append("format", "png");

  const res = await fetch("https://api.remove.bg/v1.0/removebg", { method: "POST", headers: { "X-Api-Key": key }, body: fd });
  if (!res.ok) {
    // 402 = out of credits, 400 = remove.bg could not find a subject, 429 = rate limited
    const msg = res.status === 402 ? "Background remover is out of credits. Please try again later."
      : res.status === 400 ? "We could not find a clear subject in that photo."
      : res.status === 429 ? "Too many requests. Please wait a moment and try again."
      : "Background removal failed. Please try again.";
    return json({ error: msg }, res.status === 402 ? 503 : res.status === 400 ? 422 : 502, h);
  }
  return new Response(await res.arrayBuffer(), { status: 200, headers: { ...h, "Content-Type": "image/png", "Cache-Control": "no-store" } });
});
