import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | undefined

export function getSupabaseConfig(): { url: string; publishableKey: string } {
  const env = (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }).process?.env
  const url = env?.SUPABASE_URL
  const publishableKey = env?.SUPABASE_PUBLISHABLE_KEY

  if (!url || !publishableKey) {
    throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured')
  }

  return { url, publishableKey }
}

export function getSupabaseClient(): SupabaseClient {
  const { url, publishableKey } = getSupabaseConfig()

  client ??= createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })

  return client
}
