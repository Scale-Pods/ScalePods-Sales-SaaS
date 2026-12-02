'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  Check,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  Calendar,
  ShieldCheck,
  X,
} from 'lucide-react';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

interface BillingPlan {
  slug: 'free' | 'basic_monthly' | 'pro_monthly' | 'enterprise_monthly';
  name: string;
  priceInr: number;
  priceLabel: string;
  maxInboxes: number;
  maxActiveLeads: number;
  maxMonthlyEmails: number;
  highlights: string[];
}

interface EntitlementsData {
  plan: BillingPlan;
  effective_plan: BillingPlan;
  subscription: {
    plan_slug: string;
    subscription_status: string;
    current_period_end: string | null;
    cancel_at_cycle_end: boolean;
    last_payment_error: string | null;
  };
  is_grace_period: boolean;
  is_halted: boolean;
  usage: {
    inboxes_used: number;
    inboxes_max: number;
    active_leads_used: number;
    active_leads_max: number;
    monthly_emails_used: number;
    monthly_emails_max: number;
  };
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function UsageBar({ label, used, max }: { label: string; used: number; max: number }) {
  const isUnlimited = max === -1;
  const pct = isUnlimited || max <= 0 ? 0 : Math.min(100, Math.round((used / max) * 100));
  const barColor = pct >= 90 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-blue-500';
  return (
    <div className="p-3.5 rounded-xl bg-[#101013] border border-white/[0.08] space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono font-semibold text-white tabular-nums">
          {used.toLocaleString()} / {isUnlimited ? '∞' : max.toLocaleString()}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${isUnlimited ? 15 : pct}%` }} />
      </div>
    </div>
  );
}

export function SupabaseBillingView() {
  const [entitlements, setEntitlements] = useState<EntitlementsData | null>(null);
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  const fetchEntitlements = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/billing/entitlements');
      const data = await res.json();
      if (data.success) {
        setEntitlements(data.entitlements);
        setPlans(data.plans || []);
        setIsOwner(Boolean(data.is_owner));
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEntitlements();
    loadRazorpayCheckoutScript();
  }, [fetchEntitlements]);

  const handleSubscribe = async (planSlug: string) => {
    setBusyPlan(planSlug);
    try {
      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        showToast('error', 'Unable to load Razorpay Checkout script.');
        return;
      }

      const res = await fetch('/api/razorpay/create-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_slug: planSlug }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast('error', data.error || 'Failed to initiate subscription');
        return;
      }

      const rzp = new window.Razorpay({
        key: data.key_id,
        subscription_id: data.subscription_id,
        name: 'ScalePods Sales SaaS',
        description: `Subscription: ${planSlug.replace('_monthly', '').toUpperCase()}`,
        theme: { color: '#2563EB' },
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch('/api/razorpay/verify-subscription', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (verifyRes.ok && verifyData.success) {
              showToast('success', `Plan activated (${verifyData.subscription_status}).`);
              fetchEntitlements();
            } else {
              showToast('error', verifyData.error || 'Subscription verification failed');
            }
          } catch {
            showToast('error', 'Network error verifying subscription');
          }
        },
      });
      rzp.open();
    } catch {
      showToast('error', 'Failed to start Razorpay checkout');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleCancelSubscription = async () => {
    setCancelling(true);
    try {
      const res = await fetch('/api/razorpay/cancel-subscription', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', 'Subscription set to cancel at end of current billing cycle.');
        fetchEntitlements();
      } else {
        showToast('error', data.error || 'Failed to cancel subscription');
      }
    } catch {
      showToast('error', 'Network error cancelling subscription');
    } finally {
      setCancelling(false);
    }
  };

  if (loading && !entitlements) {
    return (
      <div className="p-10 rounded-xl bg-[#101013] border border-white/[0.08] text-center text-xs text-zinc-400">
        Loading workspace billing & entitlements...
      </div>
    );
  }

  const sub = entitlements?.subscription;
  const subStatus = sub?.subscription_status || 'free';
  const showPaymentBanner = subStatus === 'pending' || subStatus === 'halted';

  return (
    <div className="space-y-6 max-w-5xl">
      {toast && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
            toast.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
          }`}
        >
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showPaymentBanner && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-amber-200">
              Payment failed — please update your payment method
            </div>
            <p className="text-amber-300/90">
              {subStatus === 'halted'
                ? 'Your subscription has been halted after retry attempts failed. Outbound sending is paused until you re-subscribe.'
                : sub?.last_payment_error ||
                  'Your renewal payment is pending retry. Paid features remain active during the grace period.'}
            </p>
          </div>
        </div>
      )}

      {/* Current Plan Summary */}
      <div className="p-5 rounded-xl bg-[#101013] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-blue-400" />
            <span className="text-sm font-semibold text-white">
              Current Plan: {entitlements?.effective_plan.name || 'Free'}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-blue-950/50 text-blue-300 border border-blue-500/30">
              {subStatus}
            </span>
          </div>
          {sub?.current_period_end && (
            <div className="text-xs text-zinc-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>
                {sub.cancel_at_cycle_end ? 'Cancels on' : 'Renews on'}{' '}
                {new Date(sub.current_period_end).toLocaleDateString()}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchEntitlements}
            className="px-3 py-1.5 rounded-lg bg-[#18181c] border border-white/[0.1] text-xs text-zinc-300 inline-flex items-center gap-1.5 hover:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          {isOwner &&
            sub?.plan_slug !== 'free' &&
            ['active', 'authenticated', 'pending'].includes(subStatus) &&
            !sub?.cancel_at_cycle_end && (
              <button
                type="button"
                onClick={handleCancelSubscription}
                disabled={cancelling}
                className="px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 hover:bg-rose-950/50 text-xs text-rose-300 disabled:opacity-50"
              >
                {cancelling ? 'Cancelling...' : 'Cancel Subscription'}
              </button>
            )}
        </div>
      </div>

      {/* Usage Meters */}
      {entitlements && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <UsageBar
            label="Connected Inboxes"
            used={entitlements.usage.inboxes_used}
            max={entitlements.usage.inboxes_max}
          />
          <UsageBar
            label="Active Leads"
            used={entitlements.usage.active_leads_used}
            max={entitlements.usage.active_leads_max}
          />
          <UsageBar
            label="Monthly Emails"
            used={entitlements.usage.monthly_emails_used}
            max={entitlements.usage.monthly_emails_max}
          />
        </div>
      )}

      {/* Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {plans.map((plan) => {
          const isCurrent = entitlements?.effective_plan.slug === plan.slug;
          const isPaid = plan.slug !== 'free';
          return (
            <div
              key={plan.slug}
              className={`p-5 rounded-xl border flex flex-col justify-between gap-4 ${
                isCurrent
                  ? 'bg-blue-950/20 border-blue-500/40'
                  : 'bg-[#101013] border-white/[0.08]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">{plan.name}</span>
                  {isCurrent && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-600/20 text-blue-300 border border-blue-500/30">
                      Current
                    </span>
                  )}
                </div>
                <div className="text-2xl font-bold text-white">{plan.priceLabel}</div>
                <ul className="space-y-1.5 text-xs text-zinc-300">
                  {plan.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {isPaid ? (
                <button
                  type="button"
                  disabled={isCurrent || busyPlan === plan.slug}
                  onClick={() => handleSubscribe(plan.slug)}
                  className={`w-full py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    isCurrent
                      ? 'bg-white/[0.06] text-zinc-400 cursor-default'
                      : 'bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {isCurrent
                      ? 'Active Plan'
                      : busyPlan === plan.slug
                      ? 'Opening Checkout...'
                      : 'Upgrade / Subscribe'}
                  </span>
                </button>
              ) : (
                <div className="py-2 text-center text-[11px] text-zinc-500 inline-flex items-center justify-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Default starter tier</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
