-- Student Space: schema for Supabase (รันทั้งไฟล์ใน Dashboard > SQL Editor > New query)
-- รันซ้ำได้ ไม่พัง

-- 1) ตารางข้อมูล ---------------------------------------------------------
create table if not exists public.student_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  student_code text unique not null,
  full_name text not null,
  education_level text default 'ประกาศนียบัตรวิชาชีพชั้นสูง (ปวส.)',
  department text,
  year_level text default 'ปวส. 1',
  email text,
  phone text,
  school text default 'วิทยาลัยเทคนิคนางรอง',
  status text default 'กำลังศึกษา',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.student_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  storage_path text not null unique,
  mime_type text,
  file_size bigint,
  document_category text default 'other',
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  description text,
  document_id uuid references public.student_documents(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'student' check (role in ('student','admin'))
);

-- 2) ฟังก์ชันตรวจสิทธิ์ admin (อ่านจากตาราง user_roles ที่ผู้ใช้แก้เองไม่ได้) --
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles
                 where user_id = (select auth.uid()) and role = 'admin');
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 3) สร้างโปรไฟล์ + role อัตโนมัติเมื่อมีผู้ใช้ใหม่ ----------------------------
-- รหัสนักศึกษา = ส่วนหน้า @ ของอีเมล (เช่น 66309010001@studentspace.app)
-- ถ้า admin เพิ่มรหัสนี้ไว้ในหน้า "จัดการข้อมูลนักศึกษา" แล้ว จะผูกให้อัตโนมัติ
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare code text := split_part(new.email, '@', 1);
begin
  update public.student_profiles
     set user_id = new.id, email = coalesce(email, new.email)
   where student_code = code and user_id is null;
  if not found then
    insert into public.student_profiles (user_id, student_code, full_name, email)
    values (new.id, code, code, new.email)
    on conflict (student_code) do nothing;
  end if;
  insert into public.user_roles (user_id, role) values (new.id, 'student')
  on conflict (user_id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- 4) Row Level Security --------------------------------------------------
alter table public.student_profiles  enable row level security;
alter table public.student_documents enable row level security;
alter table public.activity_logs     enable row level security;
alter table public.user_roles        enable row level security;

-- user_roles: อ่านได้เฉพาะของตัวเอง, ไม่มี policy เขียน (แก้ได้ผ่าน SQL Editor เท่านั้น)
drop policy if exists "read own role" on public.user_roles;
create policy "read own role" on public.user_roles
for select to authenticated using ((select auth.uid()) = user_id);

-- student_profiles
drop policy if exists "student reads own profile" on public.student_profiles;
create policy "student reads own profile" on public.student_profiles
for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "student updates own profile" on public.student_profiles;
create policy "student updates own profile" on public.student_profiles
for update to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "admin manages profiles" on public.student_profiles;
create policy "admin manages profiles" on public.student_profiles
for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- student_documents
drop policy if exists "student manages own documents" on public.student_documents;
create policy "student manages own documents" on public.student_documents
for all to authenticated
using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
drop policy if exists "admin reads documents" on public.student_documents;
create policy "admin reads documents" on public.student_documents
for select to authenticated using (public.is_admin());
drop policy if exists "admin deletes documents" on public.student_documents;
create policy "admin deletes documents" on public.student_documents
for delete to authenticated using (public.is_admin());

-- activity_logs
drop policy if exists "student reads own activity" on public.activity_logs;
create policy "student reads own activity" on public.activity_logs
for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists "student adds own activity" on public.activity_logs;
create policy "student adds own activity" on public.activity_logs
for insert to authenticated with check ((select auth.uid()) = owner_id);

-- 5) Storage: bucket แบบ Private + policies -------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-files', 'student-files', false, 10485760,
  array['application/pdf','image/jpeg','image/png',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "student uploads into own folder" on storage.objects;
create policy "student uploads into own folder" on storage.objects
for insert to authenticated
with check (bucket_id = 'student-files'
            and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "student reads own files" on storage.objects;
create policy "student reads own files" on storage.objects
for select to authenticated
using (bucket_id = 'student-files'
       and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "student deletes own files" on storage.objects;
create policy "student deletes own files" on storage.objects
for delete to authenticated
using (bucket_id = 'student-files'
       and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "admin reads all files" on storage.objects;
create policy "admin reads all files" on storage.objects
for select to authenticated
using (bucket_id = 'student-files' and public.is_admin());

drop policy if exists "admin deletes all files" on storage.objects;
create policy "admin deletes all files" on storage.objects
for delete to authenticated
using (bucket_id = 'student-files' and public.is_admin());

-- 6) ตั้งผู้ดูแลระบบ (ทำหลังสร้างผู้ใช้ admin123@studentspace.app ใน Authentication > Users)
-- แล้วรันคำสั่งนี้แยกอีกครั้ง:
--   update public.user_roles set role = 'admin'
--   where user_id = (select id from auth.users where email = 'admin123@studentspace.app');
