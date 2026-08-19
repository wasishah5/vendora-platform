import { useSearchParams } from 'react-router-dom';
import Breadcrumb from '../components/storefront/Breadcrumb.jsx';
import ProductBrowser from '../components/storefront/ProductBrowser.jsx';

export default function Search() {
  const [searchParams] = useSearchParams();
  const q = searchParams.get('q') || '';

  return (
    <div className="container space-y-6 py-8">
      <header className="space-y-2">
        <Breadcrumb
          items={[
            { label: 'Home', to: '/' },
            { label: 'Search results' },
          ]}
        />
        <h1 className="text-2xl font-bold text-navy sm:text-3xl">
          {q ? (
            <>
              Search results for: <span className="text-slate-700">{q}</span>
            </>
          ) : (
            'Search'
          )}
        </h1>
      </header>

      <ProductBrowser />
    </div>
  );
}
