import { NavLink, Outlet } from 'react-router-dom';

const linkClass = ({ isActive }) =>
  `block rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-navy text-white'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`;

const disabledClass =
  'block cursor-not-allowed rounded-md px-3 py-2 text-sm font-medium text-slate-400';

export default function AccountLayout() {
  return (
    <div className="container grid gap-6 py-8 lg:grid-cols-[220px_1fr]">
      <aside>
        <div className="mb-3 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          My Account
        </div>
        <nav className="space-y-1">
          <span className={disabledClass} title="Profile editor — coming soon">
            Profile
          </span>
          <NavLink to="/account/addresses" className={linkClass}>
            Addresses
          </NavLink>
          <NavLink to="/orders" className={linkClass}>
            Orders
          </NavLink>
          <NavLink to="/wishlist" className={linkClass}>
            Wishlist
          </NavLink>
        </nav>
      </aside>

      <main>
        <Outlet />
      </main>
    </div>
  );
}
