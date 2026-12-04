'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { sanitizeLocalRedirectPath } from '@/lib/url-safety';
import {
  Mail,
  Lock,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  LockKeyhole,
  Layers,
  Check,
  Inbox,
  TrendingUp,
} from 'lucide-react';
import { ScalePodsHeroReveal } from '@/components/ui/animations';

const GOOGLE_LOGIN_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED === 'true';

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
    if (!GOOGLE_LOGIN_ENABLED) return;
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

        if (data.session) {
          router.push(returnToPath);
          router.refresh();
        } else {
          setSuccessMsg(
            'Account created successfully. Check your email for a confirmation link, or sign in.'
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
    <div className="min-h-screen w-full max-w-full overflow-x-hidden grid lg:grid-cols-12 bg-[#09090B] text-zinc-100">
      {/* Left Auth Column (~40%) */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-10 min-w-0">
        <div className="w-full max-w-sm mx-auto space-y-6">
          {/* Brand Header */}
          <div className="space-y-2">
            <ScalePodsHeroReveal sizeClass="text-2xl sm:text-[26px]" iconSizeClass="w-7 h-7" />
            <h1 className="sr-only">ScalePods Sales Pod</h1>
            <p className="text-xs text-zinc-400">
              Sign in to manage your outbound fleet, Unibox, and pipeline.
            </p>
          </div>

          {/* Auth Card */}
          <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-6 shadow-xl">
            <div className="flex border-b border-white/[0.08] mb-5 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(false);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`flex-1 pb-3 text-center transition-colors border-b-2 -mb-[1px] ${
                  !isSignUp
                    ? 'border-[#2563EB] text-white font-semibold'
                    : 'border-transparent text-zinc-400 hover:text-white'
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
                className={`flex-1 pb-3 text-center transition-colors border-b-2 -mb-[1px] ${
                  isSignUp
                    ? 'border-[#2563EB] text-white font-semibold'
                    : 'border-transparent text-zinc-400 hover:text-white'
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

            {GOOGLE_LOGIN_ENABLED && (
              <>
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
                    <span className="w-full border-t border-white/[0.08]" />
                  </div>
                  <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                    <span className="bg-[#101013] px-2.5 text-zinc-500">or continue with</span>
                  </div>
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignUp && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-400">Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Naveen R"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-white text-xs placeholder:text-zinc-600 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-400">Work Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-500" />
                  <input
                    type="email"
                    required
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-white text-xs placeholder:text-zinc-600 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-400">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-500" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-white text-xs placeholder:text-zinc-600 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || isGoogleLoading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#2563EB] hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-xs flex items-center justify-center gap-2 transition-colors mt-2"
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

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-zinc-500 px-1">
            <Link href="/terms" className="text-zinc-400 hover:text-white transition-colors">
              Terms
            </Link>
            <span className="text-zinc-700">·</span>
            <Link href="/privacy" className="text-zinc-400 hover:text-white transition-colors">
              Privacy
            </Link>
            <span className="text-zinc-700">·</span>
            <Link href="/refund-policy" className="text-zinc-400 hover:text-white transition-colors">
              Refund Policy
            </Link>
            <span className="text-zinc-700">·</span>
            <Link href="/contact" className="text-zinc-400 hover:text-white transition-colors">
              Contact
            </Link>
            <span className="text-zinc-700">·</span>
            <Link href="/security" className="text-zinc-400 hover:text-white transition-colors">
              Security
            </Link>
          </div>
        </div>
      </div>

      {/* Right Product Showcase Panel (~60%) */}
      <div className="hidden lg:flex lg:col-span-7 border-l border-white/[0.08] bg-[#0B0B0E] relative overflow-hidden flex-col justify-between p-10 xl:p-14 min-w-0">
        {/* Subtle hairline architectural grid faded into #0B0B0E */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
            maskImage: 'radial-gradient(ellipse 75% 70% at 55% 45%, #000 35%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 75% 70% at 55% 45%, #000 35%, transparent 100%)',
          }}
        />

        <div className="relative z-10 max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#101013] border border-white/[0.08] text-[10px] font-mono tracking-wider uppercase text-zinc-400">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
            <span>SALES POD • MULTI-TENANT OUTREACH ENGINE</span>
          </div>

          <h2 className="text-2xl xl:text-[32px] font-semibold tracking-tight text-white leading-[1.2]">
            Predictable outbound pipeline without mailbox chaos.
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed max-w-xl">
            Multi-inbox outbound engine, AI-triaged Unibox, and pipeline CRM—built for Email today,
            architected for WhatsApp and Voice AI next.
          </p>
        </div>

        {/* Centerpiece Miniature ScalePods Workspace Frame */}
        <div className="relative z-10 my-8 rounded-xl border border-white/[0.08] bg-[#101013] shadow-2xl overflow-hidden max-w-2xl w-full">
          {/* Status Top Bar */}
          <div className="px-4 py-2.5 bg-[#16161A] border-b border-white/[0.08] flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2 font-medium text-zinc-200">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="tabular-nums">3 Inboxes Connected • 99.4% Deliverability</span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-400">
              <span className="px-1.5 py-0.5 rounded bg-[#101013] border border-white/[0.06]">EU/US/IST Windows</span>
            </div>
          </div>

          {/* 2-Column Workspace Preview */}
          <div className="p-4 grid grid-cols-12 gap-3.5">
            {/* Left: Unibox AI Copilot Thread Card */}
            <div className="col-span-7 rounded-lg bg-[#09090B] border border-white/[0.08] p-3.5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-md bg-[#16161A] border border-white/[0.08] flex items-center justify-center shrink-0">
                    <Inbox className="w-3.5 h-3.5 text-zinc-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">Ananya Rao • Acme Logistics</div>
                    <div className="text-[10px] text-zinc-500 truncate">Re: Screening backlog workflow</div>
                  </div>
                </div>
                <span className="shrink-0 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 tabular-nums">
                  Interested · 96%
                </span>
              </div>

              <div className="rounded-md bg-[#101013] border border-white/[0.06] p-2.5 text-[11px] text-zinc-300 leading-relaxed">
                &ldquo;This matches what our recruiting team is struggling with this quarter. Can you share a
                15-minute slot on Thursday?&rdquo;
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-mono text-zinc-500">AI Copilot Draft Ready</span>
                <span className="px-2.5 py-1 rounded bg-[#2563EB] text-[10px] font-medium text-white">
                  Insert Reply
                </span>
              </div>
            </div>

            {/* Right: Pipeline & Fleet Telemetry Strip */}
            <div className="col-span-5 space-y-2.5 min-w-0">
              <div className="rounded-lg bg-[#09090B] border border-white/[0.08] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Open Pipeline</span>
                  <TrendingUp className="w-3.5 h-3.5 text-[#2563EB]" />
                </div>
                <div className="text-lg font-semibold text-white font-mono tabular-nums">$48,600</div>
                <div className="flex items-center justify-between text-[10px] text-zinc-500 tabular-nums">
                  <span>Reply Rate: <strong className="text-emerald-400">8.4%</strong></span>
                  <span>Booked: <strong className="text-white">14</strong></span>
                </div>
              </div>

              <div className="rounded-lg bg-[#09090B] border border-white/[0.08] p-3 space-y-2">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">Fleet Authentication</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {['SPF', 'DKIM', 'DMARC'].map((rec) => (
                    <span
                      key={rec}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/40 border border-emerald-500/25 text-[10px] font-mono text-emerald-300"
                    >
                      <Check className="w-2.5 h-2.5" />
                      {rec}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Architectural Proof Strip */}
        <div className="relative z-10 max-w-2xl border-t border-white/[0.06] pt-5 grid grid-cols-3 gap-5">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-white">
              <LockKeyhole className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <span className="truncate">AES-256-GCM Credentials</span>
            </div>
            <p className="text-[11px] text-zinc-500 leading-snug">
              Encrypted mailbox secrets at rest
            </p>
          </div>

          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-white">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <span className="truncate">Tenant-Scoped RLS</span>
            </div>
            <p className="text-[11px] text-zinc-500 leading-snug">
              Strict workspace isolation &amp; host-only sessions
            </p>
          </div>

          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Layers className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <span className="truncate">Omnichannel Ready</span>
            </div>
            <p className="text-[11px] text-zinc-500 leading-snug">
              Email fleet live; WhatsApp &amp; Voice modules next
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
