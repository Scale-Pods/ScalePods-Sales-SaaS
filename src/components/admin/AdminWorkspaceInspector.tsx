'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Eye,
  History,
  Inbox,
  Loader2,
  Mail,
  Send,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { InfoHoverCard } from '@/components/ui/InfoHoverCard';
import type {
  ChannelDiagnosticAccount,
  ChannelErrorEvent,
  ChannelQuotaSummary,
} from '@/lib/admin/channelAdapter';

type InspectorTab = 'dispatch' | 'inboxes' | 'billing' | 'history' | 'leads';

interface InspectorPayload {
  workspace: {
    id: string;
    name: string;
    owner_id: string;
    owner_email: string;
    owner_name: string;
    member_count: number;
    physical_address: string | null;
    created_at: string;
  };
  billing: {
    subscription: Record<string, any> | null;
    profile: Record<string, any> | null;
    quotas: Record<string, any> | null;
    invoices: Array<Record<string, any>>;
    webhook_events: Array<Record<string, any>>;
  };
  dispatch: {
    campaigns: Array<Record<string, any>>;
    send_attempts: Array<Record<string, any>>;
    job_events: Array<Record<string, any>>;
  };
  channels: {
    email: {
      accounts: ChannelDiagnosticAccount[];
      recent_errors: ChannelErrorEvent[];
      quota: ChannelQuotaSummary;
    };
  };
  config_history: Array<Record<string, any>>;
  leads: Array<{
    id: string;
    email: string;
    first_name: string | null;
    last_name: string | null;
    company: string | null;
    job_title: string | null;
    verification_status: string;
    created_at: string;
    pii_masked: boolean;
  }>;
}

function formatTs(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function AdminWorkspaceInspector({ workspaceId }: { workspaceId: string }) {
  const [tab, setTab] = useState<InspectorTab>('dispatch');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<InspectorPayload | null>(null);
  const [expandedJsonIds, setExpandedJsonIds] = useState<Set<string>>(new Set());
  const [revealingPii, setRevealingPii] = useState(false);
  const [piiRevealedAt, setPiiRevealedAt] = useState<string | null>(null);
  const [ticketInput, setTicketInput] = useState('');

  const loadWorkspace = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/admin/workspaces/${encodeURIComponent(workspaceId)}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Failed to inspect workspace (${res.status})`);
      }
      setData(json);
    } catch (err: any) {
      setError(err?.message || 'Failed to inspect workspace');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const toggleExpanded = (key: string) => {
    setExpandedJsonIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleRevealPii = async () => {
    try {
      setRevealingPii(true);
      setError(null);
      const res = await fetch(
        `/api/admin/workspaces/${encodeURIComponent(workspaceId)}/reveal-pii`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticketId: ticketInput.trim() || undefined,
            reason: 'Support lead diagnostic inspection',
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to reveal PII');
      }
      setData((prev) => (prev ? { ...prev, leads: json.leads || prev.leads } : prev));
      setPiiRevealedAt(json.revealed_at || new Date().toISOString());
    } catch (err: any) {
      setError(err?.message || 'Failed to reveal PII');
    } finally {
      setRevealingPii(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-zinc-400 text-xs gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading workspace diagnostics...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Overview
        </Link>
        <div className="bg-red-500/10 border border-red-500/20 text-red-300 text-xs rounded-lg p-4">
          {error || 'Workspace diagnostics unavailable'}
        </div>
      </div>
    );
  }

  const ws = data.workspace;
  const sub = data.billing.subscription;
  const profile = data.billing.profile;

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'dispatch', label: 'Dispatch & Queue', icon: Send },
    { id: 'inboxes', label: 'Inboxes & OAuth', icon: Inbox },
    { id: 'billing', label: 'Billing & Webhooks', icon: CreditCard },
    { id: 'history', label: 'Config History', icon: History },
    { id: 'leads', label: 'Leads (PII Masked)', icon: Users },
  ];

  return (
    <div className="space-y-6 min-w-0">
      <div className="space-y-3 min-w-0">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Overview
        </Link>

        <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <h1 className="text-lg font-semibold text-zinc-100 truncate">{ws.name}</h1>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#2563EB]/15 text-blue-300 border border-blue-500/30">
                {sub?.plan_slug || 'free'} · {sub?.subscription_status || 'free'}
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#16161A] text-zinc-300 border border-white/[0.08]">
                {profile?.billing_country || 'IN'}
              </span>
            </div>
            <div className="text-xs text-zinc-400 font-mono truncate">{ws.id}</div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs shrink-0">
            <div className="min-w-0">
              <div className="text-[11px] text-zinc-500">Owner</div>
              <div className="text-zinc-200 truncate">{ws.owner_email || '—'}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-zinc-500">Members</div>
              <div className="text-zinc-200 tabular-nums">{ws.member_count}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-zinc-500">Created</div>
              <div className="text-zinc-200 tabular-nums">{formatTs(ws.created_at)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 border-b border-white/[0.08] overflow-x-auto pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#2563EB] text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#16161A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Dispatch & Queue */}
      {tab === 'dispatch' && (
        <div className="space-y-5 min-w-0">
          <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-3 min-w-0">
            <h2 className="text-xs font-semibold text-zinc-200">
              Campaigns ({data.dispatch.campaigns.length})
            </h2>
            <div className="w-full max-w-full overflow-x-auto border border-white/[0.08] rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#16161A] border-b border-white/[0.08] text-[11px] text-zinc-400">
                    <th className="py-2 px-3">Campaign</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Timezone & Window</th>
                    <th className="py-2 px-3">Bounce Kill</th>
                    <th className="py-2 px-3">Pause Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.dispatch.campaigns.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-zinc-500">
                        No campaigns in this workspace.
                      </td>
                    </tr>
                  ) : (
                    data.dispatch.campaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2 px-3 max-w-[220px]">
                          <div className="text-zinc-100 font-medium truncate">{c.name}</div>
                          <div className="text-[11px] font-mono text-zinc-500 truncate">{c.id}</div>
                        </td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">{c.status}</td>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap text-zinc-300">
                          {c.timezone} · {c.send_window_start}-{c.send_window_end}
                        </td>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                          {c.auto_pause_bounce_rate}%
                        </td>
                        <td className="py-2 px-3 text-amber-300 max-w-[260px] truncate">
                          {c.pause_reason || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-3 min-w-0">
            <h2 className="text-xs font-semibold text-zinc-200">
              Recent Send Attempts ({data.dispatch.send_attempts.length})
            </h2>
            <div className="w-full max-w-full overflow-x-auto border border-white/[0.08] rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#16161A] border-b border-white/[0.08] text-[11px] text-zinc-400">
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Provider Code</th>
                    <th className="py-2 px-3">Latency</th>
                    <th className="py-2 px-3">Correlation ID</th>
                    <th className="py-2 px-3">Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.dispatch.send_attempts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-zinc-500">
                        No send_attempts recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.dispatch.send_attempts.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap text-zinc-400">
                          {formatTs(a.created_at)}
                        </td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">{a.status}</td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap text-zinc-300">
                          {a.provider_code || '—'}
                        </td>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                          {a.latency_ms != null ? `${a.latency_ms}ms` : '—'}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-zinc-500 max-w-[160px] truncate">
                          {a.correlation_id || '—'}
                        </td>
                        <td className="py-2 px-3 text-red-300 max-w-[260px] truncate">
                          {a.error_message || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-3 min-w-0">
            <h2 className="text-xs font-semibold text-zinc-200">
              Job Events ({data.dispatch.job_events.length})
            </h2>
            <div className="w-full max-w-full overflow-x-auto border border-white/[0.08] rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#16161A] border-b border-white/[0.08] text-[11px] text-zinc-400">
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3">Queue</th>
                    <th className="py-2 px-3">State</th>
                    <th className="py-2 px-3">Worker</th>
                    <th className="py-2 px-3">Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.dispatch.job_events.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-zinc-500">
                        No job_events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.dispatch.job_events.map((j) => (
                      <tr key={j.id}>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap text-zinc-400">
                          {formatTs(j.created_at)}
                        </td>
                        <td className="py-2 px-3 font-mono">{j.queue}</td>
                        <td className="py-2 px-3 font-mono">{j.state}</td>
                        <td className="py-2 px-3 font-mono text-zinc-400">{j.worker_id || '—'}</td>
                        <td className="py-2 px-3 text-red-300 max-w-[280px] truncate">
                          {j.error_message || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Inboxes & OAuth */}
      {tab === 'inboxes' && (
        <div className="space-y-5 min-w-0">
          <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="w-4 h-4 text-zinc-400 shrink-0" />
                <h2 className="text-xs font-semibold text-zinc-200 truncate">
                  Email Channel Diagnostics ({data.channels.email.accounts.length})
                </h2>
                <InfoHoverCard
                  title="Zero-Secret Inspection"
                  description="Rendered via EmailChannelAdapter using safe metadata columns only. Encrypted SMTP/OAuth vaults are never decrypted."
                />
              </div>
              <div className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                Quota: {data.channels.email.quota.accountsUsed}/{data.channels.email.quota.accountsLimit} inboxes ·{' '}
                {data.channels.email.quota.monthlyUsed}/{data.channels.email.quota.monthlyLimit} mo
              </div>
            </div>

            <div className="space-y-3">
              {data.channels.email.accounts.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500 border border-white/[0.08] rounded-lg">
                  No email accounts connected.
                </div>
              ) : (
                data.channels.email.accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="bg-[#16161A] border border-white/[0.08] rounded-lg p-4 space-y-3 min-w-0"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100 truncate">
                          {acc.address}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400 truncate">
                          {acc.provider} · ESP: {acc.espType || 'unknown'} · Daily:{' '}
                          <span className="tabular-nums">
                            {acc.emailsSentToday}/{acc.dailySendLimit}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-mono px-2 py-0.5 rounded border self-start sm:self-auto shrink-0 ${
                          acc.connectionStatus === 'connected' && acc.isActive
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                        }`}
                      >
                        {acc.connectionStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                      <div>
                        <span className="text-zinc-500">Token Expiry: </span>
                        <span className="text-zinc-200 tabular-nums">
                          {formatTs(acc.tokenExpiresAt)}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Last Sync: </span>
                        <span className="text-zinc-200 tabular-nums">
                          {formatTs(acc.lastSyncedAt)}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">DNS (SPF/DKIM/DMARC): </span>
                        <span className="text-zinc-200 font-mono">
                          {acc.dnsHealth
                            ? `${(acc.dnsHealth as any).spf?.valid ? 'SPF✓' : 'SPF✕'} / ${
                                (acc.dnsHealth as any).dkim?.valid ? 'DKIM✓' : 'DKIM✕'
                              } / ${(acc.dnsHealth as any).dmarc?.valid ? 'DMARC✓' : 'DMARC✕'}`
                            : 'Not checked'}
                        </span>
                      </div>
                    </div>

                    {acc.grantedScopes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {acc.grantedScopes.map((scope) => (
                          <span
                            key={scope}
                            className="text-[10px] font-mono bg-[#101013] border border-white/[0.08] text-zinc-300 px-2 py-0.5 rounded"
                          >
                            {scope.replace('https://www.googleapis.com/auth/', '')}
                          </span>
                        ))}
                      </div>
                    )}

                    {(acc.pauseReason || acc.lastError) && (
                      <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded px-3 py-2">
                        {acc.pauseReason || acc.lastError}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-3 min-w-0">
            <h2 className="text-xs font-semibold text-zinc-200">
              Connection Events ({data.channels.email.recent_errors.length})
            </h2>
            <div className="w-full max-w-full overflow-x-auto border border-white/[0.08] rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#16161A] border-b border-white/[0.08] text-[11px] text-zinc-400">
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3">Event Type</th>
                    <th className="py-2 px-3">Code</th>
                    <th className="py-2 px-3">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.channels.email.recent_errors.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-zinc-500">
                        No connection errors recorded.
                      </td>
                    </tr>
                  ) : (
                    data.channels.email.recent_errors.map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap text-zinc-400">
                          {formatTs(ev.createdAt)}
                        </td>
                        <td className="py-2 px-3 font-mono">{ev.eventType}</td>
                        <td className="py-2 px-3 font-mono text-zinc-300">{ev.errorCode || '—'}</td>
                        <td className="py-2 px-3 text-red-300 max-w-[360px] truncate">
                          {ev.errorMessage || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Billing & Webhooks */}
      {tab === 'billing' && (
        <div className="space-y-5 min-w-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-2 text-xs min-w-0">
              <h2 className="font-semibold text-zinc-200">Subscription State</h2>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <span className="text-zinc-500">Plan:</span>
                <span className="font-mono text-zinc-200">{sub?.plan_slug || 'free'}</span>
                <span className="text-zinc-500">Status:</span>
                <span className="font-mono text-zinc-200">{sub?.subscription_status || 'free'}</span>
                <span className="text-zinc-500">Razorpay Sub ID:</span>
                <span className="font-mono text-zinc-300 truncate">
                  {sub?.razorpay_subscription_id || '—'}
                </span>
                <span className="text-zinc-500">Payment Method:</span>
                <span className="text-zinc-300 truncate">
                  {sub?.payment_method_label || sub?.payment_method_type || '—'}
                </span>
                <span className="text-zinc-500">Period End:</span>
                <span className="tabular-nums text-zinc-300">{formatTs(sub?.current_period_end)}</span>
              </div>
            </div>

            <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-2 text-xs min-w-0">
              <h2 className="font-semibold text-zinc-200">Billing Profile</h2>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <span className="text-zinc-500">Legal Name:</span>
                <span className="text-zinc-200 truncate">{profile?.legal_name || '—'}</span>
                <span className="text-zinc-500">Country:</span>
                <span className="font-mono text-zinc-200">{profile?.billing_country || 'IN'}</span>
                <span className="text-zinc-500">GSTIN:</span>
                <span className="font-mono text-zinc-300">{profile?.gstin || '—'}</span>
                <span className="text-zinc-500">Credit Balance:</span>
                <span className="tabular-nums text-zinc-200">
                  ₹{((Number(profile?.credit_balance_paise || 0)) / 100).toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-3 min-w-0">
            <h2 className="text-xs font-semibold text-zinc-200">
              Razorpay Webhook Events ({data.billing.webhook_events.length})
            </h2>
            <div className="space-y-2">
              {data.billing.webhook_events.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500 border border-white/[0.08] rounded-lg">
                  No billing webhook events logged for this workspace.
                </div>
              ) : (
                data.billing.webhook_events.map((ev) => {
                  const key = `wh_${ev.id}`;
                  const open = expandedJsonIds.has(key);
                  return (
                    <div
                      key={ev.id}
                      className="bg-[#16161A] border border-white/[0.08] rounded-lg overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleExpanded(key)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-xs hover:bg-white/[0.02]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {open ? (
                            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          )}
                          <span className="font-mono text-zinc-100 truncate">{ev.event_type}</span>
                          <span className="text-[11px] font-mono text-zinc-500 truncate">
                            {ev.razorpay_event_id}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                              ev.signature_valid
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                : 'bg-red-500/10 text-red-300 border-red-500/20'
                            }`}
                          >
                            {ev.signature_valid ? 'SIG OK' : 'INVALID SIG'}
                          </span>
                          <span className="text-[11px] text-zinc-400 tabular-nums">
                            {formatTs(ev.created_at)}
                          </span>
                        </div>
                      </button>
                      {ev.error_message && (
                        <div className="px-3.5 py-1.5 bg-red-500/10 border-t border-red-500/20 text-[11px] text-red-300">
                          {ev.error_message}
                        </div>
                      )}
                      {open && (
                        <pre className="p-3 bg-[#09090B] border-t border-white/[0.08] text-[11px] font-mono text-zinc-300 overflow-x-auto">
                          {JSON.stringify(ev.raw_payload, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Config History */}
      {tab === 'history' && (
        <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-3 min-w-0">
          <h2 className="text-xs font-semibold text-zinc-200">
            Config History ({data.config_history.length})
          </h2>
          {data.config_history.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500 border border-white/[0.08] rounded-lg">
              No configuration mutations recorded yet.
            </div>
          ) : (
            <div className="space-y-2">
              {data.config_history.map((ch) => {
                const key = `ch_${ch.id}`;
                const open = expandedJsonIds.has(key);
                return (
                  <div
                    key={ch.id}
                    className="bg-[#16161A] border border-white/[0.08] rounded-lg overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleExpanded(key)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-xs hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {open ? (
                          <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        )}
                        <span className="font-mono text-zinc-100">{ch.table_name}</span>
                        <span className="text-[11px] font-mono text-zinc-500 truncate">
                          {ch.record_id}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                        {formatTs(ch.created_at)}
                      </span>
                    </button>
                    {open && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 p-3 bg-[#09090B] border-t border-white/[0.08]">
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono uppercase text-zinc-500 mb-1">
                            Before (old_data)
                          </div>
                          <pre className="text-[11px] font-mono text-zinc-300 overflow-x-auto">
                            {JSON.stringify(ch.old_data, null, 2)}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono uppercase text-zinc-500 mb-1">
                            After (new_data)
                          </div>
                          <pre className="text-[11px] font-mono text-zinc-300 overflow-x-auto">
                            {JSON.stringify(ch.new_data, null, 2)}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 5: Leads (PII Masked) */}
      {tab === 'leads' && (
        <div className="bg-[#101013] border border-white/[0.08] rounded-xl p-4 space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <h2 className="text-xs font-semibold text-zinc-200 truncate">
                Workspace Leads ({data.leads.length})
              </h2>
              <p className="text-[11px] text-zinc-500 truncate">
                Emails and last names are masked by default; revealing PII logs an audited event.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={ticketInput}
                onChange={(e) => setTicketInput(e.target.value)}
                placeholder="Ticket ID (optional)"
                className="w-36 bg-[#16161A] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none"
              />
              <button
                type="button"
                onClick={handleRevealPii}
                disabled={revealingPii}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white transition-colors"
              >
                {revealingPii ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                Reveal PII
              </button>
            </div>
          </div>

          {piiRevealedAt && (
            <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span className="tabular-nums">
                PII revealed at {formatTs(piiRevealedAt)} — audited as workspace.reveal_pii.
              </span>
            </div>
          )}

          <div className="w-full max-w-full overflow-x-auto border border-white/[0.08] rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#16161A] border-b border-white/[0.08] text-[11px] text-zinc-400">
                  <th className="py-2 px-3">Email</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Company</th>
                  <th className="py-2 px-3">Role / Title</th>
                  <th className="py-2 px-3">Verification</th>
                  <th className="py-2 px-3">Added</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {data.leads.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-zinc-500">
                      No leads found in this workspace.
                    </td>
                  </tr>
                ) : (
                  data.leads.map((lead) => (
                    <tr key={lead.id}>
                      <td className="py-2 px-3 font-mono text-zinc-200">{lead.email}</td>
                      <td className="py-2 px-3 text-zinc-300">
                        {[lead.first_name, lead.last_name].filter(Boolean).join(' ') || '—'}
                      </td>
                      <td className="py-2 px-3 text-zinc-400">{lead.company || '—'}</td>
                      <td className="py-2 px-3 text-zinc-400">{lead.job_title || '—'}</td>
                      <td className="py-2 px-3 font-mono">
                        {lead.verification_status === 'valid' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            valid
                          </span>
                        ) : (
                          lead.verification_status
                        )}
                      </td>
                      <td className="py-2 px-3 text-zinc-400 tabular-nums whitespace-nowrap">
                        {formatTs(lead.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
