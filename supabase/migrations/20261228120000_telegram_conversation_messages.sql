create table if not exists public.telegram_conversation_messages (
  chat_id bigint not null,
  message_id bigint not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now(),
  primary key (chat_id, message_id, role)
);

create index if not exists telegram_conversation_messages_recent_idx
  on public.telegram_conversation_messages (chat_id, message_id desc);

alter table public.telegram_conversation_messages enable row level security;
revoke all on table public.telegram_conversation_messages from anon, authenticated;
grant all on table public.telegram_conversation_messages to service_role;
