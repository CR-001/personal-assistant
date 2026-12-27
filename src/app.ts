import { Hono } from 'hono'
import { generateText } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { getSupabaseClient, getSupabaseConfig } from './lib/supabase.js'

const app = new Hono()

app.get('/', (c) => {
  return c.text('Hello Vercel!')
})

app.get('/marco', (c) => {
  return c.text('polo')
})

app.get('/health/supabase', async (c) => {
  try {
    const { url, publishableKey } = getSupabaseConfig()
    getSupabaseClient()
    const response = await fetch(`${url.replace(/\/$/, '')}/auth/v1/health`, {
      headers: {
        apikey: publishableKey,
      },
      signal: AbortSignal.timeout(5000),
    })

    if (!response.ok) {
      console.error('Supabase health check failed', response.status)
      return c.json({ ok: false, error: 'Supabase is unavailable' }, 503)
    }

    return c.json({ ok: true, supabase: 'reachable' })
  } catch (error) {
    console.error('Supabase health check failed', error)
    return c.json({ ok: false, error: 'Supabase is unavailable' }, 503)
  }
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

  let method: 'copyMessage' | 'sendMessage'
  let payload: Record<string, unknown>

  if (message.text === undefined) {
    method = 'copyMessage'
    payload = {
      chat_id: message.chat.id,
      from_chat_id: message.chat.id,
      message_id: message.message_id,
    }
  } else {
    method = 'sendMessage'

    const question = message.text.trim()
    const openRouterKey = env?.OPENROUTER_API_KEY
    if (!openRouterKey) {
      payload = {
        chat_id: message.chat.id,
        text: 'I’m not connected to OpenRouter yet. Add OPENROUTER_API_KEY to the server environment, then try again.',
      }
    } else {
      try {
        const openRouter = createOpenAI({
          apiKey: openRouterKey,
          baseURL: 'https://openrouter.ai/api/v1',
          headers: { 'X-Title': 'Personal Assistant' },
        })
        const { text } = await generateText({
          model: openRouter.chat(env?.OPENROUTER_MODEL?.trim() || 'openrouter/free'),
          instructions: 'You are Personal Assistant, a helpful Telegram assistant. Answer the user directly in clear, concise language. Do not repeat their question as the answer. If you are unsure, say so.',
          prompt: question,
          maxOutputTokens: 500,
          abortSignal: AbortSignal.timeout(20000),
        })

        payload = {
          chat_id: message.chat.id,
          text: text.trim().slice(0, 4000) || 'I could not come up with an answer. Please try asking another way.',
        }
      } catch (error) {
        console.error('AI reply generation failed', error)
        payload = {
          chat_id: message.chat.id,
          text: 'I hit a problem while preparing that answer. Please try again in a moment.',
        }
      }
    }
  }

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
