# Future.id — Supabase Edition

Project frontend HTML/CSS/JavaScript dengan Supabase Auth dan Supabase Database (PostgreSQL + Row Level Security). Backend API PostgreSQL/Vercel versi lama sudah tidak digunakan.

## 1. Konfigurasi Supabase

1. Buat atau buka project di Supabase.
2. Buka **Project Settings → API**.
3. Salin **Project URL** dan **anon/public key**.
4. Isi keduanya pada `assets/supabase-config.js`:

```js
window.FUTURE_SUPABASE = {
  url: "https://PROJECT_ID.supabase.co",
  anonKey: "SUPABASE_ANON_PUBLIC_KEY"
};
```

Jangan pernah menaruh `service_role` key di frontend atau repository.

## 2. Siapkan database

Buka **SQL Editor** di Supabase, lalu jalankan seluruh isi `supabase-migration.sql`. Script membuat/melengkapi tabel:

- `profiles`
- `career_assessments`
- `career_plans`
- `consultation_requests`
- `career_resources`
- `career_fields`

Script juga memasang trigger pembuatan profil otomatis dari `auth.users`, kebijakan RLS, dan policy yang aman. Policy lama pada keenam tabel tersebut akan diganti agar tidak terjadi policy duplikat atau policy lama yang terlalu longgar.

## 3. Pendaftaran tanpa konfirmasi email

Karena alur yang digunakan adalah daftar dengan email dan langsung masuk:

1. Buka **Authentication → Providers → Email**.
2. Nonaktifkan **Confirm email**.
3. Simpan perubahan.

Registrasi publik selalu membuat role `student`. Untuk menetapkan Admin atau Guru BK, ubah kolom `role` pada `public.profiles` melalui SQL Editor atau akun Admin.

Contoh:

```sql
update public.profiles set role = 'admin' where email = 'admin@contoh.com';
update public.profiles set role = 'counselor' where email = 'bk@contoh.com';
```

## 4. Hapus akun melalui Supabase Edge Function

Aksi tambah dan hapus akun Admin memakai Supabase Auth Admin API di Edge Function. Akun yang dibuat Admin langsung dikonfirmasi/aktif; akun yang dihapus akan menghapus profil terkait melalui foreign key cascade. Deploy function:

```bash
supabase login
supabase link --project-ref PROJECT_REF
supabase functions deploy admin-delete-user
supabase functions deploy admin-create-user
```

Jangan mengirim service-role key ke browser. Edge Function memakai environment secrets Supabase.

## 5. Fitur yang tersedia

- Login dan registrasi email melalui Supabase Auth.
- Profil dibuat otomatis ketika pengguna mendaftar.
- Siswa dapat mengubah nama dan NIS pada menu **Edit akun**.
- Admin dapat membuat akun aktif (Siswa/Guru BK/Admin), mengubah nama, NIS, dan role pengguna, serta menghapus akun Auth.
- Siswa memilih Guru BK dari daftar akun dengan role `counselor` di database.
- Pengajuan konsultasi terhubung ke Guru BK pilihan melalui `counselor_id`.
- Eksplorasi karier berisi enam bidang lengkap dengan profesi, keterampilan, jurusan, langkah awal, dan peluang.
- RLS membatasi akses data siswa, Guru BK, dan Admin.

Email login ditampilkan sebagai informasi dan tidak diedit dari halaman profil. Perubahan email autentikasi sebaiknya dilakukan melalui alur Supabase Auth tersendiri.

## 6. Deploy website

Website dapat di-host sebagai static site (Vercel, Netlify, atau hosting statis lain). Tidak memerlukan `DATABASE_URL`, `SESSION_SECRET`, Node API server, atau database PostgreSQL eksternal.

Pastikan `assets/supabase-config.js` sudah diisi sebelum deploy.
