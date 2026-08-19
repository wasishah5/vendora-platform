import { Link } from 'react-router-dom';
import { formatPrice } from '../../utils/format.js';

// Group flat items by vendor so the buyer sees how the cart will fan out at
// checkout (one order per vendor in Step 7). Items missing a vendor (because
// the underlying product was deleted) collapse into a single "Unknown shop".
function groupByVendor(items) {
  const groups = new Map();
  for (const item of items) {
    const vendor = item.product?.vendor;
    const key = vendor?._id || vendor?.slug || 'unknown';
    if (!groups.has(key)) {
      groups.set(key, { vendor: vendor || { shopName: 'Unknown shop' }, items: [] });
    }
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
}

export function CartLineList({ items, onUpdate, onRemove, compact = false }) {
  const groups = groupByVendor(items);
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.vendor._id || g.vendor.slug || 'unknown'} className="space-y-3">
          <header className="flex items-center justify-between">
            {g.vendor.slug ? (
              <Link
                to={`/shops/${g.vendor.slug}`}
                className="text-xs font-semibold uppercase tracking-wide text-slate-600 hover:text-navy"
              >
                {g.vendor.shopName}
              </Link>
            ) : (
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {g.vendor.shopName}
              </span>
            )}
            <span className="text-xs text-slate-400">
              {g.items.length} {g.items.length === 1 ? 'item' : 'items'}
            </span>
          </header>
          <ul className="space-y-3">
            {g.items.map((item) => (
              <CartLine
                key={item._id}
                item={item}
                onUpdate={onUpdate}
                onRemove={onRemove}
                compact={compact}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function CartLine({ item, onUpdate, onRemove, compact }) {
  const product = item.product;
  const unavailable = item.unavailable || !product;
  const stock = product?.stock ?? 0;
  const max = Math.min(stock, 99);
  const lineTotal = (product?.price || item.priceSnapshot || 0) * item.qty;

  return (
    <li className={`flex gap-3 ${compact ? '' : 'border-b border-slate-100 pb-4 last:border-0 last:pb-0'}`}>
      <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-md bg-slate-100">
        {product?.image?.url ? (
          <img
            src={product.image.url}
            alt={product.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-xs text-slate-400">No image</div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start justify-between gap-2">
          <Link
            to={product?.slug ? `/products/${product.slug}` : '#'}
            className="line-clamp-2 text-sm font-medium text-slate-900 hover:text-navy"
            title={product?.name}
          >
            {product?.name || 'Item no longer available'}
          </Link>
          <button
            type="button"
            onClick={() => onRemove(item.productId)}
            className="grid h-6 w-6 flex-shrink-0 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Remove from cart"
            title="Remove"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {unavailable ? (
          <p className="inline-block rounded bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
            Unavailable
          </p>
        ) : (
          <p className="text-xs text-slate-500">{formatPrice(product.price)} each</p>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          {!unavailable ? (
            <QtyStepper
              value={item.qty}
              min={1}
              max={max}
              onChange={(qty) => onUpdate(item.productId, qty)}
            />
          ) : (
            <span className="text-xs text-slate-400">qty {item.qty}</span>
          )}
          <span className="text-sm font-semibold text-slate-900">
            {formatPrice(lineTotal)}
          </span>
        </div>
      </div>
    </li>
  );
}

function QtyStepper({ value, min = 1, max = 99, onChange }) {
  return (
    <div className="inline-flex items-center rounded-md border border-slate-300">
      <button
        type="button"
        className="px-2 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label="Decrease quantity"
      >
        −
      </button>
      <span className="min-w-[2rem] border-x border-slate-300 px-2 py-1 text-center text-sm">
        {value}
      </span>
      <button
        type="button"
        className="px-2 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Increase quantity"
      >
        +
      </button>
    </div>
  );
}
