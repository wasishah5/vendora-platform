import { Link } from 'react-router-dom';
import StarRating from './StarRating.jsx';

export default function VendorCard({ vendor }) {
  const banner = vendor.banner?.url;
  const logo = vendor.logo?.url;
  const initials = (vendor.shopName || '?')
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative h-24 bg-gradient-to-br from-navy-100 to-navy-200">
        {banner && (
          <img
            src={banner}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        )}
        <div className="absolute -bottom-6 left-4 h-12 w-12 overflow-hidden rounded-full border-2 border-white bg-white shadow">
          {logo ? (
            <img src={logo} alt={vendor.shopName} className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full w-full place-items-center bg-navy text-xs font-semibold text-white">
              {initials}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 px-4 pb-4 pt-8">
        <h3 className="truncate text-sm font-semibold text-slate-800">{vendor.shopName}</h3>
        {vendor.description && (
          <p className="line-clamp-2 text-xs text-slate-500">{vendor.description}</p>
        )}

        <div className="flex items-center justify-between text-xs text-slate-600">
          <StarRating value={vendor.ratingsAvg || 0} size="xs" showLabel />
          <span>
            {vendor.productCount || 0}{' '}
            {vendor.productCount === 1 ? 'product' : 'products'}
          </span>
        </div>

        <Link
          to={`/shops/${vendor.slug}`}
          className="mt-1 inline-flex items-center justify-center rounded-md border border-navy bg-white px-3 py-1.5 text-xs font-medium text-navy hover:bg-navy hover:text-white"
        >
          Visit Shop
        </Link>
      </div>
    </article>
  );
}
