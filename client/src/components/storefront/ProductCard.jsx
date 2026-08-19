import { Link } from 'react-router-dom';
import StarRating from './StarRating.jsx';
import PriceTag from './PriceTag.jsx';
import { useCartMutations } from '../../hooks/useCart.js';
import { useWishlist, useWishlistMutations } from '../../hooks/useWishlist.js';
import { useAuthStore } from '../../stores/authStore.js';

export default function ProductCard({ product }) {
  const image = product.images?.[0]?.url;
  const vendor = product.vendorId;

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const showBuyerActions = !isAuthenticated || role === 'buyer';

  const cart = useCartMutations();
  const wishlist = useWishlist();
  const wishlistMuts = useWishlistMutations();

  const inWishlist = wishlist.productIdSet?.has(String(product._id));
  const inStock = product.stock > 0 && product.status === 'active';

  const onAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!inStock) return;
    cart.addItem({ product, qty: 1 });
  };

  const onHeart = (e) => {
    e.preventDefault();
    e.stopPropagation();
    wishlistMuts.toggle(product._id, inWishlist);
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <Link
        to={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-slate-100"
      >
        {image ? (
          <img
            src={image}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-slate-400">
            No image
          </div>
        )}
        {showBuyerActions && (
          <button
            type="button"
            onClick={onHeart}
            className={`absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 shadow-sm transition hover:bg-white ${
              inWishlist ? 'text-rose-500' : 'text-slate-500 hover:text-rose-500'
            }`}
            aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
            title={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
          >
            <svg
              className="h-4 w-4"
              fill={inWishlist ? 'currentColor' : 'none'}
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4.318 6.318a4.5 4.5 0 010 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
              />
            </svg>
          </button>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <Link
          to={`/products/${product.slug}`}
          className="line-clamp-2 text-sm font-medium text-slate-800 hover:text-navy"
          title={product.name}
        >
          {product.name}
        </Link>

        {vendor?.shopName && (
          <Link
            to={`/shops/${vendor.slug}`}
            className="truncate text-xs text-slate-500 hover:text-navy"
            onClick={(e) => e.stopPropagation()}
          >
            by {vendor.shopName}
          </Link>
        )}

        {product.ratingsCount > 0 ? (
          <StarRating value={product.ratingsAvg || 0} count={product.ratingsCount} />
        ) : (
          <p className="text-xs text-slate-400">No reviews yet</p>
        )}

        <div className="mt-auto pt-1">
          <PriceTag
            price={product.price}
            compareAtPrice={product.compareAtPrice}
            size="sm"
          />
        </div>

        {showBuyerActions && (
          <button
            type="button"
            onClick={onAdd}
            disabled={!inStock}
            className="mt-2 w-full rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {inStock ? 'Add to Cart' : 'Out of stock'}
          </button>
        )}
      </div>
    </article>
  );
}
