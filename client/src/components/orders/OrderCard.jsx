import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge.jsx';
import { formatPrice } from '../../utils/format.js';

function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function OrderCard({ order, detailHref }) {
  const items = order.items || [];
  const preview = items.slice(0, 2);
  const extra = Math.max(0, items.length - preview.length);

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4 transition hover:border-slate-300">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-3">
          <p className="text-sm font-semibold text-slate-900">{order.orderNumber}</p>
          <StatusBadge status={order.status} />
          {order.paymentMethod === 'cod' && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
              💰 COD
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500">Placed {fmtDate(order.createdAt)}</p>
      </header>

      <div className="mt-3 flex flex-wrap items-start gap-4">
        <div className="min-w-[140px] flex-1">
          {order.vendor?.shopName && (
            <Link
              to={`/shops/${order.vendor.slug}`}
              className="text-xs font-medium text-navy hover:underline"
            >
              {order.vendor.shopName}
            </Link>
          )}
          <ul className="mt-2 flex items-center gap-2">
            {preview.map((it, i) => (
              <li key={`${it.productId}-${i}`} className="flex items-center gap-2">
                <div className="h-10 w-10 flex-none overflow-hidden rounded bg-slate-100">
                  {it.image ? (
                    <img src={it.image} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
              </li>
            ))}
            {extra > 0 && (
              <li className="text-xs text-slate-500">and {extra} more</li>
            )}
          </ul>
        </div>

        <div className="flex flex-col items-end gap-2">
          <p className="text-base font-bold text-slate-900">{formatPrice(order.total)}</p>
          <Link
            to={detailHref}
            className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-navy hover:text-navy"
          >
            View details
          </Link>
        </div>
      </div>
    </article>
  );
}
