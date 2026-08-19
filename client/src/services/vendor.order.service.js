import api from '../lib/api.js';

export const vendorOrderService = {
  async list({ page, limit, status, search, sort } = {}) {
    const params = {};
    if (page) params.page = page;
    if (limit) params.limit = limit;
    if (status?.length) params.status = status;
    if (search) params.search = search;
    if (sort) params.sort = sort;
    const { data } = await api.get('/vendor/orders', {
      params,
      paramsSerializer: { indexes: null },
    });
    return data.data;
  },

  async get(id) {
    const { data } = await api.get(`/vendor/orders/${encodeURIComponent(id)}`);
    return data.data.order;
  },

  async updateStatus(id, body) {
    const { data } = await api.patch(
      `/vendor/orders/${encodeURIComponent(id)}/status`,
      body,
    );
    return data.data.order;
  },

  async stats() {
    const { data } = await api.get('/vendor/orders/stats');
    return data.data;
  },
};

export default vendorOrderService;
