import { NavLink, Outlet } from 'react-router-dom';

const linkClass = ({ isActive }) =>
  `block rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-navy text-white'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`;

const disabledClass =
  'block cursor-not-allowed rounded-md px-3 py-2 text-sm font-medium text-slate-400';

export default function VendorLayout() {
  return (
    <div className="container grid gap-6 py-8 lg:grid-cols-[220px_1fr]">
      <aside>
        <div className="mb-3 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Vendor
        </div>
        <nav className="space-y-1">
          <NavLink to="/vendor/dashboard" end className={linkClass}>
            Dashboard
          </NavLink>
          <NavLink to="/vendor/products" className={linkClass}>
            Products
          </NavLink>
          <NavLink to="/vendor/orders" className={linkClass}>
            Orders
          </NavLink>
          <span className={disabledClass} title="Coming in a later step">Shop settings</span>
        </nav>
      </aside>

      <main>
        <Outlet />
      </main>
    </div>
  );
}
