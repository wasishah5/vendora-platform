import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { chatService } from '../../services/chat.service.js';
import { useAuthStore } from '../../stores/authStore.js';

// Speech-bubble button next to the bell. Polls the unread total from
// /chat/conversations every 30 s. Hidden for admins (no chat role) and
// for guests.
export default function ChatIcon() {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const enabled = isAuthenticated && (role === 'buyer' || role === 'vendor');

  const q = useQuery({
    queryKey: ['chat', 'conversations', 'badge'],
    queryFn: chatService.listConversations,
    enabled,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });

  if (!enabled) return null;

  const unread = q.data?.unreadTotal || 0;

  return (
    <button
      type="button"
      onClick={() => navigate('/messages')}
      className="relative grid h-9 w-9 place-items-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-navy"
      aria-label={`Messages (${unread} unread)`}
      title="Messages"
    >
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4-.83L3 21l1.83-5A8.07 8.07 0 013 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
        />
      </svg>
      {unread > 0 && (
        <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  );
}
