import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storefrontService } from '../services/storefront.service.js';
import StarRating from '../components/storefront/StarRating.jsx';
import ProductBrowser from '../components/storefront/ProductBrowser.jsx';
import EmptyState from '../components/storefront/EmptyState.jsx';
import Breadcrumb from '../components/storefront/Breadcrumb.jsx';

export default function VendorShop() {
  const { slug } = useParams();
  const [tab, setTab] = useState('products');

  const vendorQuery = useQuery({
    queryKey: ['storefront', 'vendor', slug],
    queryFn: () => storefrontService.getVendorBySlug(slug),
    retry: (failureCount, err) => {
      if (err?.response?.status === 404) return false;
      return failureCount < 1;
    },
  });

  const lockedFilters = useMemo(() => ({ vendor: slug }), [slug]);

  if (vendorQuery.isLoading) {
    return (
      <div className="container space-y-6 py-8">
        <div className="h-40 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-8 w-1/3 animate-pulse rounded bg-slate-200" />
        <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200" />
      </div>
    );
  }

  if (vendorQuery.isError && vendorQuery.error?.response?.status === 404) {
    return (
      <div className="container py-16">
        <EmptyState
          icon="shop"
          title="Shop not found"
          description="This vendor doesn't exist or is not approved."
          action={
            <Link
              to="/shops"
              className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
            >
              Browse all shops
            </Link>
          }
        />
      </div>
    );
  }

  if (vendorQuery.isError) {
    return (
      <div className="container py-8">
        <EmptyState
          icon="shop"
          title="Couldn't load shop"
          description="Please try again in a moment."
        />
      </div>
    );
  }

  const v = vendorQuery.data;
  const banner = v.banner?.url;
  const logo = v.logo?.url;
  const initials = (v.shopName || '?')
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div>
      {/* Banner */}
      <div className="relative h-40 sm:h-56 lg:h-64">
        {banner ? (
          <img src={banner} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-navy-600 to-navy-900" />
        )}
        <div className="absolute inset-0 bg-black/20" aria-hidden="true" />
      </div>

      <div className="container relative -mt-12 space-y-6 pb-8 sm:-mt-16">
        {/* Logo + identity */}
        <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-end">
          <div className="h-24 w-24 flex-shrink-0 overflow-hidden rounded-full border-4 border-white bg-white shadow">
            {logo ? (
              <img
                src={logo}
                alt={v.shopName}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="grid h-full w-full place-items-center bg-navy text-2xl font-bold text-white">
                {initials}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <Breadcrumb
              items={[
                { label: 'Home', to: '/' },
                { label: 'Shops', to: '/shops' },
                { label: v.shopName },
              ]}
            />
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              {v.shopName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
              <StarRating value={v.ratingsAvg || 0} count={v.ratingsCount || 0} showLabel />
              <span>
                {v.productCount || 0} {v.productCount === 1 ? 'product' : 'products'}
              </span>
              <span>
                Joined{' '}
                {new Date(v.joinedAt).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'long',
                })}
              </span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-200">
          <nav className="flex gap-6">
            {[
              { id: 'products', label: 'Products' },
              { id: 'about', label: 'About' },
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

        {tab === 'products' && (
          <ProductBrowser lockedFilters={lockedFilters} showSearchBar />
        )}
        {tab === 'about' && (
          <div className="max-w-2xl whitespace-pre-line rounded-lg border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-700">
            {v.description || 'This vendor has not added a description yet.'}
          </div>
        )}
      </div>
    </div>
  );
}
