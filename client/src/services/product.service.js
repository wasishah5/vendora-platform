import api from '../lib/api.js';

// ---- Vendor (authenticated) ----

export const productService = {
  async list({ q, status = 'all', category, page = 1, limit = 20, sort = 'newest' } = {}) {
    const { data } = await api.get('/vendor/products', {
      params: { q, status, category, page, limit, sort },
    });
    return data.data; // { items, page, limit, total, totalPages }
  },

  async getOne(id) {
    const { data } = await api.get(`/vendor/products/${id}`);
    return data.data.product;
  },

  async create(form) {
    const fd = buildProductFormData(form);
    const { data } = await api.post('/vendor/products', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data.product;
  },

  async update(id, form) {
    const fd = buildProductFormData(form, { isUpdate: true });
    const { data } = await api.patch(`/vendor/products/${id}`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data.product;
  },

  async remove(id) {
    const { data } = await api.delete(`/vendor/products/${id}`);
    return data.data;
  },
};

// Build a multipart payload from the form values + image tile array.
function buildProductFormData(form, { isUpdate = false } = {}) {
  const fd = new FormData();
  const fields = ['name', 'description', 'price', 'stock', 'categoryId', 'status'];
  for (const f of fields) {
    if (form[f] !== undefined && form[f] !== null) fd.append(f, form[f]);
  }
  if (form.compareAtPrice === '' || form.compareAtPrice == null) {
    if (isUpdate) fd.append('compareAtPrice', '');
  } else {
    fd.append('compareAtPrice', form.compareAtPrice);
  }

  // image tiles: append new files in order, and emit imagesToRemove for any
  // existing tile that was removed (the parent form computes this).
  if (form.imagesToRemove?.length) {
    for (const id of form.imagesToRemove) fd.append('imagesToRemove', id);
  }
  if (form.newFiles?.length) {
    for (const f of form.newFiles) fd.append('images', f);
  }
  return fd;
}

export default productService;
