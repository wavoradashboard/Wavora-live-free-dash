-- WAVORA LIVE — Supabase PostgreSQL Schema
-- Run this once inside Supabase Dashboard -> SQL Editor -> New Query

create table if not exists public.wavora_users (
  id text primary key,
  email text unique not null,
  name text not null,
  stage_name text not null,
  role text not null check (role in ('artist', 'admin')),
  plan text not null default 'Free' check (plan in ('Free', 'Pro')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  plan_start_date text not null,
  plan_end_date text not null,
  authorized_c_lines jsonb not null default '[]'::jsonb,
  authorized_p_lines jsonb not null default '[]'::jsonb,
  payout_details jsonb not null default '{}'::jsonb,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.wavora_labels (
  id text primary key,
  user_id text references public.wavora_users(id) on delete set null,
  name text not null,
  owner_name text not null,
  is_global boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.wavora_artists (
  id text primary key,
  user_id text not null references public.wavora_users(id) on delete cascade,
  name text not null,
  spotify_url text not null default '',
  apple_music_url text not null default '',
  instagram_url text not null default '',
  default_c_line text not null default '',
  default_p_line text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.wavora_releases (
  id text primary key,
  user_id text not null references public.wavora_users(id) on delete cascade,
  artist_email text not null,
  release_name text not null,
  release_type text not null check (release_type in ('Single', 'EP', 'Album')),
  main_artist text not null,
  featured_artists text not null default '',
  other_artists text not null default '',
  language text not null,
  content_type text not null,
  primary_genre text not null,
  sub_genre text not null default '',
  label_name text not null default 'Damn Studios',
  upc text not null default '',
  content_id boolean not null default false,
  c_line text not null,
  p_line text not null,
  release_date text not null,
  cover_art_url text not null default '',
  thumbnail_url text not null default '',
  drive_file_id text not null default '',
  pitching_note text not null default '',
  tracks jsonb not null default '[]'::jsonb,
  status text not null default 'Submitted' check (status in ('Submitted', 'Processing', 'Approved', 'Rejected', 'Live')),
  reviewer_feedback text not null default '',
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wavora_statements (
  id text primary key,
  user_id text not null references public.wavora_users(id) on delete cascade,
  release_id text not null default '',
  release_name text not null,
  month text not null,
  currency text not null check (currency in ('INR', 'USD')),
  amount numeric(14,2) not null default 0,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.wavora_payouts (
  id text primary key,
  user_id text not null references public.wavora_users(id) on delete cascade,
  artist_name text not null,
  artist_email text not null,
  method text not null check (method in ('UPI', 'Bank Transfer')),
  currency text not null check (currency in ('INR', 'USD')),
  amount numeric(14,2) not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected')),
  admin_remark text not null default '',
  transaction_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wavora_tickets (
  id text primary key,
  user_id text not null references public.wavora_users(id) on delete cascade,
  artist_name text not null,
  artist_email text not null,
  subject text not null,
  category text not null,
  message text not null,
  status text not null default 'Pending' check (status in ('Pending', 'Resolved')),
  admin_reply text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wavora_oac_requests (
  id text primary key,
  user_id text not null references public.wavora_users(id) on delete cascade,
  artist_name text not null,
  legal_name text not null,
  spotify_url text not null,
  youtube_url text not null,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wavora_spotify_mappings (
  id text primary key,
  user_id text not null references public.wavora_users(id) on delete cascade,
  registered_email text not null,
  song_name text not null,
  song_url text not null,
  isrc text not null,
  spotify_artist_url text not null,
  artist_name text not null,
  terms_accepted boolean not null default true,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wavora_broadcasts (
  id text primary key,
  title text not null,
  message text not null,
  severity text not null check (severity in ('Info', 'Success', 'Warning', 'Critical')),
  target_user_id text references public.wavora_users(id) on delete cascade,
  target_name text not null,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.wavora_files (
  id text primary key,
  original_name text not null,
  mime_type text not null,
  storage_key text not null,
  storage_provider text not null default 'r2',
  size bigint not null default 0,
  uploaded_by text not null,
  created_at timestamptz not null default now()
);

-- Enable Row-Level Security on every table (server backend uses secret key)
alter table public.wavora_users enable row level security;
alter table public.wavora_labels enable row level security;
alter table public.wavora_artists enable row level security;
alter table public.wavora_releases enable row level security;
alter table public.wavora_statements enable row level security;
alter table public.wavora_payouts enable row level security;
alter table public.wavora_tickets enable row level security;
alter table public.wavora_oac_requests enable row level security;
alter table public.wavora_spotify_mappings enable row level security;
alter table public.wavora_broadcasts enable row level security;
alter table public.wavora_files enable row level security;

-- Lock default global imprint label to Damn Studios for all Free users
insert into public.wavora_labels (id, user_id, name, owner_name, is_global)
values ('lbl_global_damn_studios', null, 'Damn Studios', 'Damn Studios', true)
on conflict (id) do nothing;

-- Safe migration for existing databases (optional; backend also auto-falls back if omitted)
alter table public.wavora_releases add column if not exists thumbnail_url text not null default '';
alter table public.wavora_releases add column if not exists drive_file_id text not null default '';
alter table public.wavora_files add column if not exists safe_filename text not null default '';
alter table public.wavora_files add column if not exists kind text not null default '';
alter table public.wavora_files add column if not exists public_url text not null default '';
alter table public.wavora_users drop constraint if exists wavora_users_plan_check;
alter table public.wavora_users add constraint wavora_users_plan_check check (plan in ('Free', 'Pro'));
alter table public.wavora_releases drop constraint if exists wavora_releases_status_check;
alter table public.wavora_releases add constraint wavora_releases_status_check check (status in ('Submitted', 'Processing', 'Approved', 'Rejected', 'Live'));
alter table public.wavora_releases add column if not exists resubmitted boolean not null default false;
alter table public.wavora_releases add column if not exists resubmitted_at timestamptz;
