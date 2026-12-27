import { Hono } from 'hono'

const app = new Hono()

app.get('/', (c) => {
  return c.text('Hello Vercel!')
})

app.get('/marco', (c) => {
  return c.text('polo')
})

app.post('/telegram/webhook', async (c) => {
  const env = (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }).process?.env
  const token = env?.TELEGRAM_BOT_TOKEN
  const webhookSecret = env?.TELEGRAM_WEBHOOK_SECRET

  if (!token || !webhookSecret) {
    console.error('Telegram webhook environment variables are not configured')
    return c.json({ ok: false }, 500)
  }

  if (c.req.header('X-Telegram-Bot-Api-Secret-Token') !== webhookSecret) {
    return c.json({ ok: false }, 401)
  }

  let update: {
    message?: {
      message_id?: number
      chat?: { id?: number }
      text?: string
    }
  }

  try {
    update = await c.req.json()
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON' }, 400)
  }

  const message = update.message
  if (message?.chat?.id === undefined || message.message_id === undefined) {
    return c.json({ ok: true })
  }

  const method = message.text === undefined ? 'copyMessage' : 'sendMessage'
  const payload = message.text === undefined
    ? {
        chat_id: message.chat.id,
        from_chat_id: message.chat.id,
        message_id: message.message_id,
      }
    : { chat_id: message.chat.id, text: message.text }

  const telegramResponse = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!telegramResponse.ok) {
    console.error('Telegram sendMessage failed', telegramResponse.status)
    return c.json({ ok: false }, 502)
  }

  return c.json({ ok: true })
})

export default app
