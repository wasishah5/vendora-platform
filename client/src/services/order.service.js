import api from '../lib/api.js';

export const orderService = {
  // Buyer: list my orders. Accepts { page, limit, status } where status may
  // be a string or array of strings — the backend treats them equivalently.
  async listMine({ page, limit, status } = {}) {
    const params = {};
    if (page) params.page = page;
    if (limit) params.limit = limit;
    if (status?.length) params.status = status;
    const { data } = await api.get('/orders', {
      params,
      // Use repeat serialization so axios sends ?status=paid&status=shipped
      // (matches Joi's array coercion on the server).
      paramsSerializer: { indexes: null },
    });
    return data.data;
  },

  async getMine(id) {
    const { data } = await api.get(`/orders/${encodeURIComponent(id)}`);
    return data.data.order;
  },

  async listByPaymentIntent(paymentIntentId) {
    const { data } = await api.get(
      `/orders/by-payment-intent/${encodeURIComponent(paymentIntentId)}`,
    );
    return data.data.items;
  },

  async cancelMine(id, reason) {
    const { data } = await api.post(
      `/orders/${encodeURIComponent(id)}/cancel`,
      { reason },
    );
    return data.data.order;
  },
};

export default orderService;
