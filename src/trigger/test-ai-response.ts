import { createOpenAI } from '@ai-sdk/openai'
import { generateText } from 'ai'
import { task } from '@trigger.dev/sdk'

export const testAiResponse = task({
  id: 'test-ai-response',
  retry: { maxAttempts: 1 },
  run: async () => {
    const env = (globalThis as typeof globalThis & {
      process?: { env?: Record<string, string | undefined> }
    }).process?.env
    const apiKey = env?.OPENROUTER_API_KEY
    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY is not configured for Trigger.dev')
    }

    const openRouter = createOpenAI({
      apiKey,
      baseURL: 'https://openrouter.ai/api/v1',
      headers: { 'X-Title': 'Personal Assistant Test' },
    })
    const { text } = await generateText({
      model: openRouter.chat(
        env?.OPENROUTER_MODEL?.trim() || 'openrouter/free'
      ),
      instructions: 'You are a helpful assistant. Keep responses short and clear.',
      prompt: 'Say hello in one short sentence.',
      maxOutputTokens: 100,
      abortSignal: AbortSignal.timeout(20_000),
    })

    return { text: text.trim() }
  },
})
