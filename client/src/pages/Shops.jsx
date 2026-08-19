import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storefrontService } from '../services/storefront.service.js';
import VendorCard from '../components/storefront/VendorCard.jsx';
import Pagination from '../components/storefront/Pagination.jsx';
import EmptyState from '../components/storefront/EmptyState.jsx';
import Breadcrumb from '../components/storefront/Breadcrumb.jsx';
import {
  SkeletonGrid,
  SkeletonVendorCard,
} from '../components/storefront/Skeleton.jsx';
import { useDebounced } from '../hooks/useDebounced.js';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'rating', label: 'Highest Rated' },
];

const PAGE_SIZE = 12;

export default function Shops() {
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get('q') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(q);
  useEffect(() => setSearchInput(q), [q]);
  const debounced = useDebounced(searchInput, 300);

  useEffect(() => {
    if (debounced === q) return;
    const next = new URLSearchParams(searchParams);
    if (debounced) next.set('q', debounced);
    else next.delete('q');
    next.delete('page');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const vendorsQuery = useQuery({
    queryKey: ['storefront', 'vendors', { q, sort, page }],
    queryFn: () =>
      storefrontService.listVendors({ q, sort, page, limit: PAGE_SIZE }),
    staleTime: 60_000,
    keepPreviousData: true,
  });

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value === '' || value == null) next.delete(key);
    else next.set(key, String(value));
    next.delete('page');
    setSearchParams(next);
  };

  const onChangePage = (n) => {
    const next = new URLSearchParams(searchParams);
    if (n <= 1) next.delete('page');
    else next.set('page', String(n));
    setSearchParams(next);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const data = vendorsQuery.data;
  const total = data?.total ?? 0;

  return (
    <div className="container space-y-6 py-8">
      <header className="space-y-2">
        <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Shops' }]} />
        <h1 className="text-2xl font-bold text-navy sm:text-3xl">All Vendors</h1>
        <p className="text-sm text-slate-600">
          Independent shops selling on Vendora.
        </p>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search shops…"
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
          />
          <svg
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-4.35-4.35m1.35-5.65a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>

        <select
          value={sort}
          onChange={(e) => updateParam('sort', e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <p className="text-sm text-slate-500">
        {vendorsQuery.isLoading
          ? 'Loading…'
          : total === 0
            ? 'No shops found'
            : `${total} ${total === 1 ? 'shop' : 'shops'}`}
      </p>

      {vendorsQuery.isLoading ? (
        <SkeletonGrid
          count={8}
          Component={SkeletonVendorCard}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        />
      ) : data?.items?.length ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.items.map((v) => (
              <VendorCard key={v._id} vendor={v} />
            ))}
          </div>
          <Pagination
            page={page}
            totalPages={data.totalPages}
            onChange={onChangePage}
          />
        </>
      ) : (
        <EmptyState
          icon="shop"
          title="No shops found"
          description="Try a different search term."
        />
      )}
    </div>
  );
}
