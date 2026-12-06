'use client';

import { Suspense, useEffect, useState } from 'react';
import { AlertCircleIcon, ArrowLeftIcon, Loader2Icon, MailIcon } from 'lucide-react';
import { BrandMark } from '@/components/icons/brand-mark';
import { GoogleIcon } from '@/components/icons/google-icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { ShimmerButton } from '@/components/ui/shimmer-button';
import { notify } from '@/lib/notify';
import { createClient } from '@/lib/supabase/client';
import { getAuthCallbackUrl } from '@/lib/utils/url';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

function getAuthErrorMessage(errorCode: string | null, errorDescription: string | null): string | null {
  if (!errorCode && !errorDescription) return null;

  if (errorCode === 'unauthorized') {
    return 'Please sign in to access organizer and tournament management.';
  }
  if (errorCode === 'access_denied') {
    return 'Sign-in was cancelled. You can try again whenever you are ready.';
  }
  if (errorCode === 'otp_expired') {
    return 'This magic link has expired or was already used. Please request a new one.';
  }
  if (errorDescription) {
    return errorDescription;
  }
  if (errorCode === 'oauth_failed') {
    return 'Google sign-in could not be completed. Please try again or use an email magic link.';
  }
  return 'Authentication failed. Please try again.';
}

function LoginForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get('next') || '/dashboard';
  const errorParam = searchParams.get('error');
  const errorDescriptionParam = searchParams.get('error_description');

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [hashError, setHashError] = useState<{ code: string | null; description: string | null }>({
    code: null,
    description: null,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const code = hashParams.get('error_code') || hashParams.get('error');
    const description = hashParams.get('error_description');
    if (code || description) {
      setHashError({ code, description });
    }
  }, []);

  const authErrorMessage = getAuthErrorMessage(
    errorParam || hashError.code,
    errorDescriptionParam || hashError.description
  );

  const sendMagicLink = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;

    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: trimmedEmail,
      options: {
        emailRedirectTo: getAuthCallbackUrl(next),
      },
    });

    setLoading(false);
    if (error) {
      notify({
        title: 'Sign In Failed',
        message: error.message,
        color: 'red',
      });
    } else {
      setMagicLinkSent(true);
      notify({
        title: 'Check Your Email',
        message: `Magic sign-in link sent to ${trimmedEmail}`,
        color: 'green',
      });
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMagicLink();
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getAuthCallbackUrl(next),
      },
    });
    if (error) {
      setGoogleLoading(false);
      notify({
        title: 'Google Sign In Failed',
        message: error.message,
        color: 'red',
      });
    }
  };

  return (
    <Card>
      <CardHeader className="items-center text-center">
        <BrandMark className="mb-1 size-8" />
        <CardTitle className="text-xl">Sign in to OpenVChess</CardTitle>
        <CardDescription>
          Sign in to create tournaments, manage pairings, and enter results.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {authErrorMessage && (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Sign in error</AlertTitle>
            <AlertDescription>{authErrorMessage}</AlertDescription>
          </Alert>
        )}

        {magicLinkSent ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="font-semibold">Magic link sent</p>
            <p className="text-sm text-muted-foreground">
              Check your inbox (and spam folder) at{' '}
              <strong className="text-foreground">{email.trim()}</strong> to sign in instantly.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="outline" onClick={sendMagicLink} disabled={loading}>
                {loading && <Loader2Icon className="animate-spin" />}
                Resend link
              </Button>
              <Button variant="ghost" onClick={() => setMagicLinkSent(false)} disabled={loading}>
                Back to sign in
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleMagicLink} className="flex flex-col gap-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleGoogleSignIn}
              disabled={googleLoading || loading}
            >
              {googleLoading ? (
                <Loader2Icon className="animate-spin" />
              ) : (
                <GoogleIcon className="size-4" />
              )}
              Continue with Google
            </Button>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <Separator className="flex-1" />
              Or with email magic link
              <Separator className="flex-1" />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email address</Label>
              <div className="relative">
                <MailIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  required
                  placeholder="arbiter@chessclub.org"
                  className="pl-8"
                  value={email}
                  onChange={(e) => setEmail(e.currentTarget.value)}
                />
              </div>
            </div>

            <ShimmerButton
              type="submit"
              disabled={loading || googleLoading}
              background="var(--primary)"
              shimmerColor="#ffffff"
              borderRadius="10px"
              className="h-10 w-full gap-2 px-5 py-2 text-sm font-semibold shadow-sm disabled:pointer-events-none disabled:opacity-50"
            >
              {loading && <Loader2Icon className="size-4 animate-spin" />}
              Send magic link
            </ShimmerButton>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 sm:py-20">
      <Link href="/" className={buttonVariants({ variant: 'ghost', size: 'sm' }) + ' mb-4'}>
        <ArrowLeftIcon />
        Home
      </Link>
      <Suspense fallback={<Card className="p-8 text-sm text-muted-foreground">Loading...</Card>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
