/* Future.id — Supabase client */
(() => {
  const config = window.FUTURE_SUPABASE || {};
  if (!config.url || !config.anonKey || config.url.includes("YOUR_PROJECT")) {
    console.error("Konfigurasi Supabase belum diisi di assets/supabase-config.js");
    window.futureAPI = null;
    return;
  }
  const client = window.supabase.createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  class Query {
    constructor(table) {
      this.table = table; this.action = "select"; this.payload = null;
      this.filters = []; this.sort = null; this.one = false; this.wantCount = false;
    }
    select(columns = "*") { this.columns = columns; if (this.action === "select") this.action = "select"; return this; }
    count() { this.wantCount = true; return this; }
    insert(data) { this.action = "insert"; this.payload = data; return this; }
    update(data) { this.action = "update"; this.payload = data; return this; }
    delete() { this.action = "delete"; return this; }
    eq(column, value) { this.filters.push([column, value]); return this; }
    order(column, opts = {}) { this.sort = [column, opts.ascending !== false]; return this; }
    single() { this.one = true; return this; }
    async execute() {
      let q;
      if (this.action === "insert") q = client.from(this.table).insert(this.payload).select(this.columns || "*");
      else if (this.action === "update") q = client.from(this.table).update(this.payload).select(this.columns || "*");
      else if (this.action === "delete") q = client.from(this.table).delete().select(this.columns || "*");
      else if (this.wantCount) q = client.from(this.table).select("id", { count: "exact", head: true });
      else q = client.from(this.table).select(this.columns || "*");
      for (const [column, value] of this.filters) q = q.eq(column, value);
      if (this.sort && !this.wantCount) q = q.order(this.sort[0], { ascending: this.sort[1] });
      if (this.one && !this.wantCount) q = q.maybeSingle();
      const result = await q;
      if (result.error) return { data: null, error: result.error };
      return { data: this.wantCount ? (result.count || 0) : result.data, error: null };
    }
    then(resolve, reject) { return this.execute().then(resolve, reject); }
  }
  window.futureAPI = {
    from(table) { return new Query(table); },
    auth: client.auth,
    client
  };
  window.db = client;
})();
