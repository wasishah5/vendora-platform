import { useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore.js';
import { authService } from '../services/auth.service.js';
import { useCart } from '../hooks/useCart.js';
import { useWishlist } from '../hooks/useWishlist.js';
import { useCartStore } from '../stores/cartStore.js';
import CartDrawer from '../components/cart/CartDrawer.jsx';
import NotificationBell from '../components/notifications/NotificationBell.jsx';
import ChatIcon from '../components/chat/ChatIcon.jsx';

const navLinkClass = ({ isActive }) =>
  `text-sm font-medium transition-colors hover:text-navy ${
    isActive ? 'text-navy' : 'text-slate-600'
  }`;

export default function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
    </div>
  );
}

function Header() {
  const { isAuthenticated, user, isHydrating } = useAuthStore();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="container flex h-16 items-center gap-4">
        <Link to="/" className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-navy font-bold text-white">
            V
          </span>
          <span className="hidden text-lg font-semibold text-navy sm:block">
            Vendora
          </span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/products" className={navLinkClass}>
            Products
          </NavLink>
          <NavLink to="/shops" className={navLinkClass}>
            Shops
          </NavLink>
          {user?.role === 'vendor' && (
            <NavLink to="/vendor/dashboard" className={navLinkClass}>
              Vendor
            </NavLink>
          )}
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          )}
        </nav>

        {/* Desktop search bar — flex-1 to fill the middle */}
        <div className="ml-auto hidden flex-1 justify-center md:flex">
          <div className="w-full max-w-md">
            <SearchBar />
          </div>
        </div>

        {/* Mobile search icon */}
        <button
          type="button"
          onClick={() => setMobileSearchOpen((o) => !o)}
          className="ml-auto rounded-md p-2 text-slate-600 hover:bg-slate-100 md:hidden"
          aria-label="Toggle search"
          aria-expanded={mobileSearchOpen}
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-4.35-4.35m1.35-5.65a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </button>

        <div className="flex items-center gap-2">
          {!isHydrating && isAuthenticated && <ChatIcon />}
          {!isHydrating && isAuthenticated && <NotificationBell />}
          {!isHydrating && (user?.role !== 'admin' && user?.role !== 'vendor') && (
            <BuyerIcons isAuthenticated={isAuthenticated} />
          )}
          {isHydrating ? (
            <span className="text-xs text-slate-400">Loading…</span>
          ) : isAuthenticated ? (
            <UserMenu user={user} />
          ) : (
            <>
              <Link
                to="/login"
                className="hidden text-sm font-medium text-slate-600 hover:text-navy sm:inline"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-md bg-navy px-3 py-2 text-sm font-medium text-white hover:bg-navy-800 sm:px-4"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Mobile expanded search */}
      {mobileSearchOpen && (
        <div className="border-t border-slate-200 bg-white p-3 md:hidden">
          <SearchBar autoFocus onSubmitted={() => setMobileSearchOpen(false)} />
        </div>
      )}

      {/* Mobile nav row */}
      <div className="border-t border-slate-100 bg-white md:hidden">
        <div className="container flex h-11 items-center gap-5 overflow-x-auto">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/products" className={navLinkClass}>
            Products
          </NavLink>
          <NavLink to="/shops" className={navLinkClass}>
            Shops
          </NavLink>
          {user?.role === 'vendor' && (
            <NavLink to="/vendor/dashboard" className={navLinkClass}>
              Vendor
            </NavLink>
          )}
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          )}
        </div>
      </div>
    </header>
  );
}

function SearchBar({ autoFocus = false, onSubmitted }) {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const submit = (e) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
    onSubmitted?.();
  };

  return (
    <form onSubmit={submit} className="relative">
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search products…"
        className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-navy focus:bg-white focus:outline-none focus:ring-1 focus:ring-navy"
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
    </form>
  );
}

function BuyerIcons({ isAuthenticated }) {
  const cart = useCart();
  const wishlist = useWishlist();
  const openDrawer = useCartStore((s) => s.openDrawer);
  const navigate = useNavigate();

  const cartCount = cart.itemCount;
  const wishlistCount = isAuthenticated ? wishlist.count : 0;

  return (
    <>
      {isAuthenticated && (
        <button
          type="button"
          onClick={() => navigate('/wishlist')}
          className="relative grid h-9 w-9 place-items-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-navy"
          aria-label={`Wishlist (${wishlistCount} items)`}
          title="Wishlist"
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4.318 6.318a4.5 4.5 0 010 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
            />
          </svg>
          {wishlistCount > 0 && (
            <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white">
              {wishlistCount > 99 ? '99+' : wishlistCount}
            </span>
          )}
        </button>
      )}
      <button
        type="button"
        onClick={openDrawer}
        className="relative grid h-9 w-9 place-items-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-navy"
        aria-label={`Cart (${cartCount} items)`}
        title="Cart"
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M3 3h2l.4 2M7 13h10l3-7H6.4M7 13L5.4 5M7 13l-2 9m12-9l2 9"
          />
          <circle cx="9" cy="20" r="1" />
          <circle cx="19" cy="20" r="1" />
        </svg>
        {cartCount > 0 && (
          <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-navy px-1 text-[10px] font-semibold leading-none text-white">
            {cartCount > 99 ? '99+' : cartCount}
          </span>
        )}
      </button>
    </>
  );
}

function UserMenu({ user }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const navigate = useNavigate();
  const clearAuth = useAuthStore((s) => s.clearAuth);

  useEffect(() => {
    function onDocClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const onLogout = async () => {
    try {
      await authService.logout();
    } catch {
      // Ignore — we're clearing local state regardless
    }
    clearAuth();
    setOpen(false);
    navigate('/login', { replace: true });
  };

  const initials = (user?.name || '?')
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-slate-100"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-navy text-xs font-semibold text-white">
          {initials}
        </span>
        <span className="hidden text-left lg:block">
          <span className="block text-sm font-medium text-slate-800">{user.name}</span>
          <span className="block text-xs capitalize text-slate-500">{user.role}</span>
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-10 mt-2 w-52 rounded-md border border-slate-200 bg-white py-1 shadow-lg"
        >
          <div className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
            {user.email}
          </div>
          {user.role === 'buyer' && (
            <>
              <Link
                to="/account/addresses"
                onClick={() => setOpen(false)}
                role="menuitem"
                className="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Addresses
              </Link>
              <Link
                to="/wishlist"
                onClick={() => setOpen(false)}
                role="menuitem"
                className="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Wishlist
              </Link>
              <Link
                to="/cart"
                onClick={() => setOpen(false)}
                role="menuitem"
                className="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cart
              </Link>
              <div className="my-1 border-t border-slate-100" />
            </>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
            role="menuitem"
          >
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="container flex h-14 items-center justify-between text-sm text-slate-500">
        <span>© {new Date().getFullYear()} Vendora</span>
        <span className="hidden sm:inline">Built with React · Express · MongoDB</span>
      </div>
    </footer>
  );
}
