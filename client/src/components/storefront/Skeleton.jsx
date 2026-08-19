export function SkeletonProductCard() {
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="aspect-square animate-pulse bg-slate-200" />
      <div className="flex flex-col gap-2 p-3">
        <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200" />
        <div className="h-3 w-2/5 animate-pulse rounded bg-slate-200" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200" />
        <div className="h-5 w-1/2 animate-pulse rounded bg-slate-200" />
      </div>
    </div>
  );
}

export function SkeletonCategoryCard() {
  return (
    <div className="aspect-[4/3] animate-pulse rounded-lg bg-slate-200" />
  );
}

export function SkeletonVendorCard() {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="h-24 animate-pulse bg-slate-200" />
      <div className="flex flex-col gap-2 px-4 pb-4 pt-8">
        <div className="h-4 w-3/5 animate-pulse rounded bg-slate-200" />
        <div className="h-3 w-full animate-pulse rounded bg-slate-200" />
        <div className="h-3 w-4/5 animate-pulse rounded bg-slate-200" />
        <div className="mt-2 h-7 w-full animate-pulse rounded bg-slate-200" />
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 8, Component = SkeletonProductCard, className = '' }) {
  return (
    <div className={className}>
      {Array.from({ length: count }, (_, i) => (
        <Component key={i} />
      ))}
    </div>
  );
}
