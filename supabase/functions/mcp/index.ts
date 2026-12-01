// MCP-сервер Coach для тренера (Grok). Supabase Edge Function, Deno.
// Развёртывание: supabase functions deploy mcp --no-verify-jwt
// (своя авторизация — личный токен из приложения, а не JWT Supabase).
import postgres from 'npm:postgres@4.1.1'
import { handleHttp } from '../_shared/mcp.ts'
import { authenticate, coachData, type Sql } from '../_shared/coachData.ts'

// SUPABASE_DB_URL Supabase передаёт функциям сам. Соединение идёт мимо RLS,
// поэтому каждый запрос в coachData фильтрует строки по user_id владельца токена.
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3 }) as unknown as Sql

// Публичный адрес функции: issuer OAuth и адрес ресурса. SUPABASE_URL Supabase передаёт сам.
const base = Deno.env.get('MCP_PUBLIC_URL') ?? `${Deno.env.get('SUPABASE_URL')}/functions/v1/mcp`
// Страница «Разрешить доступ» — в приложении: Supabase не отдаёт HTML из функций на своём домене.
const consentUrl = Deno.env.get('COACH_CONSENT_URL') ?? 'https://piotrgoncharuk.github.io/coach/connect'

Deno.serve((req) =>
  handleHttp(req, {
    authenticate: (token) => authenticate(sql, token),
    data: (userId) => coachData(sql, userId),
    oauth: { config: { base, consentUrl }, sql },
  }),
)
