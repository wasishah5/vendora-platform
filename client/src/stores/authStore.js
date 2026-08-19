import { create } from 'zustand';

const initial = {
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isHydrating: true,
};

export const useAuthStore = create((set) => ({
  ...initial,

  setAuth: ({ user, accessToken }) =>
    set({ user, accessToken, isAuthenticated: Boolean(user), isHydrating: false }),

  setUser: (user) => set((s) => ({ ...s, user, isAuthenticated: Boolean(user) })),

  setAccessToken: (accessToken) => set({ accessToken }),

  clearAuth: () =>
    set({ user: null, accessToken: null, isAuthenticated: false, isHydrating: false }),

  setHydrated: () => set({ isHydrating: false }),
}));

// Non-hook accessor for axios interceptors / one-shot reads.
export const authStore = {
  get: useAuthStore.getState,
  set: useAuthStore.setState,
};
