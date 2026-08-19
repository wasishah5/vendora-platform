import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '../components/ui/Input.jsx';
import { Button } from '../components/ui/Button.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { authService } from '../services/auth.service.js';
import { useGuestCartSync } from '../hooks/useGuestCartSync.js';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/\d/, 'Password must include a number'),
  role: z.enum(['buyer', 'vendor']),
});

const roleHome = (role) => (role === 'vendor' ? '/vendor/dashboard' : '/');

export default function Register() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const syncGuestCart = useGuestCartSync();
  const [submitError, setSubmitError] = useState(null);
  const [searchParams] = useSearchParams();
  const initialRole = searchParams.get('role') === 'vendor' ? 'vendor' : 'buyer';

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { role: initialRole },
  });

  const role = watch('role');

  const onSubmit = async (values) => {
    setSubmitError(null);
    try {
      const { user, accessToken } = await authService.register(values);
      setAuth({ user, accessToken });
      if (user.role === 'buyer') {
        await syncGuestCart();
      }
      navigate(roleHome(user.role), { replace: true });
    } catch (err) {
      const apiErr = err.response?.data;
      const detail = apiErr?.details?.[0]?.message;
      setSubmitError(detail || apiErr?.error || 'Registration failed');
    }
  };

  return (
    <section className="container mx-auto max-w-md space-y-6 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-navy">Create your account</h1>
        <p className="text-sm text-slate-600">
          Sign up to shop or open a vendor shop on Vendora.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
        <RoleTab
          active={role === 'buyer'}
          onClick={() => setValue('role', 'buyer', { shouldValidate: true })}
        >
          Buyer
        </RoleTab>
        <RoleTab
          active={role === 'vendor'}
          onClick={() => setValue('role', 'vendor', { shouldValidate: true })}
        >
          Become a Vendor
        </RoleTab>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <input type="hidden" {...register('role')} />

        <Input
          label="Name"
          autoComplete="name"
          {...register('name')}
          error={errors.name?.message}
        />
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
          autoComplete="new-password"
          hint="At least 8 characters, with a letter and a number"
          {...register('password')}
          error={errors.password?.message}
        />

        {submitError && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {submitError}
          </p>
        )}

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting
            ? 'Creating account…'
            : role === 'vendor'
              ? 'Create vendor account'
              : 'Create buyer account'}
        </Button>
      </form>

      <p className="text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-navy hover:underline">
          Log in
        </Link>
      </p>
    </section>
  );
}

function RoleTab({ active, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md py-2 text-sm font-medium transition-colors ${
        active
          ? 'bg-white text-navy shadow-sm'
          : 'text-slate-600 hover:text-slate-900'
      }`}
    >
      {children}
    </button>
  );
}
