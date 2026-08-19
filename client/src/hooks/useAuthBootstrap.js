import { useEffect } from 'react';
import axios from 'axios';
import { useAuthStore } from '../stores/authStore.js';

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

// On first paint, attempt to silently restore a session by calling /refresh.
// Use bare axios so we don't trigger our own 401 interceptor.
export function useAuthBootstrap() {
  const setAuth = useAuthStore((s) => s.setAuth);
  const setHydrated = useAuthStore((s) => s.setHydrated);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.post(
          `${baseURL}/auth/refresh`,
          {},
          { withCredentials: true, timeout: 10000 },
        );
        if (cancelled) return;
        const { user, accessToken } = data.data;
        setAuth({ user, accessToken });
      } catch {
        // Initial state is already unauthenticated — just lift the splash.
        if (!cancelled) setHydrated();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setAuth, setHydrated]);
}
