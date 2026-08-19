import api from '../lib/api.js';

export const authService = {
  async register({ name, email, password, role }) {
    const { data } = await api.post('/auth/register', { name, email, password, role });
    return data.data; // { user, accessToken }
  },

  async login({ email, password }) {
    const { data } = await api.post('/auth/login', { email, password });
    return data.data; // { user, accessToken }
  },

  async logout() {
    const { data } = await api.post('/auth/logout');
    return data.data;
  },

  async me() {
    const { data } = await api.get('/auth/me');
    return data.data.user;
  },
};

export default authService;
