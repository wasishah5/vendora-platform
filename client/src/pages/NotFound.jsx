import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="container mx-auto max-w-md space-y-3 py-16 text-center">
      <h1 className="text-3xl font-semibold text-navy">404</h1>
      <p className="text-slate-600">We couldn’t find that page.</p>
      <Link to="/" className="inline-block text-sm font-medium text-navy underline">
        Back home
      </Link>
    </section>
  );
}
