import { Link } from 'react-router-dom';

// Generic stat card. When `href` is set the whole tile becomes a link;
// otherwise it's a static panel. Subtitle is optional second line of
// secondary info (e.g. "X pending approval"). Loading skeleton lives in the
// caller via a {label, value: null} entry.
export default function StatCard({ label, value, subtitle, href }) {
  const inner = (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
      {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
    </>
  );
  const cls =
    'block rounded-lg border border-slate-200 bg-white p-4 transition';
  if (href) {
    return (
      <Link to={href} className={`${cls} hover:border-navy hover:shadow-sm`}>
        {inner}
      </Link>
    );
  }
  return <div className={cls}>{inner}</div>;
}
