import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '../components/ui/Input.jsx';
import { Button } from '../components/ui/Button.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { authService } from '../services/auth.service.js';
import { useGuestCartSync } from '../hooks/useGuestCartSync.js';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

const roleHome = (role) =>
  role === 'admin' ? '/admin' : role === 'vendor' ? '/vendor/dashboard' : '/';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const setAuth = useAuthStore((s) => s.setAuth);
  const syncGuestCart = useGuestCartSync();
  const [submitError, setSubmitError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async (values) => {
    setSubmitError(null);
    try {
      const { user, accessToken } = await authService.login(values);
      setAuth({ user, accessToken });
      // Guest cart sync only matters for buyers — admins/vendors can't have a cart.
      if (user.role === 'buyer') {
        await syncGuestCart();
      }
      const dest = location.state?.from || roleHome(user.role);
      navigate(dest, { replace: true });
    } catch (err) {
      setSubmitError(err.response?.data?.error || 'Login failed');
    }
  };

  return (
    <section className="container mx-auto max-w-md space-y-6 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-navy">Welcome back</h1>
        <p className="text-sm text-slate-600">Log in to your Vendora account.</p>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          {...register('email')}
          error={errors.email?.message}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          {...register('password')}
          error={errors.password?.message}
        />

        {submitError && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {submitError}
          </p>
        )}

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Signing in…' : 'Log in'}
        </Button>
      </form>

      <p className="text-center text-sm text-slate-600">
        New to Vendora?{' '}
        <Link to="/register" className="font-medium text-navy hover:underline">
          Create an account
        </Link>
      </p>
    </section>
  );
}
