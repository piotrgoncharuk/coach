/**
 * OAuth 2.1 для MCP-коннектора (grok.com подключает сторонние серверы через OAuth).
 *
 *  • метаданные защищённого ресурса (RFC 9728) и сервера авторизации (RFC 8414),
 *    продублированы по пути openid-configuration — его пробуют клиенты, когда
 *    у сервера есть путь в адресе;
 *  • динамическая регистрация клиента (RFC 7591) и заранее известный клиент «grok»;
 *  • страница согласия живёт в приложении (Supabase не отдаёт HTML из функций
 *    на своём домене): она отправляет личный токен Coach и получает код;
 *  • обмен кода на токен строго с PKCE S256; код одноразовый и живёт 5 минут.
 *
 * Выданный токен — обычная запись api_tokens: виден в приложении и отзывается там же.
 */
import { authenticate, sha256Hex, type Sql } from './coachData.ts'

export interface OAuthConfig {
  /** Адрес MCP-сервера, он же issuer: https://<ref>.supabase.co/functions/v1/mcp */
  base: string
  /** Страница согласия в приложении: https://piotrgoncharuk.github.io/coach/connect */
  consentUrl: string
}

/** Заранее известный клиент для ручной настройки в Grok: redirect только на домены xAI. */
export const STATIC_CLIENT_ID = 'grok'
const STATIC_REDIRECT = /^https:\/\/([a-z0-9-]+\.)*(grok\.com|x\.ai)(:\d+)?\//i
const CODE_TTL_MS = 5 * 60 * 1000

export class OAuthError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

function randomToken(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function s256(verifier: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  return btoa(String.fromCharCode(...d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function protectedResourceMetadata(c: OAuthConfig) {
  return {
    resource: c.base,
    authorization_servers: [c.base],
    bearer_methods_supported: ['header'],
    scopes_supported: ['coach'],
    resource_name: 'Coach — дневник тренировок',
  }
}

export function authServerMetadata(c: OAuthConfig) {
  return {
    issuer: c.base,
    authorization_endpoint: c.consentUrl,
    token_endpoint: `${c.base}/token`,
    registration_endpoint: `${c.base}/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['coach'],
  }
}

/** Динамическая регистрация: публичный клиент, только https-адреса возврата (и localhost для отладки). */
export async function registerClient(sql: Sql, body: unknown) {
  const b = body as { redirect_uris?: unknown; client_name?: unknown }
  const uris = Array.isArray(b?.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === 'string') : []
  if (!uris.length) throw new OAuthError('invalid_redirect_uri', 'redirect_uris обязательны')
  for (const u of uris) {
    let url: URL
    try { url = new URL(u) } catch { throw new OAuthError('invalid_redirect_uri', `Некорректный адрес: ${u}`) }
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      throw new OAuthError('invalid_redirect_uri', 'Адрес возврата должен быть https')
    }
  }
  const id = `cl_${randomToken(16)}`
  const name = typeof b.client_name === 'string' ? b.client_name.slice(0, 100) : ''
  await sql`insert into public.oauth_clients (id, name, redirect_uris) values (${id}, ${name}, ${uris})`
  return {
    client_id: id, client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code'], response_types: ['code'], client_id_issued_at: Math.floor(Date.now() / 1000),
  }
}

async function checkClient(sql: Sql, clientId: string, redirectUri: string): Promise<string> {
  if (clientId === STATIC_CLIENT_ID) {
    if (!STATIC_REDIRECT.test(redirectUri)) throw new OAuthError('invalid_request', 'Клиент «grok» возвращает только на домены grok.com и x.ai')
    return 'Grok'
  }
  const [c] = await sql<{ name: string; redirect_uris: string[] }>`select name, redirect_uris from public.oauth_clients where id = ${clientId}`
  if (!c) throw new OAuthError('invalid_client', 'Неизвестный клиент')
  if (!c.redirect_uris.includes(redirectUri)) throw new OAuthError('invalid_request', 'Адрес возврата не совпадает с зарегистрированным')
  return c.name || 'MCP-клиент'
}

export interface AuthorizeParams {
  client_id: string
  redirect_uri: string
  code_challenge: string
  code_challenge_method?: string
  state?: string | null
  response_type?: string
}

/** Проверить запрос авторизации до показа страницы согласия: кто просит доступ. */
export async function describeRequest(sql: Sql, p: AuthorizeParams): Promise<{ clientName: string }> {
  if (p.response_type && p.response_type !== 'code') throw new OAuthError('unsupported_response_type', 'Поддерживается только response_type=code')
  if (!p.code_challenge || (p.code_challenge_method && p.code_challenge_method !== 'S256')) {
    throw new OAuthError('invalid_request', 'Нужен PKCE: code_challenge с методом S256')
  }
  return { clientName: await checkClient(sql, p.client_id, p.redirect_uri) }
}

/**
 * Страница согласия прислала личный токен Coach и решение. Возвращает адрес,
 * куда браузер должен вернуться: с кодом или с отказом.
 */
export async function issueCode(sql: Sql, p: AuthorizeParams & { token: string; approve: boolean }): Promise<{ redirect: string }> {
  await describeRequest(sql, p)
  const back = new URL(p.redirect_uri)
  if (p.state) back.searchParams.set('state', p.state)
  if (!p.approve) {
    back.searchParams.set('error', 'access_denied')
    return { redirect: back.toString() }
  }
  const userId = await authenticate(sql, p.token.trim())
  if (!userId) throw new OAuthError('access_denied', 'Токен Coach не подошёл: проверь, что он скопирован целиком и не отозван', 401)
  const code = randomToken()
  await sql`insert into public.oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, expires_at)
    values (${await sha256Hex(code)}, ${p.client_id}, ${userId}, ${p.redirect_uri}, ${p.code_challenge}, ${new Date(Date.now() + CODE_TTL_MS)})`
  back.searchParams.set('code', code)
  return { redirect: back.toString() }
}

/** Обмен кода на токен доступа. Код одноразовый, PKCE обязателен. */
export async function exchangeCode(sql: Sql, form: URLSearchParams) {
  if (form.get('grant_type') !== 'authorization_code') throw new OAuthError('unsupported_grant_type', 'Поддерживается только authorization_code')
  const code = form.get('code') ?? ''
  const verifier = form.get('code_verifier') ?? ''
  const clientId = form.get('client_id') ?? ''
  const redirectUri = form.get('redirect_uri') ?? ''
  if (!code || !verifier) throw new OAuthError('invalid_request', 'Нужны code и code_verifier')

  // атомарно помечаем код использованным: повторная попытка не пройдёт даже параллельно
  const [row] = await sql<{ user_id: string; client_id: string; redirect_uri: string; code_challenge: string; expires_at: Date }>`
    update public.oauth_codes set used_at = now()
     where code_hash = ${await sha256Hex(code)} and used_at is null
     returning user_id, client_id, redirect_uri, code_challenge, expires_at`
  if (!row) throw new OAuthError('invalid_grant', 'Код недействителен или уже использован')
  if (new Date(row.expires_at).getTime() < Date.now()) throw new OAuthError('invalid_grant', 'Код просрочен')
  if (row.client_id !== clientId || row.redirect_uri !== redirectUri) throw new OAuthError('invalid_grant', 'Код выдан другому клиенту или адресу')
  if ((await s256(verifier)) !== row.code_challenge) throw new OAuthError('invalid_grant', 'PKCE: code_verifier не совпадает')

  const clientName = clientId === STATIC_CLIENT_ID ? 'Grok' : ((await sql<{ name: string }>`select name from public.oauth_clients where id = ${clientId}`)[0]?.name || 'MCP-клиент')
  const token = `cch_${randomToken()}`
  await sql`insert into public.api_tokens (user_id, name, token_hash, prefix, scopes)
    values (${row.user_id}, ${`${clientName} (подключение)`.slice(0, 80)}, ${await sha256Hex(token)}, ${token.slice(0, 10)}, '{read,propose}')`
  return { access_token: token, token_type: 'Bearer', scope: 'coach' }
}

export { s256 as pkceChallenge }
