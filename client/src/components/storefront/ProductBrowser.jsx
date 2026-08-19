import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { storefrontService } from '../../services/storefront.service.js';
import ProductCard from './ProductCard.jsx';
import FilterSidebar from './FilterSidebar.jsx';
import Pagination from './Pagination.jsx';
import EmptyState from './EmptyState.jsx';
import { SkeletonProductCard, SkeletonGrid } from './Skeleton.jsx';
import { useDebounced } from '../../hooks/useDebounced.js';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'relevance', label: 'Most Relevant' },
];

const PAGE_SIZE = 20;

function flattenCategories(tree = []) {
  const out = [];
  for (const c of tree) {
    out.push({ _id: c._id, name: c.name, slug: c.slug });
    for (const child of c.children || []) {
      out.push({ _id: child._id, name: `${c.name} › ${child.name}`, slug: child.slug });
    }
  }
  return out;
}

/**
 * URL-driven product browse component.
 *
 * @param {object} props
 * @param {object} [props.lockedFilters]  Filters that should NEVER appear in the URL
 *                                        and aren't user-toggleable (e.g. vendor on a shop page).
 * @param {string[]} [props.hideFilters]   Filter sections to hide from the sidebar.
 * @param {boolean} [props.showSearchBar]  Whether to show the search input on top.
 */
export default function ProductBrowser({
  lockedFilters = {},
  hideFilters = [],
  showSearchBar = true,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Read state from URL.
  const q = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const minRating = Number(searchParams.get('minRating')) || 0;
  const sort = searchParams.get('sort') || (q ? 'relevance' : 'newest');
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const selectedCategories = useMemo(
    () => categoryParam.split(',').map((s) => s.trim()).filter(Boolean),
    [categoryParam],
  );

  // Local search input (debounced before pushing to URL).
  const [searchInput, setSearchInput] = useState(q);
  useEffect(() => setSearchInput(q), [q]);
  const debouncedSearch = useDebounced(searchInput, 300);

  useEffect(() => {
    if (!showSearchBar) return;
    if (debouncedSearch === q) return;
    const next = new URLSearchParams(searchParams);
    if (debouncedSearch) next.set('q', debouncedSearch);
    else next.delete('q');
    next.delete('page');
    // If we just cleared q and were sorting by relevance, fall back to newest.
    if (!debouncedSearch && sort === 'relevance') next.delete('sort');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Categories tree for the filter sidebar.
  const categoriesQuery = useQuery({
    queryKey: ['storefront', 'categories', 'tree'],
    queryFn: () => storefrontService.listCategoriesTree(),
    staleTime: 5 * 60_000,
    enabled: !hideFilters.includes('categories'),
  });
  const flatCategories = useMemo(
    () => flattenCategories(categoriesQuery.data || []),
    [categoriesQuery.data],
  );

  // Compose effective filters (URL + locked).
  const effectiveFilters = useMemo(
    () => ({
      q: q || undefined,
      category: categoryParam || undefined,
      minPrice: minPrice || undefined,
      maxPrice: maxPrice || undefined,
      minRating: minRating || undefined,
      sort,
      page,
      limit: PAGE_SIZE,
      ...lockedFilters,
    }),
    [q, categoryParam, minPrice, maxPrice, minRating, sort, page, lockedFilters],
  );

  const productsQuery = useQuery({
    queryKey: ['storefront', 'products', effectiveFilters],
    queryFn: () => storefrontService.listProducts(effectiveFilters),
    staleTime: 30_000,
    keepPreviousData: true,
  });

  // ---- URL update helpers ----
  const updateParams = (patch, { resetPage = true } = {}) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(patch)) {
      if (val === '' || val === null || val === undefined || val === 0) {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    }
    if (resetPage) next.delete('page');
    setSearchParams(next, { replace: false });
  };

  const onChangeCategories = (slugs) =>
    updateParams({ category: slugs.join(',') });
  const onChangePrice = ({ min, max }) =>
    updateParams({ minPrice: min, maxPrice: max });
  const onChangeRating = (val) => updateParams({ minRating: val });
  const onChangeSort = (val) => updateParams({ sort: val }, { resetPage: true });
  const onChangePage = (n) => {
    const next = new URLSearchParams(searchParams);
    if (n <= 1) next.delete('page');
    else next.set('page', String(n));
    setSearchParams(next);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const onClearAll = () => {
    const next = new URLSearchParams();
    if (q) next.set('q', q);
    setSearchParams(next, { replace: false });
  };

  const data = productsQuery.data;
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  // Filter sidebar props (sharable across desktop & drawer).
  const sidebarProps = {
    categories: flatCategories,
    selectedCategories,
    minPrice,
    maxPrice,
    minRating,
    onChangeCategories,
    onChangePrice,
    onChangeRating,
    onClearAll,
  };

  const showRelevance = Boolean(q);
  const sortOptions = SORT_OPTIONS.filter(
    (o) => o.value !== 'relevance' || showRelevance,
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      {/* Desktop sidebar */}
      {!hideFilters.includes('all') && (
        <div className="hidden lg:block">
          <div className="sticky top-4">
            <FilterSidebar {...sidebarProps} />
          </div>
        </div>
      )}

      {/* Content area */}
      <div className="min-w-0">
        {/* Top toolbar */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {showSearchBar && (
            <div className="relative w-full sm:max-w-md">
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search products…"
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
          )}

          <div className="flex items-center gap-2">
            {/* Mobile filter toggle */}
            {!hideFilters.includes('all') && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2a1 1 0 01-.293.707L14 13.414V19a1 1 0 01-.553.894l-4 2A1 1 0 018 21v-7.586L3.293 6.707A1 1 0 013 6V4z"
                  />
                </svg>
                Filters
              </button>
            )}

            <select
              value={sort}
              onChange={(e) => onChangeSort(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
            >
              {sortOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Result count */}
        <p className="mb-4 text-sm text-slate-500">
          {productsQuery.isLoading
            ? 'Loading…'
            : total === 0
              ? 'No results'
              : `${total} ${total === 1 ? 'product' : 'products'}`}
        </p>

        {/* Grid / loaders / empty */}
        {productsQuery.isLoading ? (
          <SkeletonGrid
            count={8}
            Component={SkeletonProductCard}
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4"
          />
        ) : productsQuery.isError ? (
          <EmptyState
            icon="search"
            title="Something went wrong"
            description="We couldn't load products right now."
          />
        ) : data?.items?.length ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              {data.items.map((p) => (
                <ProductCard key={p._id} product={p} />
              ))}
            </div>
            <div className="mt-8">
              <Pagination
                page={page}
                totalPages={totalPages}
                onChange={onChangePage}
              />
            </div>
          </>
        ) : (
          <EmptyState
            icon="search"
            title="No products found matching your filters"
            description="Try adjusting your search or removing some filters."
            action={
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
              >
                Clear filters
              </button>
            }
          />
        )}
      </div>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 right-0 flex w-full max-w-xs flex-col overflow-y-auto bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Filters</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                aria-label="Close filters"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <FilterSidebar {...sidebarProps} />
            <div className="mt-6">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-full rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
              >
                Show {total} products
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
