import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userError } = await callerClient.auth.getUser();
  if (userError || !user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const adminClient = createClient(url, serviceKey);
  const { data: profile } = await adminClient.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return Response.json({ error: "Hanya Admin yang dapat membuat akun." }, { status: 403 });

  const body = await req.json();
  const full_name = String(body.full_name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const nis = body.nis ? String(body.nis).trim() : null;
  const role = ["student", "counselor", "admin"].includes(body.role) ? body.role : "student";
  if (full_name.length < 2 || full_name.length > 120) return Response.json({ error: "Nama lengkap minimal 2 karakter." }, { status: 400 });
  if (!/^\S+@\S+\.\S+$/.test(email)) return Response.json({ error: "Format email tidak valid." }, { status: 400 });
  if (password.length < 8 || new TextEncoder().encode(password).length > 72) return Response.json({ error: "Password minimal 8 karakter dan maksimal 72 byte." }, { status: 400 });

  const { data, error } = await adminClient.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { full_name, nis }
  });
  if (error || !data.user) return Response.json({ error: error?.message || "Gagal membuat akun." }, { status: 400 });
  const { error: profileError } = await adminClient.from("profiles").update({ full_name, email, nis, role }).eq("id", data.user.id);
  if (profileError) {
    await adminClient.auth.admin.deleteUser(data.user.id);
    return Response.json({ error: profileError.message }, { status: 400 });
  }
  return Response.json({ ok: true, user_id: data.user.id });
});
