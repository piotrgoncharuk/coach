-- OAuth 2.1 для коннектора Grok (MCP). Клиенты и одноразовые коды авторизации.
-- Таблицы служебные: читает и пишет только Edge Function прямым подключением.
-- RLS включён без политик — из приложения и по anon-ключу они недоступны.

create table public.oauth_clients (
  id            text primary key,
  name          text not null default '',
  redirect_uris text[] not null,
  created_at    timestamptz not null default now()
);

create table public.oauth_codes (
  code_hash      text primary key,
  client_id      text not null,
  user_id        uuid not null references auth.users on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,
  expires_at     timestamptz not null,
  used_at        timestamptz,
  created_at     timestamptz not null default now()
);

alter table public.oauth_clients enable row level security;
alter table public.oauth_clients force row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_codes force row level security;
revoke all on public.oauth_clients, public.oauth_codes from authenticated, anon;
