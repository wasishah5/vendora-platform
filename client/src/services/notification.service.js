import api from '../lib/api.js';

export const notificationService = {
  async list({ page, limit, filter } = {}) {
    const params = {};
    if (page) params.page = page;
    if (limit) params.limit = limit;
    if (filter) params.filter = filter;
    const { data } = await api.get('/notifications', { params });
    return data.data;
  },

  async unreadCount() {
    const { data } = await api.get('/notifications/unread-count');
    return data.data.count;
  },

  async markRead(id) {
    const { data } = await api.patch(`/notifications/${encodeURIComponent(id)}/read`);
    return data.data.notification;
  },

  async markAllRead() {
    const { data } = await api.patch('/notifications/read-all');
    return data.data;
  },

  async remove(id) {
    const { data } = await api.delete(`/notifications/${encodeURIComponent(id)}`);
    return data.data;
  },
};

export default notificationService;
