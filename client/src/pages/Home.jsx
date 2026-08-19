import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storefrontService } from '../services/storefront.service.js';
import { recommendationsService } from '../services/recommendations.service.js';
import { useAuthStore } from '../stores/authStore.js';
import ProductCard from '../components/storefront/ProductCard.jsx';
import CategoryCard from '../components/storefront/CategoryCard.jsx';
import VendorCard from '../components/storefront/VendorCard.jsx';
import {
  SkeletonGrid,
  SkeletonProductCard,
  SkeletonCategoryCard,
  SkeletonVendorCard,
} from '../components/storefront/Skeleton.jsx';
import EmptyState from '../components/storefront/EmptyState.jsx';

const FIVE_MIN = 5 * 60_000;
const ONE_MIN = 60_000;

export default function Home() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const isBuyer = isAuthenticated && user?.role === 'buyer';
  const firstName = (user?.name || '').split(/\s+/)[0];

  const featuredCategories = useQuery({
    queryKey: ['storefront', 'categories', 'featured'],
    queryFn: () => storefrontService.listFeaturedCategories(),
    staleTime: FIVE_MIN,
  });

  // Personalised rail — only enabled for logged-in buyers. The endpoint is
  // role-gated so vendors/admins would 403 anyway; gating client-side
  // avoids the wasted request and the network-tab noise.
  const forYou = useQuery({
    queryKey: ['recommendations', 'for-you', user?._id],
    queryFn: () => recommendationsService.forYou(),
    enabled: isBuyer,
    staleTime: ONE_MIN,
  });

  const trending = useQuery({
    queryKey: ['recommendations', 'trending'],
    queryFn: () => recommendationsService.trending(),
    enabled: isBuyer,
    staleTime: ONE_MIN,
  });
  const featuredProducts = useQuery({
    queryKey: ['storefront', 'products', 'featured'],
    queryFn: () => storefrontService.listFeaturedProducts(),
    staleTime: FIVE_MIN,
  });
  const topRated = useQuery({
    queryKey: ['storefront', 'products', 'top-rated'],
    queryFn: () => storefrontService.listTopRatedProducts(),
    staleTime: FIVE_MIN,
  });
  const topVendors = useQuery({
    queryKey: ['storefront', 'vendors', 'top'],
    queryFn: () => storefrontService.listVendors({ sort: 'rating', limit: 6 }),
    staleTime: FIVE_MIN,
  });

  return (
    <div>
      <Hero />

      <div className="container space-y-12 py-12">
        <Section
          title="Shop by Category"
          subtitle="Find what you're looking for"
        >
          {featuredCategories.isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <SkeletonCategoryCard key={i} />
              ))}
            </div>
          ) : featuredCategories.data?.length ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featuredCategories.data.map((c) => (
                <CategoryCard key={c._id} category={c} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No categories yet"
              description="Categories will show up here once products are listed."
            />
          )}
        </Section>

        {isBuyer && (
          <RecommendationRail
            query={forYou}
            title={firstName ? `Recommended for you, ${firstName}` : 'Recommended for you'}
            subtitle="Based on your orders and wishlist"
          />
        )}

        {isBuyer && (
          <RecommendationRail
            query={trending}
            title="Trending now"
            subtitle="Most-ordered across the marketplace in the last 30 days"
          />
        )}

        <Section
          title="Featured Products"
          subtitle="Hand-picked for you"
          action={
            <Link
              to="/products"
              className="text-sm font-medium text-navy hover:underline"
            >
              View all products →
            </Link>
          }
        >
          {featuredProducts.isLoading ? (
            <SkeletonGrid
              count={8}
              Component={SkeletonProductCard}
              className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
            />
          ) : featuredProducts.data?.length ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {featuredProducts.data.map((p) => (
                <ProductCard key={p._id} product={p} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No products yet"
              description="The marketplace is just getting started — check back soon."
              action={
                <Link
                  to="/register?role=vendor"
                  className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
                >
                  Become a Seller
                </Link>
              }
            />
          )}
        </Section>

        {/* Hide top-rated entirely if there are no rated products yet. */}
        {(topRated.isLoading || topRated.data?.length > 0) && (
          <Section title="Top Rated" subtitle="Customer favorites">
            {topRated.isLoading ? (
              <SkeletonGrid
                count={8}
                Component={SkeletonProductCard}
                className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
              />
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {topRated.data.map((p) => (
                  <ProductCard key={p._id} product={p} />
                ))}
              </div>
            )}
          </Section>
        )}

        <Section
          title="Top Vendors"
          subtitle="Independent shops you'll love"
          action={
            <Link
              to="/shops"
              className="text-sm font-medium text-navy hover:underline"
            >
              Browse all shops →
            </Link>
          }
        >
          {topVendors.isLoading ? (
            <SkeletonGrid
              count={6}
              Component={SkeletonVendorCard}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            />
          ) : topVendors.data?.items?.length ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {topVendors.data.items.map((v) => (
                <VendorCard key={v._id} vendor={v} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No vendors yet"
              description="Approved sellers will appear here as they join."
            />
          )}
        </Section>
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-navy-700 via-navy to-navy-900 text-white">
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, white 1px, transparent 1px), radial-gradient(circle at 80% 70%, white 1px, transparent 1px)',
          backgroundSize: '60px 60px, 80px 80px',
        }}
        aria-hidden="true"
      />
      <div className="container relative py-16 sm:py-24">
        <div className="max-w-2xl">
          <span className="inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-medium uppercase tracking-wide ring-1 ring-white/20">
            Welcome to Vendora
          </span>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">
            Shop from local vendors,{' '}
            <span className="text-amber-300">all in one place</span>
          </h1>
          <p className="mt-4 max-w-xl text-base text-navy-100 sm:text-lg">
            Discover unique products from independent sellers, support small
            businesses, and find exactly what you're looking for.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/products"
              className="inline-flex items-center justify-center rounded-md bg-white px-5 py-2.5 text-sm font-semibold text-navy shadow hover:bg-slate-100"
            >
              Shop Now
            </Link>
            <Link
              to="/register?role=vendor"
              className="inline-flex items-center justify-center rounded-md border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20"
            >
              Become a Seller
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function Section({ title, subtitle, action, children }) {
  return (
    <section>
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy sm:text-2xl">{title}</h2>
          {subtitle && (
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// Rail wrapper for the home recommendation sections. Hides itself entirely
// when the query resolves with no items so logged-in buyers without
// history don't see two empty Stripes-of-shame.
function RecommendationRail({ query, title, subtitle }) {
  if (query.isLoading) {
    return (
      <Section title={title} subtitle={subtitle}>
        <SkeletonGrid
          count={4}
          Component={SkeletonProductCard}
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
        />
      </Section>
    );
  }
  if (!query.data?.length) return null;
  return (
    <Section title={title} subtitle={subtitle}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {query.data.slice(0, 8).map((p) => (
          <ProductCard key={p._id} product={p} />
        ))}
      </div>
    </Section>
  );
}
