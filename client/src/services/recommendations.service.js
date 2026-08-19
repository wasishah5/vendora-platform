import api from '../lib/api.js';

export const recommendationsService = {
  async similar(productId) {
    const { data } = await api.get(
      `/recommendations/similar/${encodeURIComponent(productId)}`,
    );
    return data.data.items;
  },

  async forYou() {
    const { data } = await api.get('/recommendations/for-you');
    return data.data.items;
  },

  async trending() {
    const { data } = await api.get('/recommendations/trending');
    return data.data.items;
  },
};

export default recommendationsService;
