import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { reviewService } from '../../services/review.service.js';
import StarRating from '../storefront/StarRating.jsx';

// Mounted inside the "Reviews" tab on the product detail page. Owns its own
// state for sort + page so changing them doesn't disturb the rest of the
// page.
export default function ProductReviews({ productId }) {
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ['reviews', 'product', productId, { sort, page }],
    queryFn: () => reviewService.listForProduct(productId, { sort, page, limit: 10 }),
    enabled: Boolean(productId),
    placeholderData: (prev) => prev,
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
        <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
      </div>
    );
  }

  if (error) {
    return (
      <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
        Couldn&apos;t load reviews.
      </p>
    );
  }

  const total = data?.total || 0;
  const ratingsAvg = data?.ratingsAvg || 0;
  const distribution = data?.distribution || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  if (total === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-medium text-slate-700">No reviews yet.</p>
        <p className="mt-1 text-xs text-slate-500">
          Buy this product and be the first to review it!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SummaryCard ratingsAvg={ratingsAvg} total={total} distribution={distribution} />

      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {total} review{total === 1 ? '' : 's'}
        </p>
        <select
          value={sort}
          onChange={(e) => {
            setPage(1);
            setSort(e.target.value);
          }}
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
        >
          <option value="newest">Newest first</option>
          <option value="highest">Highest rated</option>
          <option value="lowest">Lowest rated</option>
        </select>
      </div>

      <ul className="space-y-4">
        {data.items.map((r) => (
          <ReviewItem key={r._id} review={r} />
        ))}
      </ul>

      {data.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <p className="text-xs text-slate-500">
            Page {data.page} of {data.totalPages}
          </p>
          <button
            type="button"
            disabled={page >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ ratingsAvg, total, distribution }) {
  return (
    <section className="grid gap-6 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-[180px_1fr]">
      <div className="flex flex-col items-center justify-center border-b border-slate-100 pb-4 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-6">
        <p className="text-4xl font-bold text-slate-900">{ratingsAvg.toFixed(1)}</p>
        <StarRating value={ratingsAvg} size="md" />
        <p className="mt-1 text-xs text-slate-500">{total} review{total === 1 ? '' : 's'}</p>
      </div>
      <ul className="space-y-1.5">
        {[5, 4, 3, 2, 1].map((star) => {
          const count = distribution[star] || 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          return (
            <li key={star} className="flex items-center gap-3 text-xs">
              <span className="w-8 font-medium text-slate-700">{star}★</span>
              <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100">
                <div
                  className="h-full bg-amber-400"
                  style={{ width: `${pct}%` }}
                  aria-hidden="true"
                />
              </div>
              <span className="w-12 text-right text-slate-500">{pct}%</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ReviewItem({ review }) {
  const firstName = (review.buyer?.name || 'Buyer').split(/\s+/)[0];
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StarRating value={review.rating} size="sm" />
          <p className="text-sm font-semibold text-slate-900">{review.title}</p>
        </div>
        <p className="text-xs text-slate-500">
          {firstName} · {relativeTime(review.createdAt)}
        </p>
      </header>
      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
        {review.comment}
      </p>
    </li>
  );
}

function relativeTime(d) {
  if (!d) return '';
  const ms = Date.now() - new Date(d).getTime();
  const sec = Math.round(ms / 1000);
  if (sec < 60) return 'just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? '' : 's'} ago`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day} day${day === 1 ? '' : 's'} ago`;
  const mo = Math.round(day / 30);
  if (mo < 12) return `${mo} month${mo === 1 ? '' : 's'} ago`;
  const yr = Math.round(mo / 12);
  return `${yr} year${yr === 1 ? '' : 's'} ago`;
}
