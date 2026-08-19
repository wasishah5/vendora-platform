// Color mapping for order statuses. Used by both buyer and vendor UIs so the
// same status reads consistently across the app.
const TONES = {
  pending_payment: 'bg-amber-50 text-amber-700 ring-amber-200',
  paid: 'bg-blue-50 text-blue-700 ring-blue-200',
  confirmed: 'bg-blue-50 text-blue-700 ring-blue-200',
  processing: 'bg-orange-50 text-orange-700 ring-orange-200',
  shipped: 'bg-purple-50 text-purple-700 ring-purple-200',
  delivered: 'bg-green-50 text-green-700 ring-green-200',
  cancelled: 'bg-slate-100 text-slate-600 ring-slate-200',
  refunded: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const LABELS = {
  pending_payment: 'Pending payment',
  paid: 'Paid',
  confirmed: 'Confirmed',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

export default function StatusBadge({ status, className = '' }) {
  const tone = TONES[status] || 'bg-slate-100 text-slate-600 ring-slate-200';
  const label = LABELS[status] || status;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone} ${className}`}
    >
      {label}
    </span>
  );
}
