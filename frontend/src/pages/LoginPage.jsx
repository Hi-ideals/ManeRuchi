import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { PasswordField } from '../components/PasswordField.jsx';
import { Button, Field, FormError } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useForm } from '../hooks/useForm.js';
import { useTitle } from '../hooks/useTitle.js';
import { AUTH_LINK, AuthLayout } from '../layouts/AuthLayout.jsx';
import { homeFor } from '../utils/areas.js';
import { safeNext } from '../utils/safe-next.js';

const KINDS = {
  user: {
    title: 'Welcome back 👋',
    subtitle: 'Log in to order or sell food.',
    login: 'login',
    role: 'USER',
    footer: (search) => <>New here? <Link className={AUTH_LINK} to={`/register${search}`} replace>Create an account</Link></>,
  },
  delivery: {
    title: 'Delivery partner 🛵',
    subtitle: 'Log in to see your deliveries.',
    login: 'loginPartner',
    role: 'DELIVERY',
    footer: () => <>Want to deliver? <Link className={AUTH_LINK} to="/delivery/register" replace>Apply here</Link></>,
  },
  admin: {
    title: 'Admin 🔐',
    subtitle: 'Log in to manage the platform.',
    login: 'loginAdmin',
    role: 'ADMIN',
    footer: () => null,
  },
};

export function LoginPage({ kind = 'user' }) {
  const { title, subtitle, login, role, footer } = KINDS[kind];
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  useTitle('Log in');
  const destination = (kind === 'user' && safeNext(params.get('next'))) || homeFor(role);
  const form = useForm({ email: '', password: '' }, async (values) => {
    await auth[login](values);
    navigate(destination, { replace: true, viewTransition: true });
  });

  if (auth.user && !form.busy) {
    return <Navigate to={auth.user.role === role ? destination : homeFor(auth.user.role)} replace />;
  }
  return (
    <AuthLayout title={title} subtitle={subtitle} footer={footer(params.size ? `?${params}` : '')}>
      <form {...form.formProps} className="flex flex-col gap-4">
        <FormError>{form.message}</FormError>
        <Field label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <PasswordField label="Password" autoComplete="current-password" {...form.field('password')} />
        <Button type="submit" busy={form.busy} className="mt-2 w-full">Log in</Button>
      </form>
    </AuthLayout>
  );
}
