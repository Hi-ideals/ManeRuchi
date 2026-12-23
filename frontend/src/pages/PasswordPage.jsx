import { useNavigate } from 'react-router';
import { PasswordField } from '../components/PasswordField.jsx';
import { showToast } from '../components/toast.jsx';
import { Button, FormError } from '../components/ui.jsx';
import { useArea, useAuth } from '../context/AuthContext.jsx';
import { useForm } from '../hooks/useForm.js';
import { useTitle } from '../hooks/useTitle.js';
import { ScreenBar } from '../layouts/ScreenBar.jsx';

export function PasswordPage() {
  useTitle('Change password');
  const { changePassword } = useAuth();
  const account = `${useArea()}/account`;
  const navigate = useNavigate();
  const form = useForm({ currentPassword: '', newPassword: '' }, async (values) => {
    await changePassword(values);
    showToast('Password changed. Other devices are logged out.');
    navigate(account, { replace: true });
  });
  return (
    <>
      <ScreenBar title="Change password" fallback={account} />
      <div className="mx-auto max-w-md p-5 md:pt-12">
        <h1 className="mb-6 hidden text-4xl md:block">Change password</h1>
        <form {...form.formProps} className="flex flex-col gap-4">
          <FormError>{form.message}</FormError>
          <PasswordField label="Current password" autoComplete="current-password" {...form.field('currentPassword')} />
          <PasswordField label="New password" autoComplete="new-password" hint="At least 8 characters, with letters and numbers." {...form.field('newPassword')} />
          <Button type="submit" busy={form.busy} className="mt-2">Change password</Button>
        </form>
      </div>
    </>
  );
}
