import { NavLink, Outlet } from 'react-router-dom';

const linkClass = ({ isActive }) =>
  `block rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-navy text-white'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`;

export default function AdminLayout() {
  return (
    <div className="container grid gap-6 py-8 lg:grid-cols-[220px_1fr]">
      <aside>
        <div className="mb-3 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Admin
        </div>
        <nav className="space-y-1">
          <NavLink to="/admin/dashboard" className={linkClass}>
            Dashboard
          </NavLink>
          <NavLink to="/admin/vendors" className={linkClass}>
            Vendor Approvals
          </NavLink>
          <NavLink to="/admin/users" className={linkClass}>
            Users
          </NavLink>
          <NavLink to="/admin/categories" className={linkClass}>
            Categories
          </NavLink>
          <NavLink to="/admin/orders" className={linkClass}>
            Orders
          </NavLink>
          <NavLink to="/admin/reports" className={linkClass}>
            Reports
          </NavLink>
        </nav>
      </aside>

      <main>
        <Outlet />
      </main>
    </div>
  );
}
