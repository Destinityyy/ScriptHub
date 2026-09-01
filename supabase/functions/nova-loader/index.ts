import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const BUCKET = "nova-script-source";
const encoder = new TextEncoder();

function response(body: string, status = 200, contentType = "text/plain; charset=utf-8") {
  return new Response(body, { status, headers: { "Content-Type": contentType, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
}
function errorResponse(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "DELIVERY_FAILED";
  return response(JSON.stringify({ error: message }), status, "application/json; charset=utf-8");
}
function decodeBase64(value: string) { const raw = atob(value); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
function base64(value: Uint8Array) { let raw = ""; for (const byte of value) raw += String.fromCharCode(byte); return btoa(raw); }
function masterKey() {
  const raw = Deno.env.get("NOVA_SOURCE_ENCRYPTION_KEY");
  if (!raw) throw new Error("SOURCE_STORAGE_NOT_CONFIGURED");
  const key = decodeBase64(raw);
  if (key.byteLength !== 32) throw new Error("SOURCE_STORAGE_NOT_CONFIGURED");
  return key;
}
async function cryptoKey(bytes: Uint8Array, usages: KeyUsage[]) { return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, usages); }
async function decrypt(payload: Uint8Array, envelope: string) {
  const metadata = JSON.parse(envelope);
  if (metadata?.v !== 1 || payload.byteLength <= 12) throw new Error("SOURCE_STORAGE_CORRUPT");
  const dataKey = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: decodeBase64(metadata.wrappingIv) }, await cryptoKey(masterKey(), ["decrypt"]), decodeBase64(metadata.wrappedKey)));
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: payload.slice(0, 12) }, await cryptoKey(dataKey, ["decrypt"]), payload.slice(12)));
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return response("", 204);
    if (req.method !== "GET") return errorResponse(new Error("METHOD_NOT_ALLOWED"), 405);
    try {
      const url = new URL(req.url);
      const pathParts = url.pathname.split("/").filter(Boolean).slice(-2).map(decodeURIComponent);
      if (!pathParts.length) throw new Error("LOADER_NOT_FOUND");
      const slug = pathParts[0].replace(/\.lua$/, "");
      const keyFromPath = pathParts.length > 1 && pathParts[1] ? pathParts[1].replace(/\.lua$/, "") : null;
      const key = keyFromPath || url.searchParams.get("key") || req.headers.get("x-nova-key");
      const discordId = url.searchParams.get("discord_id") || req.headers.get("x-discord-id");
      const deviceId = url.searchParams.get("device_id") || req.headers.get("x-device-id");
      const { data, error } = await ctx.supabaseAdmin.rpc("nova_validate_loader_request", { p_loader_slug: slug, p_key: key, p_discord_id: discordId, p_device_id: deviceId });
      if (error) throw new Error(error.message);
      const version = Array.isArray(data) ? data[0] : data;
      if (!version) throw new Error("SOURCE_VERSION_NOT_FOUND");
      const { data: encrypted, error: storageError } = await ctx.supabaseAdmin.storage.from(BUCKET).download(version.storage_path);
      if (storageError || !encrypted) throw new Error(storageError?.message || "SOURCE_STORAGE_NOT_FOUND");
      const source = await decrypt(new Uint8Array(await encrypted.arrayBuffer()), version.encrypted_storage_key);
      return response(new TextDecoder().decode(source));
    } catch (error) {
      const message = error instanceof Error ? error.message : "DELIVERY_FAILED";
      const status = message === "LOADER_NOT_FOUND" || message === "SOURCE_VERSION_NOT_FOUND" ? 404 : message === "KEY_REQUIRED" || message.includes("KEY") || message.includes("DEVICE") || message.includes("EXECUTION") ? 403 : 400;
      return errorResponse(error, status);
    }
  }),
};
