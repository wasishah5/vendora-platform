import { Link, useSearchParams } from 'react-router-dom';

export default function OrdersFailedPage() {
  const [params] = useSearchParams();
  const reason = params.get('reason');

  return (
    <div className="container py-12">
      <div className="mx-auto max-w-md space-y-5 rounded-lg border border-rose-200 bg-rose-50 p-6 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-rose-100 text-rose-600">
          <svg className="h-7 w-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4a2 2 0 00-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z" />
          </svg>
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-rose-900">Payment failed</h1>
          <p className="text-sm text-rose-800">
            {reason || 'Your payment couldn’t be completed. Your card was not charged.'}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Link
            to="/checkout"
            className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
          >
            Try again
          </Link>
          <Link
            to="/cart"
            className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to cart
          </Link>
        </div>
      </div>
    </div>
  );
}
