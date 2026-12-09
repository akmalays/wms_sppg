-- =============================================================================
-- Migrasi: Peran Akun Demo / Tamu Hanya Baca (GUEST)
-- =============================================================================
-- 1. Menambahkan nilai 'GUEST' ke enum public.user_role.
-- 2. Memasang kebijakan RLS RESTRICTIVE pada seluruh tabel public dan storage.objects
--    sehingga akun Supabase Auth yang berperan GUEST dapat membaca (SELECT) semua data,
--    tetapi otomatis ditolak oleh database untuk INSERT, UPDATE, dan DELETE.
--    Kebijakan petugas lain (SUPERADMIN, KA_SPPG, ADMIN, ASLAP, AKUNTAN) tidak terganggu.

ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'GUEST';

-- Fungsi bantu untuk mendeteksi apakah sesi aktif adalah akun GUEST
-- (membandingkan role::text agar aman dijalankan dalam satu skrip yang sama dengan ALTER TYPE).
CREATE OR REPLACE FUNCTION public.is_guest_user()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role::text = 'GUEST' FROM public.profiles WHERE id = auth.uid()),
    false
  )
  OR COALESCE((auth.jwt() -> 'user_metadata' ->> 'role') = 'GUEST', false);
$$;

-- Terapkan kebijakan RESTRICTIVE blokir tulis pada setiap tabel public yang mengaktifkan RLS.
DO $$
DECLARE
  tbl RECORD;
BEGIN
  FOR tbl IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND rowsecurity = true
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "guest_block_insert" ON public.%I', tbl.tablename);
    EXECUTE format('DROP POLICY IF EXISTS "guest_block_update" ON public.%I', tbl.tablename);
    EXECUTE format('DROP POLICY IF EXISTS "guest_block_delete" ON public.%I', tbl.tablename);

    EXECUTE format(
      'CREATE POLICY "guest_block_insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_guest_user())',
      tbl.tablename
    );
    EXECUTE format(
      'CREATE POLICY "guest_block_update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.is_guest_user()) WITH CHECK (NOT public.is_guest_user())',
      tbl.tablename
    );
    EXECUTE format(
      'CREATE POLICY "guest_block_delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.is_guest_user())',
      tbl.tablename
    );
  END LOOP;
END $$;

-- Blokir unggah, ubah, dan hapus file di Supabase Storage untuk akun GUEST.
DROP POLICY IF EXISTS "guest_block_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "guest_block_storage_update" ON storage.objects;
DROP POLICY IF EXISTS "guest_block_storage_delete" ON storage.objects;

CREATE POLICY "guest_block_storage_insert"
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (NOT public.is_guest_user());

CREATE POLICY "guest_block_storage_update"
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (NOT public.is_guest_user())
  WITH CHECK (NOT public.is_guest_user());

CREATE POLICY "guest_block_storage_delete"
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (NOT public.is_guest_user());

-- =============================================================================
-- LANGKAH BUAT AKUN DEMO DI SUPABASE DASHBOARD (setelah menjalankan SQL di atas):
-- =============================================================================
-- 1. Buka Supabase Dashboard -> Authentication -> Users -> Add user -> Create new user
--    Contoh Email    : demo@sppg.id
--    Contoh Password : (isi password demo pilihan Anda)
--    Centang "Auto Confirm User", lalu klik Create user.
--
-- 2. Setelah user dibuat, jalankan perintah di bawah di SQL Editor (ganti email bila berbeda):
--
--    UPDATE public.profiles
--    SET role = 'GUEST', name = 'Tamu (Demo)'
--    WHERE email = 'demo@sppg.id';
--
--    UPDATE auth.users
--    SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || '{"role":"GUEST","name":"Tamu (Demo)"}'::jsonb
--    WHERE email = 'demo@sppg.id';
-- =============================================================================
