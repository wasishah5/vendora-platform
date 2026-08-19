// Pair of native date inputs. Deliberately avoids a third-party date
// picker — `<input type="date">` ships in every modern browser, has free
// keyboard accessibility, and saves us a 30+ kB dependency.
export default function DateRangePicker({ startDate, endDate, onChange, onApply }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="From">
        <input
          type="date"
          value={startDate || ''}
          onChange={(e) => onChange?.({ startDate: e.target.value, endDate })}
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
        />
      </Field>
      <Field label="To">
        <input
          type="date"
          value={endDate || ''}
          onChange={(e) => onChange?.({ startDate, endDate: e.target.value })}
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
        />
      </Field>
      {onApply && (
        <button
          type="button"
          onClick={onApply}
          className="h-9 rounded-md bg-navy px-3 text-sm font-medium text-white hover:bg-navy-800"
        >
          Apply
        </button>
      )}
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}
