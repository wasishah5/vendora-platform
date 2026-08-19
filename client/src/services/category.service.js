import api from '../lib/api.js';

export const categoryService = {
  async listPublic({ isActive } = {}) {
    const { data } = await api.get('/categories', { params: { isActive } });
    return data.data.categories;
  },

  async listAdmin({ isActive } = {}) {
    const { data } = await api.get('/admin/categories', { params: { isActive } });
    return data.data.categories;
  },

  async getOne(id) {
    const { data } = await api.get(`/admin/categories/${id}`);
    return data.data.category;
  },

  async create({ name, parent, image }) {
    const fd = new FormData();
    fd.append('name', name);
    if (parent) fd.append('parent', parent);
    if (image) fd.append('image', image);
    const { data } = await api.post('/admin/categories', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data.category;
  },

  async update(id, { name, parent, isActive, image }) {
    const fd = new FormData();
    if (name !== undefined) fd.append('name', name);
    if (parent !== undefined) fd.append('parent', parent ?? '');
    if (isActive !== undefined) fd.append('isActive', String(isActive));
    if (image) fd.append('image', image);
    const { data } = await api.patch(`/admin/categories/${id}`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data.category;
  },

  async remove(id) {
    const { data } = await api.delete(`/admin/categories/${id}`);
    return data.data.category;
  },
};

export default categoryService;
