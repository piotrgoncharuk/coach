import { describe, expect, it } from 'vitest'
import { parseLoginInput } from './loginInput'

describe('parseLoginInput', () => {
  it('код из 6–10 цифр, пробелы и дефисы не мешают', () => {
    expect(parseLoginInput(' 123 456 ')).toEqual({ kind: 'code', code: '123456' })
    expect(parseLoginInput('1234-5678')).toEqual({ kind: 'code', code: '12345678' })
    expect(parseLoginInput('12345')).toBeNull()
    expect(parseLoginInput('abc')).toBeNull()
    expect(parseLoginInput('')).toBeNull()
  })

  it('ссылка из письма: токен и тип', () => {
    const link =
      'https://abc.supabase.co/auth/v1/verify?token=pkce_0a1b2c&type=magiclink&redirect_to=https://piotrgoncharuk.github.io/coach/'
    expect(parseLoginInput(link)).toEqual({ kind: 'link', tokenHash: 'pkce_0a1b2c', type: 'magiclink' })
    expect(parseLoginInput(`Вход: ${link.replace('magiclink', 'signup')} `)).toEqual({ kind: 'link', tokenHash: 'pkce_0a1b2c', type: 'signup' })
  })

  it('ссылка без токена не принимается', () => {
    expect(parseLoginInput('https://piotrgoncharuk.github.io/?error=access_denied&error_code=otp_expired')).toBeNull()
  })
})
