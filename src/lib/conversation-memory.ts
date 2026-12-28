import type { ModelMessage } from 'ai'
import { getSupabaseAdminClient } from './supabase.js'

type StoredMessage = {
  role: 'user' | 'assistant'
  content: string
  message_id: number
}

const HISTORY_LIMIT = 20
const MAX_STORED_CONTENT = 8_000

export async function rememberUserMessage(
  chatId: number,
  messageId: number,
  content: string
): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from('telegram_conversation_messages')
    .upsert(
      {
        chat_id: chatId,
        message_id: messageId,
        role: 'user',
        content: content.slice(0, MAX_STORED_CONTENT),
      },
      { onConflict: 'chat_id,message_id,role' }
    )

  if (error) throw error
}

export async function getConversationHistory(chatId: number): Promise<ModelMessage[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from('telegram_conversation_messages')
    .select('role, content, message_id')
    .eq('chat_id', chatId)
    .order('message_id', { ascending: false })
    .order('role', { ascending: true })
    .limit(HISTORY_LIMIT)

  if (error) throw error

  return ((data ?? []) as StoredMessage[])
    .reverse()
    .map(({ role, content }) => ({ role, content }))
}

export async function rememberAssistantMessage(
  chatId: number,
  messageId: number,
  content: string
): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from('telegram_conversation_messages')
    .upsert(
      {
        chat_id: chatId,
        message_id: messageId,
        role: 'assistant',
        content: content.slice(0, MAX_STORED_CONTENT),
      },
      { onConflict: 'chat_id,message_id,role' }
    )

  if (error) throw error
}
