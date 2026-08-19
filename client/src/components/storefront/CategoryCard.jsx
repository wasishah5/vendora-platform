import { Link } from 'react-router-dom';

const FALLBACK_GRADIENTS = [
  'from-indigo-500 to-blue-500',
  'from-emerald-500 to-teal-500',
  'from-fuchsia-500 to-pink-500',
  'from-amber-500 to-orange-500',
  'from-rose-500 to-red-500',
  'from-cyan-500 to-sky-500',
  'from-violet-500 to-purple-500',
  'from-lime-500 to-green-500',
];

function gradientFor(slug = '') {
  let hash = 0;
  for (let i = 0; i < slug.length; i++) hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  return FALLBACK_GRADIENTS[hash % FALLBACK_GRADIENTS.length];
}

export default function CategoryCard({ category }) {
  const image = category.image?.url;
  const gradient = gradientFor(category.slug);

  return (
    <Link
      to={`/products?category=${encodeURIComponent(category.slug)}`}
      className="group relative block aspect-[4/3] overflow-hidden rounded-lg shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
    >
      {image ? (
        <img
          src={image}
          alt={category.name}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div className={`absolute inset-0 bg-gradient-to-br ${gradient}`} aria-hidden="true" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-4 text-white">
        <h3 className="text-base font-semibold drop-shadow">{category.name}</h3>
        <p className="text-xs text-white/80">
          {category.productCount} {category.productCount === 1 ? 'product' : 'products'}
        </p>
      </div>
    </Link>
  );
}
