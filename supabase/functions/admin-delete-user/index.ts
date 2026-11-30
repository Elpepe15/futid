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
  if (profile?.role !== "admin") return Response.json({ error: "Hanya Admin yang dapat menghapus akun." }, { status: 403 });

  const { user_id } = await req.json();
  if (!user_id || user_id === user.id) return Response.json({ error: "ID akun tidak valid." }, { status: 400 });
  const { error } = await adminClient.auth.admin.deleteUser(user_id);
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ ok: true });
});
