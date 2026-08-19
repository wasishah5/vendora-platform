import api from '../lib/api.js';

export const addressService = {
  async list() {
    const { data } = await api.get('/users/me/addresses');
    return data.data.addresses;
  },

  async create(payload) {
    const { data } = await api.post('/users/me/addresses', payload);
    return data.data.address;
  },

  async update(id, payload) {
    const { data } = await api.patch(
      `/users/me/addresses/${encodeURIComponent(id)}`,
      payload,
    );
    return data.data.address;
  },

  async remove(id) {
    const { data } = await api.delete(
      `/users/me/addresses/${encodeURIComponent(id)}`,
    );
    return data.data;
  },

  async setDefault(id) {
    const { data } = await api.patch(
      `/users/me/addresses/${encodeURIComponent(id)}/set-default`,
    );
    return data.data.address;
  },
};

export default addressService;
