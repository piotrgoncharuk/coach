import { useEffect, useState } from 'react'
import { createToken, mcpUrl } from '../../lib/coach'
import { getUser } from '../../lib/auth'
import { syncNow } from '../../lib/sync'
import { Button, Card, Field } from '../../ui/components'

type Phase = 'loading' | 'ready' | 'error' | 'redirecting'

/**
 * Страница согласия OAuth: сюда Grok отправляет человека при подключении
 * коннектора. Доступ подтверждается личным токеном Coach — либо вставленным,
 * либо созданным здесь же, если в этом браузере выполнен вход.
 */
export function ConnectScreen() {
  const params = new URLSearchParams(window.location.search)
  const request = Object.fromEntries(['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state'].map((k) => [k, params.get(k) ?? '']))
  const base = mcpUrl()
  const [phase, setPhase] = useState<Phase>('loading')
  const [client, setClient] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const signedIn = !getUser().local

  useEffect(() => {
    if (!base) {
      setError('Сервер Coach ещё не подключён: синхронизация не настроена.')
      return setPhase('error')
    }
    void fetch(`${base}/oauth/describe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) })
      .then(async (r) => {
        const body = await r.json()
        if (!r.ok) throw new Error(body.error_description ?? 'Запрос подключения некорректен')
        setClient(body.clientName)
        setPhase('ready')
      })
      .catch((e: unknown) => { setError(e instanceof Error ? e.message : String(e)); setPhase('error') })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(approve: boolean, personal = token) {
    setBusy(true)
    setError(null)
    try {
      const r = await fetch(`${base}/oauth/code`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...request, token: personal, approve }) })
      const body = await r.json()
      if (!r.ok) throw new Error(body.error_description ?? 'Не получилось')
      setPhase('redirecting')
      window.location.assign(body.redirect)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  /** Вход в этом браузере есть: создаём токен, ждём, пока он доедет до сервера, и разрешаем. */
  async function createAndApprove() {
    setBusy(true)
    const t = await createToken(client || 'Grok')
    const s = await syncNow()
    if (s.pending > 0) {
      setError('Токен создан, но не отправлен на сервер — проверь сеть и попробуй ещё раз.')
      return setBusy(false)
    }
    await decide(true, t)
  }

  return (
    <div className="pt-safe pb-safe px-safe mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 bg-bg">
      <div className="text-center">
        <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-lg bg-accent text-2xl font-bold text-on-accent">C</div>
        <h1 className="text-xl font-semibold">{phase === 'ready' || phase === 'redirecting' ? `${client} просит доступ к Coach` : 'Подключение к Coach'}</h1>
      </div>

      {phase === 'loading' && <Card><p className="text-sm text-fg-2" role="status">Проверяю запрос…</p></Card>}
      {phase === 'error' && <Card><p className="text-sm text-danger">{error}</p></Card>}
      {phase === 'redirecting' && <Card><p className="text-sm text-fg-2" role="status">Готово, возвращаю в {client}…</p></Card>}

      {phase === 'ready' && (
        <>
          <Card>
            <h2 className="mb-2 font-semibold">Что сможет тренер</h2>
            <ul className="space-y-1.5 text-sm">
              <li className="flex gap-2"><span className="text-success" aria-hidden>✓</span>Читать профиль, программу, тренировки, вес, питание и готовность</li>
              <li className="flex gap-2"><span className="text-success" aria-hidden>✓</span>Предлагать правки программы — применяются только после твоего «Принять»</li>
              <li className="flex gap-2"><span className="text-success" aria-hidden>✓</span>Писать заметки тренера</li>
              <li className="flex gap-2"><span className="text-danger" aria-hidden>✕</span>Менять или удалять твои записи — не сможет</li>
            </ul>
            <p className="mt-2 text-xs text-fg-3">Доступ появится в приложении среди токенов (Профиль → Тренер), там же его можно отозвать.</p>
          </Card>

          <Card>
            {signedIn ? (
              <Button variant="primary" size="action" disabled={busy} onClick={() => void createAndApprove()}>{busy ? 'Подключаю…' : 'Разрешить'}</Button>
            ) : (
              <>
                <Field label="Личный токен Coach" placeholder="cch_…" value={token} onChange={(e) => setToken(e.currentTarget.value)} autoComplete="off"
                  hint="В приложении на телефоне: Профиль → Тренер → «Создать токен», скопировать. На Mac вставится через общий буфер обмена." />
                <Button variant="primary" size="action" className="mt-3" disabled={busy || !token.trim().startsWith('cch_')} onClick={() => void decide(true)}>{busy ? 'Проверяю…' : 'Разрешить'}</Button>
              </>
            )}
            {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
            <Button variant="ghost" className="mt-2 w-full" disabled={busy} onClick={() => void decide(false)}>Отказать</Button>
          </Card>
        </>
      )}
    </div>
  )
}
