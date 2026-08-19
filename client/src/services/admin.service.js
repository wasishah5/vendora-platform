import api from '../lib/api.js';

export const adminVendors = {
  async list({ status = 'pending', page = 1, pageSize = 20, q } = {}) {
    const { data } = await api.get('/admin/vendors', {
      params: { status, page, pageSize, q },
    });
    return data.data; // { items, page, pageSize, total, totalPages }
  },

  async getOne(id) {
    const { data } = await api.get(`/admin/vendors/${id}`);
    return data.data.vendor;
  },

  async approve(id) {
    const { data } = await api.patch(`/admin/vendors/${id}/approve`);
    return data.data.vendor;
  },

  async reject(id, reason) {
    const { data } = await api.patch(`/admin/vendors/${id}/reject`, { reason });
    return data.data.vendor;
  },

  async suspend(id) {
    const { data } = await api.patch(`/admin/vendors/${id}/suspend`);
    return data.data.vendor;
  },
};

// Step 12 dashboard / users / orders / reports — kept as a separate export
// so existing callers of `adminVendors` aren't disturbed.
export const adminService = {
  async stats() {
    const { data } = await api.get('/admin/stats');
    return data.data;
  },

  async listUsers({ role, status, q, page, limit, sort } = {}) {
    const params = {};
    if (role) params.role = role;
    if (status) params.status = status;
    if (q) params.q = q;
    if (page) params.page = page;
    if (limit) params.limit = limit;
    if (sort) params.sort = sort;
    const { data } = await api.get('/admin/users', { params });
    return data.data;
  },

  async suspendUser(id) {
    const { data } = await api.patch(`/admin/users/${encodeURIComponent(id)}/suspend`);
    return data.data.user;
  },

  async unsuspendUser(id) {
    const { data } = await api.patch(`/admin/users/${encodeURIComponent(id)}/unsuspend`);
    return data.data.user;
  },

  async listOrders({ status, vendor, buyer, paymentMethod, startDate, endDate, page, limit } = {}) {
    const params = {};
    if (status?.length) params.status = status;
    if (vendor) params.vendor = vendor;
    if (buyer) params.buyer = buyer;
    if (paymentMethod) params.paymentMethod = paymentMethod;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (page) params.page = page;
    if (limit) params.limit = limit;
    const { data } = await api.get('/admin/orders', {
      params,
      paramsSerializer: { indexes: null },
    });
    return data.data;
  },

  async getOrder(id) {
    const { data } = await api.get(`/admin/orders/${encodeURIComponent(id)}`);
    return data.data.order;
  },

  async reportsSales({ startDate, endDate, groupBy } = {}) {
    const { data } = await api.get('/admin/reports/sales', {
      params: { startDate, endDate, groupBy },
    });
    return data.data.items;
  },

  async reportsTopProducts({ startDate, endDate, metric, limit } = {}) {
    const { data } = await api.get('/admin/reports/top-products', {
      params: { startDate, endDate, metric, limit },
    });
    return data.data.items;
  },

  async reportsTopVendors({ startDate, endDate, metric, limit } = {}) {
    const { data } = await api.get('/admin/reports/top-vendors', {
      params: { startDate, endDate, metric, limit },
    });
    return data.data.items;
  },
};
