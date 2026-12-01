import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handleHttp } from '../functions/_shared/mcp.ts'
import { authenticate, coachData, sha256Hex, type Sql } from '../functions/_shared/coachData.ts'
import { pkceChallenge } from '../functions/_shared/oauth.ts'

const sql = postgres({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: process.env.PGDATABASE, onnotice: () => {} })
const S = sql as unknown as Sql
const BASE = 'https://ref.supabase.co/functions/v1/mcp'
const CONSENT = 'https://piotrgoncharuk.github.io/coach/connect'
const USER = 'cccccccc-0000-4000-8000-000000000003'
const PERSONAL = 'cch_oauth_personal_token_0123456789abcdef'
const REDIRECT = 'https://grok.com/connectors/oauth/callback'
const deps = { authenticate: (t: string) => authenticate(S, t), data: (u: string) => coachData(S, u), oauth: { config: { base: BASE, consentUrl: CONSENT }, sql: S } }

async function http(path: string, init: { method?: string; json?: unknown; form?: Record<string, string>; token?: string } = {}) {
  const headers: Record<string, string> = {}
  let body: string | undefined
  if (init.json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(init.json) }
  if (init.form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(init.form).toString() }
  if (init.token) headers.authorization = `Bearer ${init.token}`
  const res = await handleHttp(new Request(`${BASE}${path}`, { method: init.method ?? (body ? 'POST' : 'GET'), headers, body }), deps)
  const text = await res.text()
  return { status: res.status, headers: res.headers, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text }
}

async function flow(clientId: string, verifier = 'v'.repeat(50), state = 'st-123') {
  const challenge = await pkceChallenge(verifier)
  const r = await http('/oauth/code', { json: { client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', state, response_type: 'code', token: PERSONAL, approve: true } })
  expect(r.status).toBe(200)
  const back = new URL(r.body.redirect)
  return { code: back.searchParams.get('code')!, state: back.searchParams.get('state'), verifier }
}

beforeAll(async () => {
  await sql`insert into auth.users (id, email) values (${USER}, 'oauth@test')`
  await sql`update public.profiles set display_name = 'Пётр OAuth' where id = ${USER}`
  await sql`insert into public.api_tokens (user_id, name, token_hash, prefix) values (${USER}, 'личный', ${await sha256Hex(PERSONAL)}, 'cch_oauth')`
})
afterAll(async () => { await sql.end() })

describe('OAuth: обнаружение', () => {
  it('401 указывает, где метаданные ресурса', async () => {
    const r = await http('', { json: { jsonrpc: '2.0', id: 1, method: 'initialize' } })
    expect(r.status).toBe(401)
    expect(r.headers.get('www-authenticate')).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource"`)
  })

  it('метаданные ресурса и сервера авторизации по обоим путям', async () => {
    const prm = await http('/.well-known/oauth-protected-resource')
    expect(prm.body).toMatchObject({ resource: BASE, authorization_servers: [BASE] })
    for (const path of ['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration']) {
      const as = await http(path)
      expect(as.body).toMatchObject({
        issuer: BASE, authorization_endpoint: CONSENT, token_endpoint: `${BASE}/token`, registration_endpoint: `${BASE}/register`,
        code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
      })
    }
  })

  it('неизвестный путь — 404, а не MCP', async () => {
    expect((await http('/admin')).status).toBe(404)
  })
})

describe('OAuth: полный вход, как у Grok', () => {
  it('регистрация → согласие с личным токеном → код → токен → вызов инструмента', async () => {
    const reg = await http('/register', { json: { client_name: 'Grok', redirect_uris: [REDIRECT] } })
    expect(reg.status).toBe(201)
    const clientId = reg.body.client_id as string

    const who = await http('/oauth/describe', { json: { client_id: clientId, redirect_uri: REDIRECT, code_challenge: 'x', code_challenge_method: 'S256', response_type: 'code' } })
    expect(who.body).toEqual({ clientName: 'Grok' })

    const { code, state, verifier } = await flow(clientId)
    expect(state).toBe('st-123')
    const tok = await http('/token', { form: { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT } })
    expect(tok.status).toBe(200)
    expect(tok.headers.get('cache-control')).toBe('no-store')
    expect(tok.body).toMatchObject({ token_type: 'Bearer' })
    const access = tok.body.access_token as string

    const call = await http('', { token: access, json: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_profile', arguments: {} } } })
    expect(call.body.result.structuredContent.name).toBe('Пётр OAuth')

    // выданный доступ виден в приложении как токен — его можно отозвать
    const [row] = await sql`select name, user_id from public.api_tokens where token_hash = ${await sha256Hex(access)}`
    expect(row).toMatchObject({ name: 'Grok (подключение)', user_id: USER })
    await sql`update public.api_tokens set revoked_at = now() where token_hash = ${await sha256Hex(access)}`
    expect((await http('', { token: access, json: { jsonrpc: '2.0', id: 3, method: 'ping' } })).status).toBe(401)
  })

  it('код одноразовый', async () => {
    const reg = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const { code, verifier } = await flow(reg.body.client_id)
    const form = { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: reg.body.client_id, redirect_uri: REDIRECT }
    expect((await http('/token', { form })).status).toBe(200)
    const again = await http('/token', { form })
    expect(again.body.error).toBe('invalid_grant')
  })

  it('чужой code_verifier — отказ (PKCE)', async () => {
    const reg = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const { code } = await flow(reg.body.client_id)
    const r = await http('/token', { form: { grant_type: 'authorization_code', code, code_verifier: 'w'.repeat(50), client_id: reg.body.client_id, redirect_uri: REDIRECT } })
    expect(r.body).toMatchObject({ error: 'invalid_grant', error_description: expect.stringContaining('PKCE') })
  })

  it('код другому клиенту или адресу не подходит', async () => {
    const a = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const b = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const { code, verifier } = await flow(a.body.client_id)
    const r = await http('/token', { form: { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: b.body.client_id, redirect_uri: REDIRECT } })
    expect(r.body.error).toBe('invalid_grant')
  })

  it('просроченный код не обменивается', async () => {
    const reg = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const { code, verifier } = await flow(reg.body.client_id)
    await sql`update public.oauth_codes set expires_at = now() - interval '1 minute' where code_hash = ${await sha256Hex(code)}`
    const r = await http('/token', { form: { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: reg.body.client_id, redirect_uri: REDIRECT } })
    expect(r.body.error_description).toContain('просрочен')
  })
})

describe('OAuth: защита', () => {
  it('неверный личный токен на странице согласия — отказ, кода нет', async () => {
    const reg = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const r = await http('/oauth/code', { json: { client_id: reg.body.client_id, redirect_uri: REDIRECT, code_challenge: 'abc', code_challenge_method: 'S256', token: 'cch_wrong_token_0123456789abcdefgh', approve: true } })
    expect(r.status).toBe(401)
    expect(r.body.error).toBe('access_denied')
  })

  it('«Отказать» возвращает в клиент с access_denied', async () => {
    const reg = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const r = await http('/oauth/code', { json: { client_id: reg.body.client_id, redirect_uri: REDIRECT, code_challenge: 'abc', state: 's', token: '', approve: false } })
    expect(new URL(r.body.redirect).searchParams.get('error')).toBe('access_denied')
  })

  it('чужой адрес возврата не принимается: ни у зарегистрированного клиента, ни у «grok»', async () => {
    const reg = await http('/register', { json: { redirect_uris: [REDIRECT] } })
    const evil = { redirect_uri: 'https://evil.example/cb', code_challenge: 'abc', token: PERSONAL, approve: true }
    expect((await http('/oauth/code', { json: { client_id: reg.body.client_id, ...evil } })).status).toBe(400)
    expect((await http('/oauth/code', { json: { client_id: 'grok', ...evil } })).status).toBe(400)
    expect((await http('/oauth/code', { json: { client_id: 'grok', redirect_uri: 'https://grok.com.evil.example/cb', code_challenge: 'abc', token: PERSONAL, approve: true } })).status).toBe(400)
  })

  it('заранее известный клиент «grok» работает без регистрации', async () => {
    const { code, verifier } = await flow('grok')
    const r = await http('/token', { form: { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: 'grok', redirect_uri: REDIRECT } })
    expect(r.status).toBe(200)
  })

  it('без PKCE и с http-адресом регистрации — отказ', async () => {
    expect((await http('/oauth/describe', { json: { client_id: 'grok', redirect_uri: REDIRECT, code_challenge: '' } })).status).toBe(400)
    expect((await http('/oauth/describe', { json: { client_id: 'grok', redirect_uri: REDIRECT, code_challenge: 'x', code_challenge_method: 'plain' } })).status).toBe(400)
    expect((await http('/register', { json: { redirect_uris: ['http://insecure.example/cb'] } })).status).toBe(400)
  })
})
