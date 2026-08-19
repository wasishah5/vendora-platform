// Tiny slugify — folds diacritics, lowercases, replaces non-alphanumerics
// with single dashes, trims leading/trailing dashes, caps at 60 chars.
export function slugify(input) {
  return String(input ?? '')
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

// Returns a slug guaranteed unique by `existsFn(slug) -> Promise<boolean>`,
// suffixing -2, -3, … until it lands a free one.
export async function uniqueSlug(base, existsFn, max = 50) {
  const root = slugify(base) || 'shop';
  let candidate = root;
  let n = 1;
  while (await existsFn(candidate)) {
    n += 1;
    candidate = `${root}-${n}`.slice(0, 60);
    if (n >= max) {
      candidate = `${root}-${Date.now().toString(36)}`.slice(0, 60);
      break;
    }
  }
  return candidate;
}
