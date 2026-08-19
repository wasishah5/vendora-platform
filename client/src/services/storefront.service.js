import api from '../lib/api.js';

export const storefrontService = {
  // ---- Public products ----
  async listProducts(params = {}) {
    // Strip empty/undefined keys so the URL stays clean.
    const cleaned = stripEmpty(params);
    const { data } = await api.get('/products', { params: cleaned });
    return data.data; // { items, page, limit, total, totalPages }
  },

  async getProductBySlug(slug) {
    const { data } = await api.get(`/products/${encodeURIComponent(slug)}`);
    return data.data.product;
  },

  async listFeaturedProducts() {
    const { data } = await api.get('/products/featured');
    return data.data.items;
  },

  async listTopRatedProducts() {
    const { data } = await api.get('/products/top-rated');
    return data.data.items;
  },

  // ---- Public categories ----
  async listFeaturedCategories() {
    const { data } = await api.get('/categories/featured');
    return data.data.items;
  },

  async listCategoriesTree() {
    const { data } = await api.get('/categories', { params: { isActive: true } });
    return data.data.categories;
  },

  // ---- Public vendors ----
  async listVendors(params = {}) {
    const cleaned = stripEmpty(params);
    const { data } = await api.get('/vendors', { params: cleaned });
    return data.data;
  },

  async getVendorBySlug(slug) {
    const { data } = await api.get(`/vendors/${encodeURIComponent(slug)}`);
    return data.data.vendor;
  },
};

function stripEmpty(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

export default storefrontService;
