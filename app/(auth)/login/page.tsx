'use client';

import { Suspense, useEffect, useState } from 'react';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  Loader2Icon,
  LockIcon,
  MailIcon,
} from 'lucide-react';
import { BrandMark } from '@/components/icons/brand-mark';
import { GoogleIcon } from '@/components/icons/google-icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { notify } from '@/lib/notify';
import { createClient } from '@/lib/supabase/client';
import { getAuthCallbackUrl } from '@/lib/utils/url';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

function getAuthErrorMessage(errorCode: string | null, errorDescription: string | null): string | null {
  if (!errorCode && !errorDescription) return null;

  if (errorCode === 'unauthorized') {
    return 'Please sign in to access organizer and tournament management.';
  }
  if (errorCode === 'access_denied') {
    return 'Sign-in was cancelled. You can try again whenever you are ready.';
  }
  if (errorCode === 'otp_expired') {
    return 'This magic link or code has expired or was already used. Please request a new one.';
  }
  if (errorDescription) {
    return errorDescription;
  }
  if (errorCode === 'oauth_failed') {
    return 'Google sign-in could not be completed. Please try again or sign in with email below.';
  }
  return 'Authentication failed. Please try again.';
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get('next') || '/dashboard';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';
  const errorParam = searchParams.get('error');
  const errorDescriptionParam = searchParams.get('error_description');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [otpCode, setOtpCode] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  const [googleLoading, setGoogleLoading] = useState(false);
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

  const anyLoading = passwordLoading || otpLoading || verifyingOtp || googleLoading;

  const handlePasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return;

    setPasswordLoading(true);
    const supabase = createClient();

    if (isSignUp) {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: getAuthCallbackUrl(next),
        },
      });
      setPasswordLoading(false);

      if (error) {
        notify({
          title: 'Sign Up Failed',
          message: error.message,
          color: 'red',
        });
        return;
      }

      if (data.session) {
        router.push(next);
        router.refresh();
        return;
      }

      notify({
        title: 'Confirm Your Email',
        message: `Confirmation link sent to ${trimmedEmail}. Please verify your email to sign in.`,
        color: 'green',
      });
      setIsSignUp(false);
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });
    setPasswordLoading(false);

    if (error) {
      notify({
        title: 'Sign In Failed',
        message: error.message,
        color: 'red',
      });
      return;
    }

    router.push(next);
    router.refresh();
  };

  const sendOtpOrMagicLink = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;

    setOtpLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: trimmedEmail,
      options: {
        emailRedirectTo: getAuthCallbackUrl(next),
      },
    });

    setOtpLoading(false);
    if (error) {
      notify({
        title: 'Send Failed',
        message: error.message,
        color: 'red',
      });
    } else {
      setOtpSent(true);
      notify({
        title: 'Check Your Email',
        message: `Sign-in code and magic link sent to ${trimmedEmail}`,
        color: 'green',
      });
    }
  };

  const handleOtpSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOtpOrMagicLink();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    const trimmedToken = otpCode.trim();
    if (!trimmedEmail || !trimmedToken) return;

    setVerifyingOtp(true);
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({
      email: trimmedEmail,
      token: trimmedToken,
      type: 'email',
    });
    setVerifyingOtp(false);

    if (error) {
      notify({
        title: 'Verification Failed',
        message: error.message,
        color: 'red',
      });
      return;
    }

    router.push(next);
    router.refresh();
  };

  const handleForgotPassword = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      notify({
        title: 'Enter your email',
        message: 'Type the email address for your account, then choose Forgot password.',
        color: 'red',
      });
      return;
    }

    setResetLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: getAuthCallbackUrl('/reset-password'),
    });
    setResetLoading(false);

    if (error) {
      notify({ title: 'Reset Failed', message: error.message, color: 'red' });
    } else {
      notify({
        title: 'Check Your Email',
        message: `If an account exists for ${trimmedEmail}, a password reset link is on its way.`,
        color: 'green',
      });
    }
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
        <CardTitle className="text-xl">Sign in to Bengal Swiss</CardTitle>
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

        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={handleGoogleSignIn}
          disabled={anyLoading}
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
          Or continue with email
          <Separator className="flex-1" />
        </div>

        <Tabs defaultValue="password" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="password">Password</TabsTrigger>
            <TabsTrigger value="otp">Email OTP</TabsTrigger>
          </TabsList>

          <TabsContent value="password" className="pt-3">
            <form onSubmit={handlePasswordAuth} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="email-password">Email address</Label>
                <div className="relative">
                  <MailIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email-password"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="arbiter@chessclub.org"
                    className="pl-8"
                    value={email}
                    onChange={(e) => setEmail(e.currentTarget.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <LockIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    placeholder={isSignUp ? 'At least 6 characters' : 'Enter your password'}
                    className="pl-8 pr-9"
                    value={password}
                    onChange={(e) => setPassword(e.currentTarget.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
                  </button>
                </div>
              </div>

              {!isSignUp && (
                <div className="-mt-2 text-right">
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={anyLoading}
                    className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
                  >
                    {resetLoading ? 'Sending reset link…' : 'Forgot password?'}
                  </button>
                </div>
              )}

              <Button type="submit" size="lg" disabled={anyLoading}>
                {passwordLoading && <Loader2Icon className="animate-spin" />}
                {isSignUp ? 'Create account' : 'Sign in'}
              </Button>

              <p className="text-center text-xs text-muted-foreground">
                {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                <button
                  type="button"
                  onClick={() => setIsSignUp((prev) => !prev)}
                  className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
                >
                  {isSignUp ? 'Sign in' : 'Create one'}
                </button>
              </p>
            </form>
          </TabsContent>

          <TabsContent value="otp" className="pt-3">
            {otpSent ? (
              <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
                <p className="text-center text-sm text-muted-foreground">
                  Check your inbox (and spam folder) at{' '}
                  <strong className="text-foreground">{email.trim()}</strong>. Enter the 6-digit
                  code below or click the magic link.
                </p>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="otp-code">6-digit verification code</Label>
                  <div className="relative">
                    <KeyRoundIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="otp-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={8}
                      placeholder="123456"
                      className="pl-8 tracking-widest"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.currentTarget.value.replace(/\s+/g, ''))}
                    />
                  </div>
                </div>

                <Button type="submit" size="lg" disabled={anyLoading}>
                  {verifyingOtp && <Loader2Icon className="animate-spin" />}
                  Verify code & sign in
                </Button>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={sendOtpOrMagicLink}
                    disabled={anyLoading}
                  >
                    {otpLoading && <Loader2Icon className="animate-spin" />}
                    Resend code
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setOtpSent(false);
                      setOtpCode('');
                    }}
                    disabled={anyLoading}
                  >
                    Change email
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleOtpSend} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email-otp">Email address</Label>
                  <div className="relative">
                    <MailIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email-otp"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="arbiter@chessclub.org"
                      className="pl-8"
                      value={email}
                      onChange={(e) => setEmail(e.currentTarget.value)}
                    />
                  </div>
                </div>

                <Button type="submit" size="lg" disabled={anyLoading}>
                  {otpLoading && <Loader2Icon className="animate-spin" />}
                  Send OTP code / magic link
                </Button>
              </form>
            )}
          </TabsContent>
        </Tabs>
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
      <Suspense
        fallback={
          <Card className="p-6">
            <div className="flex flex-col items-center gap-3">
              <Skeleton className="size-8 rounded-md" />
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-4 w-64" />
              <Skeleton className="mt-2 h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </Card>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
