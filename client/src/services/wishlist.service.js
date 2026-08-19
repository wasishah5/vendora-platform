import api from '../lib/api.js';

export const wishlistService = {
  async get() {
    const { data } = await api.get('/wishlist');
    return data.data.wishlist;
  },

  async add(productId) {
    const { data } = await api.post(`/wishlist/${encodeURIComponent(productId)}`);
    return data.data.wishlist;
  },

  async remove(productId) {
    const { data } = await api.delete(
      `/wishlist/${encodeURIComponent(productId)}`,
    );
    return data.data.wishlist;
  },

  async moveToCart(productId) {
    const { data } = await api.post(
      `/wishlist/${encodeURIComponent(productId)}/move-to-cart`,
    );
    return data.data; // { wishlist, cart }
  },
};

export default wishlistService;
