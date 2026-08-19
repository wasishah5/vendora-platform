import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storefrontService } from '../services/storefront.service.js';
import { recommendationsService } from '../services/recommendations.service.js';
import { useAuthStore } from '../stores/authStore.js';
import StarRating from '../components/storefront/StarRating.jsx';
import PriceTag from '../components/storefront/PriceTag.jsx';
import ProductCard from '../components/storefront/ProductCard.jsx';
import Breadcrumb from '../components/storefront/Breadcrumb.jsx';
import EmptyState from '../components/storefront/EmptyState.jsx';
import { SkeletonProductCard } from '../components/storefront/Skeleton.jsx';
import ProductReviews from '../components/reviews/ProductReviews.jsx';
import { useCartMutations } from '../hooks/useCart.js';
import { useWishlist, useWishlistMutations } from '../hooks/useWishlist.js';
import { useCartStore } from '../stores/cartStore.js';

export default function ProductDetail() {
  const { slug } = useParams();
  const productQuery = useQuery({
    queryKey: ['storefront', 'product', slug],
    queryFn: () => storefrontService.getProductBySlug(slug),
    retry: (failureCount, err) => {
      if (err?.response?.status === 404) return false;
      return failureCount < 1;
    },
  });

  if (productQuery.isLoading) {
    return (
      <div className="container py-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="aspect-square animate-pulse rounded-lg bg-slate-200" />
          <div className="space-y-4">
            <div className="h-6 w-3/4 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
            <div className="h-8 w-1/3 animate-pulse rounded bg-slate-200" />
            <div className="h-24 w-full animate-pulse rounded bg-slate-200" />
          </div>
        </div>
      </div>
    );
  }

  if (productQuery.isError && productQuery.error?.response?.status === 404) {
    return (
      <div className="container py-16">
        <EmptyState
          icon="search"
          title="Product not found"
          description="This product may have been removed or is no longer available."
          action={
            <Link
              to="/products"
              className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
            >
              Browse all products
            </Link>
          }
        />
      </div>
    );
  }

  if (productQuery.isError) {
    return (
      <div className="container py-8">
        <EmptyState
          icon="search"
          title="Couldn't load product"
          description="Please try again in a moment."
        />
      </div>
    );
  }

  const product = productQuery.data;
  return <ProductView product={product} />;
}

function ProductView({ product }) {
  const role = useAuthStore((s) => s.user?.role);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const showBuyerActions = !isAuthenticated || role === 'buyer';

  const cart = useCartMutations();
  const wishlist = useWishlist();
  const wishlistMuts = useWishlistMutations();
  const openDrawer = useCartStore((s) => s.openDrawer);

  const [activeImage, setActiveImage] = useState(0);
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState('description');

  const vendor = product.vendorId;
  const category = product.categoryId;
  const inStock = product.stock > 0;
  const inWishlist = wishlist.productIdSet?.has(String(product._id));

  // Reset gallery state on product change.
  useEffect(() => {
    setActiveImage(0);
    setQty(1);
  }, [product._id]);

  // "You may also like" — backend rule-based recommendations:
  // same-category candidates scored on shared-vendor + (future) shared-tag
  // bonuses. Falls back to an empty list if the subject has no peers, in
  // which case we hide the section entirely below.
  const relatedQuery = useQuery({
    queryKey: ['recommendations', 'similar', product._id],
    queryFn: () => recommendationsService.similar(product._id),
    enabled: Boolean(product._id),
    staleTime: 60_000,
  });

  const onCart = () => {
    if (!inStock) return;
    cart.addItem({ product, qty });
    openDrawer();
  };

  const onWishlist = () => {
    wishlistMuts.toggle(product._id, inWishlist);
  };

  return (
    <div className="container space-y-12 py-8">
      <Breadcrumb
        items={[
          { label: 'Home', to: '/' },
          { label: 'Products', to: '/products' },
          ...(category
            ? [
                {
                  label: category.name,
                  to: `/products?category=${category.slug}`,
                },
              ]
            : []),
          { label: product.name },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-2">
        <Gallery
          images={product.images || []}
          activeIndex={activeImage}
          onChange={setActiveImage}
          alt={product.name}
        />

        <div className="space-y-5">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            {product.name}
          </h1>

          {vendor && (
            <Link
              to={`/shops/${vendor.slug}`}
              className="inline-flex items-center gap-2 text-sm font-medium text-navy hover:underline"
            >
              {vendor.logo?.url && (
                <img
                  src={vendor.logo.url}
                  alt=""
                  className="h-6 w-6 rounded-full object-cover"
                />
              )}
              by {vendor.shopName}
            </Link>
          )}

          <StarRating
            value={product.ratingsAvg || 0}
            count={product.ratingsCount || 0}
            size="md"
            showLabel
          />

          <PriceTag
            price={product.price}
            compareAtPrice={product.compareAtPrice}
            size="lg"
          />

          <p
            className={`text-sm font-medium ${inStock ? 'text-emerald-600' : 'text-rose-600'}`}
          >
            {inStock
              ? `In stock — ${product.stock} available`
              : 'Out of stock'}
          </p>

          {inStock && (
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-slate-700">Quantity</span>
              <div className="inline-flex items-center rounded-md border border-slate-300">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  disabled={qty <= 1}
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <input
                  type="number"
                  min={1}
                  max={product.stock}
                  value={qty}
                  onChange={(e) => {
                    const v = Math.max(
                      1,
                      Math.min(product.stock, Number(e.target.value) || 1),
                    );
                    setQty(v);
                  }}
                  className="w-14 border-x border-slate-300 px-2 py-1.5 text-center text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) => Math.min(product.stock, q + 1))
                  }
                  className="px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  disabled={qty >= product.stock}
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
            </div>
          )}

          {showBuyerActions && (
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={onCart}
                disabled={!inStock}
                className="inline-flex items-center justify-center rounded-md bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Add to Cart
              </button>
              <button
                type="button"
                onClick={onWishlist}
                className={`inline-flex items-center justify-center rounded-md border px-5 py-2.5 text-sm font-semibold transition ${
                  inWishlist
                    ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <svg
                  className="mr-1.5 h-4 w-4"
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
                {inWishlist ? 'In Wishlist' : 'Add to Wishlist'}
              </button>
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="border-b border-slate-200">
          <nav className="flex gap-6">
            {[
              { id: 'description', label: 'Description' },
              { id: 'reviews', label: 'Reviews' },
              { id: 'vendor', label: 'Vendor' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-2 px-1 py-3 text-sm font-medium transition-colors ${
                  tab === t.id
                    ? 'border-navy text-navy'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="py-6">
          {tab === 'description' && (
            <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {product.description}
            </div>
          )}
          {tab === 'reviews' && <ProductReviews productId={product._id} />}
          {tab === 'vendor' && vendor && (
            <Link
              to={`/shops/${vendor.slug}`}
              className="flex items-center gap-4 rounded-lg border border-slate-200 bg-white p-4 transition hover:border-navy hover:shadow-sm"
            >
              {vendor.logo?.url ? (
                <img
                  src={vendor.logo.url}
                  alt=""
                  className="h-14 w-14 rounded-full object-cover"
                />
              ) : (
                <div className="grid h-14 w-14 place-items-center rounded-full bg-navy text-white">
                  {vendor.shopName?.[0] || '?'}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-slate-900">
                  {vendor.shopName}
                </h3>
                <p className="text-xs text-slate-500">Visit shop →</p>
              </div>
            </Link>
          )}
        </div>
      </div>

      {relatedQuery.isLoading ? (
        <section>
          <h2 className="mb-5 text-xl font-bold text-navy sm:text-2xl">You may also like</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonProductCard key={i} />
            ))}
          </div>
        </section>
      ) : relatedQuery.data?.length ? (
        <section>
          <h2 className="mb-5 text-xl font-bold text-navy sm:text-2xl">You may also like</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {relatedQuery.data.map((p) => (
              <ProductCard key={p._id} product={p} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Gallery({ images, activeIndex, onChange, alt }) {
  const containerRef = useRef(null);
  const touchStartX = useRef(null);

  const next = () => onChange((activeIndex + 1) % images.length);
  const prev = () =>
    onChange((activeIndex - 1 + images.length) % images.length);

  useEffect(() => {
    const onKey = (e) => {
      if (!containerRef.current?.contains(document.activeElement)) return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, images.length]);

  if (!images.length) {
    return (
      <div className="grid aspect-square place-items-center rounded-lg bg-slate-100 text-slate-400">
        No image
      </div>
    );
  }

  const main = images[activeIndex] || images[0];

  return (
    <div className="space-y-3" ref={containerRef} tabIndex={0}>
      <div
        className="relative aspect-square overflow-hidden rounded-lg bg-slate-100"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current == null) return;
          const dx = e.changedTouches[0].clientX - touchStartX.current;
          if (Math.abs(dx) > 40) {
            if (dx > 0) prev();
            else next();
          }
          touchStartX.current = null;
        }}
      >
        <img
          src={main.url}
          alt={alt}
          className="h-full w-full object-cover"
        />
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              className="absolute left-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow hover:bg-white"
              aria-label="Previous image"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={next}
              className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow hover:bg-white"
              aria-label="Next image"
            >
              ›
            </button>
          </>
        )}
      </div>

      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {images.map((img, idx) => (
            <button
              key={img.publicId || idx}
              type="button"
              onClick={() => onChange(idx)}
              className={`h-16 w-16 flex-shrink-0 overflow-hidden rounded-md border-2 transition ${
                idx === activeIndex
                  ? 'border-navy'
                  : 'border-transparent hover:border-slate-300'
              }`}
              aria-label={`Show image ${idx + 1}`}
            >
              <img src={img.url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
