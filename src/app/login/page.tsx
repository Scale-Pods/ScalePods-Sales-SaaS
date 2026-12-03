'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { sanitizeLocalRedirectPath } from '@/lib/url-safety';
import { Mail, Lock, ArrowRight, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { ScalePodsHeroReveal } from '@/components/ui/animations';

export default function LoginPage() {
  const router = useRouter();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [returnToPath, setReturnToPath] = useState<string>('/');
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  React.useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('expired') === '1') {
        setSessionExpiredNotice(true);
      }
      const oauthErr = params.get('error');
      if (oauthErr) {
        setErrorMsg(oauthErr);
      }
      const rawReturnTo = params.get('returnTo') || '/';
      setReturnToPath(sanitizeLocalRedirectPath(rawReturnTo, '/'));
    } catch {}
  }, []);

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?returnTo=${encodeURIComponent(returnToPath)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
        },
      });
      if (error) throw error;
    } catch (err: any) {
      console.error('Google OAuth error:', err);
      setErrorMsg(err?.message || 'Unable to initiate Google sign-in.');
      setIsGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const supabase = createClient();

      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || undefined,
            },
          },
        });

        if (error) {
          throw error;
        }

        // If email confirmation is disabled or session returned immediately
        if (data.session) {
          router.push(returnToPath);
          router.refresh();
        } else {
          setSuccessMsg(
            'Account created successfully! Check your email for a confirmation link, or sign in.'
          );
          setIsSignUp(false);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          throw error;
        }

        if (data.session) {
          router.push(returnToPath);
          router.refresh();
        }
      }
    } catch (err: any) {
      console.error('Auth error:', err);
      setErrorMsg(err?.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0b0d] text-[#f3f4f6] flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        {/* Brand Header (Showcase Animation #6: ScalePods Morph) */}
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <ScalePodsHeroReveal sizeClass="text-2xl sm:text-3xl" iconSizeClass="w-7 h-7 sm:w-8 sm:h-8" />
          </div>
          <h1 className="sr-only">ScalePods Sales Pod</h1>
          <p className="text-xs text-[#9ca3af]">
            Multi-Tenant Outbound Engine &amp; Mailbox Fleet
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-[#111318] border border-[#1e222b] rounded-xl p-6 shadow-xl">
          <div className="flex border-b border-[#1e222b] mb-5 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setIsSignUp(false);
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 pb-3 text-center transition-colors border-b-2 -mb-[2px] ${
                !isSignUp
                  ? 'border-blue-600 text-white font-semibold'
                  : 'border-transparent text-[#9ca3af] hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setIsSignUp(true);
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 pb-3 text-center transition-colors border-b-2 -mb-[2px] ${
                isSignUp
                  ? 'border-blue-600 text-white font-semibold'
                  : 'border-transparent text-[#9ca3af] hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {sessionExpiredNotice && !errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <span>Your session expired. Sign in to resume where you left off with your saved drafts.</span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isLoading || isGoogleLoading}
            className="w-full py-2.5 px-4 rounded-lg bg-[#16161A] hover:bg-white/[0.06] disabled:opacity-50 border border-white/[0.1] text-white font-medium text-xs flex items-center justify-center gap-2.5 transition-colors"
          >
            {isGoogleLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Redirecting to Google...</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.04c1.64 0 3.12.56 4.28 1.66l3.2-3.2C17.53 1.68 14.96.6 12 .6 7.36.6 3.36 3.26 1.44 7.14l3.73 2.9C6.06 7.36 8.79 5.04 12 5.04z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.95 3.71-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.17 14.96A7.18 7.18 0 0 1 4.79 12c0-1.03.18-2.02.38-2.96l-3.73-2.9A11.4 11.4 0 0 0 .6 12c0 1.84.44 3.58 1.24 5.14l3.33-2.18z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23.4c3.24 0 5.95-1.07 7.93-2.91l-3.71-2.88c-1.07.72-2.44 1.15-4.22 1.15-3.21 0-5.94-2.32-6.83-5.4l-3.33 2.18C3.76 19.94 7.58 23.4 12 23.4z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-[#1e222b]" />
            </div>
            <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
              <span className="bg-[#111318] px-2.5 text-zinc-500">or continue with email</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#9ca3af]">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="Naveen R"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0a0b0d] border border-[#1e222b] text-white text-xs placeholder:text-gray-600 focus:outline-none focus:border-blue-600"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#9ca3af]">Work Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 w-3.5 h-3.5 text-gray-500" />
                <input
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0a0b0d] border border-[#1e222b] text-white text-xs placeholder:text-gray-600 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#9ca3af]">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 w-3.5 h-3.5 text-gray-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0a0b0d] border border-[#1e222b] text-white text-xs placeholder:text-gray-600 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-xs flex items-center justify-center gap-2 transition-colors mt-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <span>{isSignUp ? 'Create Workspace' : 'Sign In to Workspace'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>
        </div>

        <div className="text-center space-y-2 text-[11px] text-[#9ca3af]">
          <div>Secured with Supabase Auth & Tenant-Scoped Row Level Security</div>
          <div className="flex items-center justify-center gap-4">
            <Link href="/security" className="text-blue-400 hover:text-blue-300 transition-colors">
              Trust & Security Center
            </Link>
            <span className="text-zinc-700">•</span>
            <Link href="/privacy-center" className="text-blue-400 hover:text-blue-300 transition-colors">
              Privacy & Opt-Out Center
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
