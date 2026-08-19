export default function SecurityBadge({ className = '' }) {
  return (
    <div
      className={`flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600 ${className}`}
    >
      <svg className="h-4 w-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 11c0-1.1.9-2 2-2s2 .9 2 2v3a2 2 0 11-4 0v-3zM5 11V8a7 7 0 1114 0v3M5 11h14v9a1 1 0 01-1 1H6a1 1 0 01-1-1v-9z"
        />
      </svg>
      <span>
        Secure checkout — your card details are encrypted by Stripe and never touch our servers.
      </span>
    </div>
  );
}
