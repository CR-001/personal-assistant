import { Hono } from 'hono'
import { generateText } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { runs, tasks } from '@trigger.dev/sdk'
import type { testAiResponse } from './trigger/test-ai-response.js'
import { getSupabaseClient, getSupabaseConfig } from './lib/supabase.js'
import {
  getConversationHistory,
  rememberAssistantMessage,
  rememberUserMessage,
} from './lib/conversation-memory.js'

const app = new Hono()

app.get('/', (c) => {
  return c.text('Hello Vercel!')
})

app.get('/marco', (c) => {
  return c.text('polo')
})

// Temporary test endpoint — publicly accessible. Will be removed later.
// Triggers an AI SDK task through Trigger.dev and returns its generated text.
app.get('/test/ai', async (c) => {
  const env = (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }).process?.env
  if (!env?.TRIGGER_SECRET_KEY) {
    return c.json(
      { ok: false, error: 'TRIGGER_SECRET_KEY not configured' },
      503
    )
  }

  try {
    const handle = await tasks.trigger<typeof testAiResponse>(
      'test-ai-response',
      undefined
    )
    const run = await runs.poll(handle, { pollIntervalMs: 500 })

    if (!run.isSuccess || !run.output) {
      console.error('Trigger.dev AI test task failed', run.error)
      return c.json({ ok: false, error: 'AI task failed' }, 502)
    }

    c.header('Cache-Control', 'no-store')
    return c.json({ ok: true, text: run.output.text })
  } catch (error) {
    console.error('Trigger.dev AI test request failed', error)
    return c.json({ ok: false, error: 'AI task could not be completed' }, 502)
  }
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
  let payload: Record<string, unknown> = { chat_id: message.chat.id }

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
      let history: Awaited<ReturnType<typeof getConversationHistory>> | undefined
      try {
        await rememberUserMessage(message.chat.id, message.message_id, question)
        history = await getConversationHistory(message.chat.id)
      } catch (error) {
        console.error('Telegram conversation memory read/write failed', error)
        payload = {
          chat_id: message.chat.id,
          text: 'I could not access conversation memory. Please check the bot’s Supabase setup and try again.',
        }
      }

      if (history) {
        try {
          const openRouter = createOpenAI({
            apiKey: openRouterKey,
            baseURL: 'https://openrouter.ai/api/v1',
            headers: { 'X-Title': 'Personal Assistant' },
          })
          const { text } = await generateText({
            model: openRouter.chat(env?.OPENROUTER_MODEL?.trim() || 'openrouter/free'),
            instructions: 'You are Personal Assistant, a helpful Telegram assistant. Answer the user directly in clear, concise language. Use earlier messages for context when relevant. Do not repeat their question as the answer. If you are unsure, say so.',
            messages: history,
            maxOutputTokens: 500,
            abortSignal: AbortSignal.timeout(20000),
          })

          const answer = text.trim().slice(0, 4000) || 'I could not come up with an answer. Please try asking another way.'
          try {
            await rememberAssistantMessage(message.chat.id, message.message_id, answer)
          } catch (error) {
            console.error('Telegram assistant message could not be saved', error)
          }

          payload = {
            chat_id: message.chat.id,
            text: answer,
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
