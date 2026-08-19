import Breadcrumb from '../components/storefront/Breadcrumb.jsx';
import ProductBrowser from '../components/storefront/ProductBrowser.jsx';

export default function Products() {
  return (
    <div className="container space-y-6 py-8">
      <header className="space-y-2">
        <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Products' }]} />
        <h1 className="text-2xl font-bold text-navy sm:text-3xl">All Products</h1>
        <p className="text-sm text-slate-600">
          Browse the full catalog from every approved vendor on Vendora.
        </p>
      </header>

      <ProductBrowser />
    </div>
  );
}
