import { Link } from 'react-router-dom';
import { useWishlist, useWishlistMutations } from '../hooks/useWishlist.js';
import { formatPrice } from '../utils/format.js';
import EmptyState from '../components/storefront/EmptyState.jsx';

export default function WishlistPage() {
  const wishlist = useWishlist();
  const muts = useWishlistMutations();

  const inStockItems = wishlist.items.filter((i) => i.inStock);

  if (wishlist.loading) {
    return (
      <div className="container py-8">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  if (wishlist.items.length === 0) {
    return (
      <div className="container py-12">
        <h1 className="mb-6 text-2xl font-semibold text-navy">My Wishlist</h1>
        <EmptyState
          icon="box"
          title="Your wishlist is empty"
          description="Tap the heart on any product to save it here."
          action={
            <Link
              to="/products"
              className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
            >
              Browse products
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-navy">
          My Wishlist ({wishlist.count})
        </h1>
        <button
          type="button"
          onClick={() => inStockItems.forEach((i) => muts.moveToCart(i._id))}
          disabled={inStockItems.length === 0 || muts.moveMutation.isPending}
          className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Move all available to cart ({inStockItems.length})
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {wishlist.items.map((item) => (
          <WishlistCard key={item._id} item={item} muts={muts} />
        ))}
      </div>
    </div>
  );
}

function WishlistCard({ item, muts }) {
  const isPending =
    (muts.moveMutation.isPending && muts.moveMutation.variables === item._id) ||
    (muts.removeMutation.isPending && muts.removeMutation.variables === item._id);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => muts.remove(item._id)}
        className="absolute right-2 top-2 z-10 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-slate-500 shadow hover:bg-white hover:text-rose-600"
        aria-label="Remove from wishlist"
        title="Remove"
        disabled={isPending}
      >
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      <Link
        to={`/products/${item.slug}`}
        className="relative block aspect-square overflow-hidden bg-slate-100"
      >
        {item.image?.url ? (
          <img
            src={item.image.url}
            alt={item.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-slate-400">No image</div>
        )}
        {!item.inStock && (
          <div className="absolute inset-0 grid place-items-center bg-white/70">
            <span className="rounded-md bg-slate-900/80 px-2 py-1 text-xs font-medium text-white">
              Out of stock
            </span>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <Link
          to={`/products/${item.slug}`}
          className="line-clamp-2 text-sm font-medium text-slate-800 hover:text-navy"
          title={item.name}
        >
          {item.name}
        </Link>
        {item.vendor?.shopName && (
          <Link
            to={`/shops/${item.vendor.slug}`}
            className="truncate text-xs text-slate-500 hover:text-navy"
          >
            by {item.vendor.shopName}
          </Link>
        )}
        <p className="text-sm font-semibold text-slate-900">{formatPrice(item.price)}</p>

        <div className="mt-auto pt-2">
          {item.inStock ? (
            <button
              type="button"
              onClick={() => muts.moveToCart(item._id)}
              disabled={isPending}
              className="w-full rounded-md bg-navy px-3 py-2 text-xs font-medium text-white hover:bg-navy-800 disabled:opacity-60"
            >
              {isPending ? 'Moving…' : 'Move to Cart'}
            </button>
          ) : (
            <button
              type="button"
              disabled
              title="Out of stock notification — coming soon"
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-500"
            >
              Out of stock — notify me
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
