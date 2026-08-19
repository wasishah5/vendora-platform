import { useEffect, useState } from 'react';

export default function FilterSidebar({
  categories = [],
  selectedCategories = [],
  minPrice,
  maxPrice,
  minRating,
  onChangeCategories,
  onChangePrice,
  onChangeRating,
  onClearAll,
}) {
  const hasFilters =
    selectedCategories.length > 0 ||
    minPrice !== '' ||
    maxPrice !== '' ||
    minRating;

  return (
    <aside className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
          Filters
        </h2>
        {hasFilters && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-medium text-navy hover:underline"
          >
            Clear all
          </button>
        )}
      </div>

      <Section title="Categories" defaultOpen>
        {categories.length === 0 ? (
          <p className="text-xs text-slate-400">No categories available.</p>
        ) : (
          <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {categories.map((cat) => (
              <li key={cat._id}>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 hover:text-navy">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-navy focus:ring-navy"
                    checked={selectedCategories.includes(cat.slug)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...selectedCategories, cat.slug]
                        : selectedCategories.filter((s) => s !== cat.slug);
                      onChangeCategories(next);
                    }}
                  />
                  <span className="flex-1 truncate">{cat.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Price" defaultOpen>
        <PriceRange
          min={minPrice}
          max={maxPrice}
          onChange={onChangePrice}
        />
      </Section>

      <Section title="Minimum rating" defaultOpen>
        <div className="space-y-1.5">
          {[
            { value: 0, label: 'Any rating' },
            { value: 4, label: '4 stars & up' },
            { value: 3, label: '3 stars & up' },
            { value: 2, label: '2 stars & up' },
            { value: 1, label: '1 star & up' },
          ].map((opt) => (
            <label
              key={opt.value}
              className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 hover:text-navy"
            >
              <input
                type="radio"
                name="minRating"
                checked={(minRating || 0) === opt.value}
                onChange={() => onChangeRating(opt.value)}
                className="h-4 w-4 border-slate-300 text-navy focus:ring-navy"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </Section>
    </aside>
  );
}

function Section({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-200 pb-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-sm font-semibold text-slate-800"
      >
        <span>{title}</span>
        <svg
          className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  );
}

function PriceRange({ min, max, onChange }) {
  const [localMin, setLocalMin] = useState(min ?? '');
  const [localMax, setLocalMax] = useState(max ?? '');

  // Keep local in sync when URL drives external change.
  useEffect(() => setLocalMin(min ?? ''), [min]);
  useEffect(() => setLocalMax(max ?? ''), [max]);

  const submit = () => {
    onChange({
      min: localMin === '' ? '' : Math.max(0, Number(localMin)),
      max: localMax === '' ? '' : Math.max(0, Number(localMax)),
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="Min"
          value={localMin}
          onChange={(e) => setLocalMin(e.target.value)}
          onBlur={submit}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
        />
        <span className="text-slate-400">—</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="Max"
          value={localMax}
          onChange={(e) => setLocalMax(e.target.value)}
          onBlur={submit}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
        />
      </div>
      <button
        type="button"
        onClick={submit}
        className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        Apply price
      </button>
    </div>
  );
}
