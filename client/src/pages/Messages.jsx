import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { chatService } from '../services/chat.service.js';
import { Button } from '../components/ui/Button.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { getSocket, closeSocket } from '../lib/socket.js';

// Polling cadence for the conversation detail. Socket.io tightens this to
// realtime when connected — polling is the fallback so the page works even
// if the socket layer is down.
const DETAIL_POLL_MS = 5000;
const LIST_POLL_MS = 15000;

export default function MessagesPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  const selectedId = params.get('c') || null;

  const listQ = useQuery({
    queryKey: ['chat', 'conversations'],
    queryFn: chatService.listConversations,
    refetchInterval: LIST_POLL_MS,
  });

  // Auto-select the first conversation on load if none is in the URL.
  useEffect(() => {
    if (selectedId) return;
    const first = listQ.data?.items?.[0];
    if (first) setParams({ c: String(first._id) }, { replace: true });
  }, [selectedId, listQ.data, setParams]);

  // Socket.io — best-effort. If the connection fails the polling
  // fallbacks cover everything; nothing else on the page depends on it.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const onMessage = ({ conversationId }) => {
      // Cheap approach: invalidate, let React Query refetch. Avoids
      // splicing the message into the wrong cache slot.
      queryClient.invalidateQueries({ queryKey: ['chat', 'conversations'] });
      queryClient.invalidateQueries({ queryKey: ['chat', 'conversation', conversationId] });
    };
    socket.on('message:new', onMessage);
    return () => {
      socket.off('message:new', onMessage);
    };
  }, [queryClient]);

  // Cleanly disconnect when leaving the page so the socket isn't holding
  // a connection open across the whole app session.
  useEffect(() => () => closeSocket(), []);

  const items = listQ.data?.items || [];

  return (
    <div className="container py-6">
      <header className="mb-4">
        <h1 className="text-2xl font-semibold text-navy">Messages</h1>
        <p className="text-sm text-slate-500">
          {user?.role === 'buyer'
            ? 'Chat with the vendors you’ve ordered from.'
            : 'Reply to your buyers about open orders.'}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-0 overflow-hidden rounded-lg border border-slate-200 bg-white md:grid-cols-[300px_1fr]">
        <Sidebar
          loading={listQ.isLoading}
          items={items}
          selectedId={selectedId}
          onSelect={(id) => setParams({ c: String(id) }, { replace: true })}
          role={user?.role}
        />
        <Pane
          conversationId={selectedId}
          onAfterSend={() => {
            queryClient.invalidateQueries({ queryKey: ['chat', 'conversations'] });
          }}
          onBack={() => navigate(-1)}
        />
      </div>
    </div>
  );
}

function Sidebar({ loading, items, selectedId, onSelect, role }) {
  if (loading) {
    return (
      <aside className="border-r border-slate-200 p-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="mb-2 h-14 animate-pulse rounded-md bg-slate-100" />
        ))}
      </aside>
    );
  }
  if (items.length === 0) {
    return (
      <aside className="border-r border-slate-200 p-6 text-center text-sm text-slate-500">
        {role === 'buyer'
          ? 'No conversations yet. Open an order and tap "Contact seller" to start one.'
          : 'No conversations yet. Buyers can reach you from any of your orders.'}
      </aside>
    );
  }
  return (
    <aside className="max-h-[70vh] overflow-y-auto border-r border-slate-200 md:max-h-[80vh]">
      <ul className="divide-y divide-slate-100">
        {items.map((c) => {
          const selected = String(c._id) === String(selectedId);
          return (
            <li key={c._id}>
              <button
                type="button"
                onClick={() => onSelect(c._id)}
                className={`flex w-full items-start gap-3 px-3 py-3 text-left transition ${
                  selected ? 'bg-slate-50' : 'hover:bg-slate-50'
                }`}
              >
                <Avatar name={c.otherParty?.name || '?'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className={`truncate text-sm ${c.unread > 0 ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}`}>
                      {c.otherParty?.name || 'Unknown'}
                    </p>
                    <span className="flex-none text-[11px] text-slate-400">
                      {relativeTime(c.lastMessageAt)}
                    </span>
                  </div>
                  <p
                    className={`truncate text-xs ${
                      c.unread > 0 ? 'text-slate-700' : 'text-slate-500'
                    }`}
                  >
                    {c.lastMessagePreview || 'No messages yet'}
                  </p>
                </div>
                {c.unread > 0 && (
                  <span className="ml-2 grid h-5 min-w-[1.25rem] flex-none place-items-center rounded-full bg-rose-500 px-1.5 text-[10px] font-semibold text-white">
                    {c.unread > 99 ? '99+' : c.unread}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

function Pane({ conversationId, onAfterSend }) {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?._id);
  const scrollerRef = useRef(null);
  const [draft, setDraft] = useState('');

  const detailQ = useQuery({
    queryKey: ['chat', 'conversation', conversationId],
    queryFn: () => chatService.getConversation(conversationId),
    enabled: Boolean(conversationId),
    refetchInterval: conversationId ? DETAIL_POLL_MS : false,
  });

  // Auto-scroll to bottom on every fresh batch of messages.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [detailQ.data?.messages?.length, conversationId]);

  const send = useMutation({
    mutationFn: (body) => chatService.sendMessage(conversationId, body),
    onSuccess: () => {
      setDraft('');
      queryClient.invalidateQueries({ queryKey: ['chat', 'conversation', conversationId] });
      onAfterSend?.();
    },
  });

  if (!conversationId) {
    return (
      <section className="grid place-items-center p-12 text-sm text-slate-500">
        Select a conversation to start reading.
      </section>
    );
  }

  if (detailQ.isLoading) {
    return (
      <section className="space-y-3 p-6">
        <div className="h-12 animate-pulse rounded bg-slate-100" />
        <div className="h-12 w-3/4 animate-pulse rounded bg-slate-100" />
        <div className="ml-auto h-12 w-2/3 animate-pulse rounded bg-slate-100" />
      </section>
    );
  }
  if (detailQ.isError || !detailQ.data) {
    return (
      <section className="p-6 text-sm text-rose-700">
        Couldn’t load this conversation.
      </section>
    );
  }

  const { conversation, messages } = detailQ.data;
  const meRole = conversation.role; // 'buyer' | 'vendor'

  const onSubmit = (e) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || send.isPending) return;
    send.mutate(trimmed);
  };

  return (
    <section className="flex max-h-[70vh] flex-col md:max-h-[80vh]">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <Avatar name={conversation.otherParty?.name || '?'} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {conversation.otherParty?.name || 'Conversation'}
            </p>
            <p className="text-xs text-slate-500">
              {conversation.otherParty?.role === 'vendor' ? 'Vendor' : 'Buyer'}
              {conversation.orderId ? ' · linked to an order' : ''}
            </p>
          </div>
        </div>
      </header>

      <div ref={scrollerRef} className="flex-1 space-y-2 overflow-y-auto bg-slate-50 px-4 py-4">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No messages yet. Say hi!
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.senderRole === meRole;
            return <Bubble key={m._id} message={m} mine={mine} />;
          })
        )}
      </div>

      <form
        onSubmit={onSubmit}
        className="flex items-end gap-2 border-t border-slate-200 bg-white px-3 py-3"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter to send, Shift+Enter for newline.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSubmit(e);
            }
          }}
          rows={1}
          maxLength={2000}
          placeholder="Type a message…"
          className="min-h-[40px] flex-1 resize-none rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
        />
        <Button type="submit" disabled={!draft.trim() || send.isPending}>
          {send.isPending ? 'Sending…' : 'Send'}
        </Button>
      </form>
    </section>
  );
}

function Bubble({ message, mine }) {
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[80%] rounded-lg px-3 py-2 text-sm shadow-sm ${
          mine ? 'bg-navy text-white' : 'bg-white text-slate-800 ring-1 ring-slate-200'
        }`}
      >
        <p className="whitespace-pre-line">{message.body}</p>
        <div className={`mt-1 flex items-center gap-1 text-[10px] ${mine ? 'text-white/70' : 'text-slate-400'}`}>
          <span>{formatTime(message.createdAt)}</span>
          {mine && message.seenAt && <span aria-label="Seen">· Seen</span>}
        </div>
      </div>
    </div>
  );
}

function Avatar({ name }) {
  const initials = (name || '?')
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-navy text-xs font-semibold text-white">
      {initials}
    </span>
  );
}

function formatTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function relativeTime(d) {
  if (!d) return '';
  const ms = Date.now() - new Date(d).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const day = Math.round(h / 24);
  if (day < 7) return `${day}d`;
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
