import { useState } from 'react'
import { Button, Card, Field } from '../ui/components'
import { signInWithEmail, verifyLogin } from '../lib/auth'
import { isCloudConfigured } from '../lib/supabase'
import { parseLoginInput } from '../domain/loginInput'

export function LoginScreen({ onContinueLocal }: { onContinueLocal: () => void }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')

  async function submit() {
    setBusy(true)
    setError(null)
    const res = await signInWithEmail(email)
    setBusy(false)
    if (res.error) {
      setError(
        /rate limit|rate exceeded/i.test(res.error)
          ? 'Лимит писем исчерпан, новое можно запросить примерно через час. Если код или ссылка уже есть — нажми «У меня уже есть код или ссылка».'
          : res.error,
      )
    } else {
      setCode('')
      setSent(true)
    }
  }

  async function confirm() {
    setBusy(true)
    setError(null)
    const res = await verifyLogin(email, code)
    setBusy(false)
    // при успехе экран сменится сам: приложение узнает о входе
    if (res.error) setError(res.error)
  }

  const ready = parseLoginInput(code) !== null

  return (
    <div className="pt-safe pb-safe px-safe flex min-h-dvh flex-col justify-center gap-4">
      <div className="text-center">
        <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-lg bg-accent text-2xl font-bold text-on-accent">
          C
        </div>
        <h1 className="text-xl font-semibold">Coach</h1>
        <p className="text-sm text-fg-2">Дневник тренировок: зал, футбол, прогресс</p>
      </div>

      {!isCloudConfigured ? (
        <Card>
          <h2 className="font-semibold">Синхронизация не настроена</h2>
          <p className="mt-1 text-sm text-fg-2">
            Нет переменных окружения Supabase. Приложением можно пользоваться прямо сейчас — всё
            сохранится на этом устройстве, а когда ключи появятся, записи сами уедут на сервер.
          </p>
          <Button variant="primary" size="action" className="mt-4" onClick={onContinueLocal}>
            Продолжить на устройстве
          </Button>
        </Card>
      ) : sent ? (
        <Card>
          <h2 className="font-semibold">Вход по коду или ссылке</h2>
          <p className="mt-1 text-sm text-fg-2">
            {email.includes('@') ? `Письмо ушло на ${email.trim()}. ` : ''}Вставь сюда код из
            письма — или саму ссылку: нажми
            и подержи кнопку входа в письме, «Скопировать ссылку», и вставь. Открывать ссылку не
            нужно: на iPhone она откроется в Safari, а не в приложении.
          </p>
          <div className="mt-3">
            <Field
              label="Код или ссылка из письма"
              autoComplete="one-time-code"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Код или ссылка"
              value={code}
              onChange={(e) => setCode(e.currentTarget.value)}
            />
          </div>
          {error && <p className="mt-2 text-sm text-danger">{error}</p>}
          <Button
            variant="primary"
            size="action"
            className="mt-4"
            disabled={busy || !ready}
            onClick={() => void confirm()}
          >
            {busy ? 'Проверяю…' : 'Войти'}
          </Button>
          <Button
            className="mt-3 w-full"
            onClick={() => {
              setError(null)
              setSent(false)
            }}
          >
            Назад к почте
          </Button>
        </Card>
      ) : (
        <Card>
          <Field
            label="Почта"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="ты@почта.ру"
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
          />
          {error && <p className="mt-2 text-sm text-danger">{error}</p>}
          <Button
            variant="primary"
            size="action"
            className="mt-4"
            disabled={busy || !email.includes('@')}
            onClick={() => void submit()}
          >
            {busy ? 'Отправляю…' : 'Прислать код для входа'}
          </Button>
          <Button
            className="mt-3 w-full"
            onClick={() => {
              setError(null)
              setCode('')
              setSent(true)
            }}
          >
            У меня уже есть код или ссылка
          </Button>
          <button onClick={onContinueLocal} className="mt-3 min-h-touch w-full text-sm text-fg-3">
            Продолжить без аккаунта
          </button>
        </Card>
      )}
    </div>
  )
}
