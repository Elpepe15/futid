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
  // Browser sends OPTIONS before the authenticated POST request.
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const access = await requireAdmin(req);
    if ("error" in access) return access.error;
    const { adminClient } = access;

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Format data request tidak valid." }, 400);
    }

    const full_name = String(body.full_name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const nis = body.nis ? String(body.nis).trim() : null;
    const role = ["student", "counselor", "admin"].includes(String(body.role))
      ? String(body.role) : "student";

    if (full_name.length < 2 || full_name.length > 120) {
      return json({ error: "Nama lengkap harus terdiri dari 2–120 karakter." }, 400);
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return json({ error: "Format email tidak valid." }, 400);
    }
    if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
      return json({ error: "Password minimal 8 karakter dan maksimal 72 byte." }, 400);
    }

    const { data, error } = await adminClient.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { full_name, nis },
    });
    if (error || !data.user) {
      return json({ error: error?.message ?? "Gagal membuat akun." }, 400);
    }

    // A database trigger may have created the profile with the default student role.
    const { error: profileError } = await adminClient.from("profiles").upsert({
      id: data.user.id, full_name, email, nis, role,
    }, { onConflict: "id" });

    if (profileError) {
      await adminClient.auth.admin.deleteUser(data.user.id);
      return json({ error: `Profil gagal disimpan: ${profileError.message}` }, 400);
    }

    return json({ ok: true, user_id: data.user.id });
  } catch (error) {
    console.error("admin-create-user:", error);
    return json({ error: error instanceof Error ? error.message : "Terjadi kesalahan server." }, 500);
  }
});
