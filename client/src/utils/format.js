// Single source for currency formatting on the client. Keep it locale-aware
// even though we only sell in PKR for now — switching markets later is a
// one-line change.
const fmt = new Intl.NumberFormat('en-PK', {
  style: 'currency',
  currency: 'PKR',
  maximumFractionDigits: 0,
});

export function formatPrice(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return fmt.format(Number(value));
}
