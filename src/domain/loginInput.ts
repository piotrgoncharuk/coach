/**
 * Что человек вставил на экране входа: код из письма или ссылку из письма целиком.
 * Ссылка нужна на iPhone: из почты она открывает Safari, а приложение с экрана
 * «Домой» живёт отдельно, поэтому ссылку копируют и вставляют в приложение.
 */
export type LoginInput =
  | { kind: 'code'; code: string }
  | { kind: 'link'; tokenHash: string; type: 'magiclink' | 'signup' | 'email' }
  | null

export function parseLoginInput(raw: string): LoginInput {
  const s = raw.trim()
  if (!s) return null
  const m = s.match(/https?:\/\/\S+/)
  if (m) {
    let url: URL
    try {
      url = new URL(m[0])
    } catch {
      return null
    }
    const token = url.searchParams.get('token') ?? url.searchParams.get('token_hash')
    if (!token) return null
    const t = url.searchParams.get('type')
    const type = t === 'signup' || t === 'magiclink' ? t : 'email'
    return { kind: 'link', tokenHash: token, type }
  }
  const digits = s.replace(/[\s-]/g, '')
  return /^\d{6,10}$/.test(digits) ? { kind: 'code', code: digits } : null
}
