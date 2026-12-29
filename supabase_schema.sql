create extension if not exists pgcrypto;
create type public.app_role as enum ('admin','student');
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade, full_name text not null, role public.app_role not null default 'student');
create table public.batches(id uuid primary key default gen_random_uuid(), name text unique not null, subject text not null, class_days text[] not null default '{}', start_time time not null, end_time time not null, active boolean not null default true);
create table public.enrollments(id uuid primary key default gen_random_uuid(), student_id uuid references public.profiles(id) on delete cascade, batch_id uuid references public.batches(id) on delete cascade, unique(student_id,batch_id));
create table public.attendance(id uuid primary key default gen_random_uuid(), batch_id uuid references public.batches(id) on delete cascade, student_id uuid references public.profiles(id) on delete cascade, class_date date not null, status text not null check(status in ('present','absent','late')), marked_by uuid references public.profiles(id), unique(batch_id,student_id,class_date));
alter table public.profiles enable row level security; alter table public.batches enable row level security; alter table public.enrollments enable row level security; alter table public.attendance enable row level security;
-- Add strict RLS policies before production use. Never allow users to self-assign admin role.
