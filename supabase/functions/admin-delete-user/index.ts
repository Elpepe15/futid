import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function getEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Environment variable ${name} belum tersedia.`);
  return value;
}

async function requireAdmin(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { error: json({ error: "Sesi login tidak ditemukan. Silakan login ulang." }, 401) };
  }

  const url = getEnv("SUPABASE_URL");
  const anonKey = getEnv("SUPABASE_ANON_KEY");
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
  const callerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: userError } = await callerClient.auth.getUser();
  if (userError || !user) {
    return { error: json({ error: "Sesi tidak valid atau sudah berakhir. Silakan login ulang." }, 401) };
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile, error: profileError } = await adminClient
    .from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError) {
    return { error: json({ error: "Gagal memeriksa hak akses admin." }, 500) };
  }
  if (profile?.role !== "admin") {
    return { error: json({ error: "Hanya Admin yang dapat melakukan tindakan ini." }, 403) };
  }
  return { adminClient, user };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const access = await requireAdmin(req);
    if ("error" in access) return access.error;
    const { adminClient, user } = access;

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Format data request tidak valid." }, 400);
    }

    const user_id = String(body.user_id ?? "").trim();
    if (!user_id) return json({ error: "ID akun wajib diisi." }, 400);
    if (user_id === user.id) return json({ error: "Akun admin yang sedang digunakan tidak dapat dihapus." }, 400);

    const { data: target, error: targetError } = await adminClient.auth.admin.getUserById(user_id);
    if (targetError || !target.user) return json({ error: "Akun tidak ditemukan." }, 404);

    const { error } = await adminClient.auth.admin.deleteUser(user_id);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  } catch (error) {
    console.error("admin-delete-user:", error);
    return json({ error: error instanceof Error ? error.message : "Terjadi kesalahan server." }, 500);
  }
});
