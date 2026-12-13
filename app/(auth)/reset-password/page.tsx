'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircleIcon, ArrowLeftIcon, Loader2Icon, LockIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { notify } from '@/lib/notify';
import { createClient } from '@/lib/supabase/client';

/**
 * Landing page for the password reset link. /auth/callback verifies the link and sets a
 * session, then sends the user here to choose a new password.
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    createClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!active) return;
        setHasSession(Boolean(data.session));
        setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      notify({ title: 'Password too short', message: 'Use at least 6 characters.', color: 'red' });
      return;
    }
    if (password !== confirm) {
      notify({ title: 'Passwords differ', message: 'The two passwords do not match.', color: 'red' });
      return;
    }

    setSaving(true);
    const { error } = await createClient().auth.updateUser({ password });
    setSaving(false);

    if (error) {
      notify({ title: 'Update Failed', message: error.message, color: 'red' });
      return;
    }
    notify({ title: 'Password updated', message: 'You are now signed in.', color: 'green' });
    router.push('/dashboard');
    router.refresh();
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 sm:py-20">
      <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' }) + ' mb-4'}>
        <ArrowLeftIcon />
        Sign in
      </Link>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Choose a new password</CardTitle>
          <CardDescription>Enter and confirm the new password for your account.</CardDescription>
        </CardHeader>
        <CardContent>
          {checking ? (
            <div className="flex justify-center py-6">
              <Loader2Icon className="animate-spin" />
            </div>
          ) : !hasSession ? (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Link expired or already used</AlertTitle>
              <AlertDescription>
                Request a new password reset email from the{' '}
                <Link href="/login" className="underline">
                  sign in page
                </Link>
                .
              </AlertDescription>
            </Alert>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-password">New password</Label>
                <div className="relative">
                  <LockIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="new-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    className="pl-8"
                    value={password}
                    onChange={(e) => setPassword(e.currentTarget.value)}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <div className="relative">
                  <LockIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="confirm-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    className="pl-8"
                    value={confirm}
                    onChange={(e) => setConfirm(e.currentTarget.value)}
                  />
                </div>
              </div>
              <Button type="submit" size="lg" disabled={saving}>
                {saving && <Loader2Icon className="animate-spin" />}
                Save new password
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
