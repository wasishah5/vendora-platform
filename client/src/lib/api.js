import axios from 'axios';
import { authStore } from '../stores/authStore.js';

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15000,
});

// Use a bare axios call (not `api`) for refresh so we never recurse into the
// 401 interceptor, and to dodge a circular import via auth.service.
const rawRefresh = () =>
  axios.post(
    `${baseURL}/auth/refresh`,
    {},
    { withCredentials: true, timeout: 15000 },
  );

let refreshPromise = null;

api.interceptors.request.use((config) => {
  const { accessToken } = authStore.get();
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const url = original?.url || '';
    const isAuthEndpoint = url.startsWith('/auth/');
    // Public storefront paths don't require auth — a 401 here means the
    // (optional) bearer was rejected, but the response would have been the
    // same with no token at all. Don't burn the refresh slot.
    const isPublicEndpoint =
      /^\/?(products|categories|vendors|health)(\/|$|\?)/.test(url);

    // Don't try to refresh on auth endpoints themselves — that's where 401 is
    // an expected outcome (bad credentials, missing cookie, etc.).
    if (status !== 401 || original?._retry || isAuthEndpoint || isPublicEndpoint) {
      return Promise.reject(error);
    }

    original._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = rawRefresh().finally(() => {
          refreshPromise = null;
        });
      }
      const { data } = await refreshPromise;
      const { user, accessToken } = data.data;
      authStore.set({ user, accessToken, isAuthenticated: true, isHydrating: false });

      original.headers.Authorization = `Bearer ${accessToken}`;
      return api(original);
    } catch (refreshError) {
      authStore.set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
        isHydrating: false,
      });
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
      return Promise.reject(refreshError);
    }
  },
);

export default api;
