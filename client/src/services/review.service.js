import api from '../lib/api.js';

export const reviewService = {
  async create({ productId, orderId, rating, title, comment }) {
    const { data } = await api.post('/reviews', { productId, orderId, rating, title, comment });
    return data.data.review;
  },

  async listForProduct(productId, { page, limit, sort } = {}) {
    const params = {};
    if (page) params.page = page;
    if (limit) params.limit = limit;
    if (sort) params.sort = sort;
    const { data } = await api.get(`/reviews/product/${encodeURIComponent(productId)}`, {
      params,
    });
    return data.data;
  },

  async listMineForOrder(orderId) {
    const { data } = await api.get('/reviews/mine', { params: { orderId } });
    return data.data.items;
  },

  async update(id, body) {
    const { data } = await api.patch(`/reviews/${encodeURIComponent(id)}`, body);
    return data.data.review;
  },

  async remove(id) {
    const { data } = await api.delete(`/reviews/${encodeURIComponent(id)}`);
    return data.data;
  },
};

export default reviewService;
