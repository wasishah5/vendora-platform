export default function PriceTag({ price, compareAtPrice, size = 'md', currency = 'Rs.' }) {
  const hasDiscount =
    typeof compareAtPrice === 'number' && compareAtPrice > 0 && compareAtPrice > price;
  const pctOff = hasDiscount
    ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100)
    : 0;

  const priceCls =
    size === 'lg' ? 'text-2xl font-bold' : size === 'sm' ? 'text-sm font-semibold' : 'text-base font-semibold';
  const compareCls = size === 'lg' ? 'text-base' : 'text-xs';

  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className={`text-navy ${priceCls}`}>
        {currency} {Number(price).toLocaleString()}
      </span>
      {hasDiscount && (
        <>
          <span className={`text-slate-400 line-through ${compareCls}`}>
            {currency} {Number(compareAtPrice).toLocaleString()}
          </span>
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
            {pctOff}% off
          </span>
        </>
      )}
    </div>
  );
}
