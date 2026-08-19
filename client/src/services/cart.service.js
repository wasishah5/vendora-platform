import api from '../lib/api.js';

export const cartService = {
  async get() {
    const { data } = await api.get('/cart');
    return data.data.cart;
  },

  async addItem({ productId, qty = 1 }) {
    const { data } = await api.post('/cart/items', { productId, qty });
    return data.data.cart;
  },

  async updateItem({ productId, qty }) {
    const { data } = await api.patch(
      `/cart/items/${encodeURIComponent(productId)}`,
      { qty },
    );
    return data.data.cart;
  },

  async removeItem(productId) {
    const { data } = await api.delete(
      `/cart/items/${encodeURIComponent(productId)}`,
    );
    return data.data.cart;
  },

  async clear() {
    const { data } = await api.delete('/cart');
    return data.data.cart;
  },
};

export default cartService;
