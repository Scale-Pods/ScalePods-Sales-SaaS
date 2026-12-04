'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { SecurityAuditLog } from '@/components/ActivityLog';
import type { VerificationJobRecord } from '@/components/VerificationResultsModal';
import { DraggableAiLauncher } from '@/components/DraggableAiLauncher';
import type { ActiveCampaignSummary } from '@/lib/ai-ops-agent';
import type { SettingsSection } from '@/components/SupabaseSettingsHub';
import {
  ScalePodsSignalRadar,
  ScalePodsCheckDraw,
  ScalePodsVerificationSweep,
} from '@/components/ui/animations';
import {
  TabErrorBoundary,
  KpiRowSkeleton,
  TableSkeleton,
  SplitPaneSkeleton,
  CardGridSkeleton,
} from '@/components/ui';
import { cachedFetchJson } from '@/lib/client-cache';

const DynamicSkeleton = () => (
  <div className="space-y-4">
    <KpiRowSkeleton count={4} />
    <TableSkeleton rows={5} cols={4} />
  </div>
);

const DynamicSplitSkeleton = () => <SplitPaneSkeleton />;
const DynamicCardsSkeleton = () => (
  <div className="space-y-4">
    <KpiRowSkeleton count={4} />
    <CardGridSkeleton cards={4} />
  </div>
);

const SupabaseEmailAccountsView = dynamic(
  () => import('@/components/SupabaseEmailAccountsView').then((m) => m.SupabaseEmailAccountsView),
  { ssr: false, loading: DynamicSkeleton }
);
const SupabaseCampaignsView = dynamic(
  () => import('@/components/SupabaseCampaignsView').then((m) => m.SupabaseCampaignsView),
  { ssr: false, loading: DynamicSkeleton }
);
const SupabaseUniboxView = dynamic(
  () => import('@/components/SupabaseUniboxView').then((m) => m.SupabaseUniboxView),
  { ssr: false, loading: DynamicSplitSkeleton }
);
const SupabaseCrmView = dynamic(
  () => import('@/components/SupabaseCrmView').then((m) => m.SupabaseCrmView),
  { ssr: false, loading: DynamicCardsSkeleton }
);
const SupabaseAiSettingsView = dynamic(
  () => import('@/components/SupabaseAiSettingsView'),
  { ssr: false, loading: DynamicSkeleton }
);
const SupabaseLeadsCrmView = dynamic(
  () => import('@/components/SupabaseLeadsCrmView').then((m) => m.SupabaseLeadsCrmView),
  { ssr: false, loading: DynamicSkeleton }
);
const AccountSecurityModal = dynamic(
  () => import('@/components/AccountSecurityModal').then((m) => m.AccountSecurityModal),
  { ssr: false }
);

const SupabaseReportsView = dynamic(
  () => import('@/components/SupabaseReportsView').then((m) => m.SupabaseReportsView),
  { ssr: false, loading: DynamicSkeleton }
);
const SupabaseAgentsView = dynamic(
  () => import('@/components/SupabaseAgentsView').then((m) => m.SupabaseAgentsView),
  { ssr: false, loading: DynamicSkeleton }
);
const SupabaseSettingsHub = dynamic(
  () => import('@/components/SupabaseSettingsHub').then((m) => m.SupabaseSettingsHub),
  { ssr: false, loading: DynamicSkeleton }
);
const ScalePodsAiDrawer = dynamic(
  () => import('@/components/ScalePodsAiDrawer').then((m) => m.ScalePodsAiDrawer),
  { ssr: false }
);
const VerificationResultsModal = dynamic(
  () => import('@/components/VerificationResultsModal').then((m) => m.VerificationResultsModal),
  { ssr: false }
);
const SupportTicketDrawer = dynamic(
  () => import('@/components/SupportTicketDrawer').then((m) => m.SupportTicketDrawer),
  { ssr: false }
);
import { Popover, PopoverTrigger, PopoverContent, Select, InfoTooltip } from '@/components/ui';
import type { WorkspaceRole, WorkspaceSummary } from '@/lib/workspace';
import { ConnectedAccount, OutreachLog } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { getUrlParam, setUrlParams } from '@/lib/url-state';
import {
  Inbox,
  Send,
  Mail,
  Activity,
  History,
  CheckCircle2,
  AlertCircle,
  X,
  Zap,
  Ban,
  Webhook as WebhookIcon,
  Sparkles,
  LogOut,
  Building2,
  User,
  Shield,
  BarChart3,
  Users,
  Menu,
  Bot,
  Settings,
  HelpCircle,
  Pin,
  PinOff,
  Bell,
  Coins,
  ShieldCheck,
  Loader2,
  Briefcase,
  LifeBuoy,
} from 'lucide-react';

type TabView =
  | 'fleet'
  | 'campaigns'
  | 'leads'
  | 'unibox'
  | 'crm'
  | 'reports'
  | 'agents'
  | 'ai-settings'
  | 'settings';

const SETTINGS_TAB_MAP: Record<string, SettingsSection> = {
  profile: 'profile',
  notifications: 'notifications',
  team: 'team',
  blocklist: 'blocklist',
  webhooks: 'webhooks',
  health: 'health',
  activity: 'activity',
  audit: 'activity',
  billing: 'billing',
  settings: 'profile',
};

const CORE_TABS: TabView[] = [
  'fleet',
  'campaigns',
  'leads',
  'unibox',
  'crm',
  'reports',
  'agents',
  'ai-settings',
  'settings',
];

const VALID_SETTINGS_SECTIONS: SettingsSection[] = [
  'profile',
  'billing',
  'notifications',
  'team',
  'blocklist',
  'webhooks',
  'health',
  'activity',
];

function DashboardContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabView>(() => {
    const t = searchParams.get('tab') || getUrlParam('tab');
    if (t && SETTINGS_TAB_MAP[t]) return 'settings';
    if (t && CORE_TABS.includes(t as TabView)) return t as TabView;
    return 'fleet';
  });

  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [logs, setLogs] = useState<OutreachLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [auditTableReady, setAuditTableReady] = useState(true);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  // Detect expired Supabase session (HTTP 401 with error === 'Unauthorized') without discarding unsaved form/modal state
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await origFetch(input, init);
      try {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const isInternalApi =
          urlStr.startsWith('/api/') ||
          urlStr.startsWith(`${window.location.origin}/api/`);
        if (
          res.status === 401 &&
          isInternalApi &&
          !urlStr.includes('/api/email-accounts/connect')
        ) {
          const cloned = res.clone();
          const data = await cloned.json().catch(() => null);
          if (data?.error === 'Unauthorized') {
            setSessionExpired(true);
          }
        }
      } catch {}
      return res;
    };
    return () => {
      window.fetch = origFetch;
    };
  }, []);
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [isSupportDrawerOpen, setIsSupportDrawerOpen] = useState(false);
  const [isAiStreaming, setIsAiStreaming] = useState(false);

  useEffect(() => {
    const onOpenSupport = () => setIsSupportDrawerOpen(true);
    window.addEventListener('scalepods:open-support', onOpenSupport);
    return () => window.removeEventListener('scalepods:open-support', onOpenSupport);
  }, []);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(() => {
    const t = searchParams.get('tab') || getUrlParam('tab');
    if (t && SETTINGS_TAB_MAP[t]) return SETTINGS_TAB_MAP[t];
    const sec = searchParams.get('section') || getUrlParam('section');
    if (sec && VALID_SETTINGS_SECTIONS.includes(sec as SettingsSection)) {
      return sec as SettingsSection;
    }
    return 'profile';
  });

  const navigateToTab = (tab: TabView, section?: SettingsSection) => {
    const nextSection = tab === 'settings' ? section || settingsSection : undefined;
    if (nextSection) setSettingsSection(nextSection);
    setActiveTab(tab);
    setUrlParams(
      {
        tab,
        section: tab === 'settings' ? nextSection || 'profile' : null,
        campaignId: tab === 'campaigns' ? undefined : null,
        ctab: tab === 'campaigns' ? undefined : null,
        thread: tab === 'unibox' ? undefined : null,
        agentId: tab === 'agents' ? undefined : null,
      },
      { history: 'push' }
    );
  };
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [verificationJobs, setVerificationJobs] = useState<VerificationJobRecord[]>([]);
  const [reviewJob, setReviewJob] = useState<VerificationJobRecord | null>(null);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [activeCampaignContext, setActiveCampaignContext] = useState<{
    campaignId: string | null;
    campaignName: string | null;
    campaignStatus: string | null;
    subTab: 'editor' | 'leads' | 'subsequences' | 'settings' | 'analytics' | null;
    stepOrder: number | null;
    campaignSummary?: ActiveCampaignSummary | null;
  }>({
    campaignId: null,
    campaignName: null,
    campaignStatus: null,
    subTab: null,
    stepOrder: null,
    campaignSummary: null,
  });
  const [activeThreadKey, setActiveThreadKey] = useState<string | null>(null);

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(null);
  const [userFullName, setUserFullName] = useState<string>('');
  const [workspaceId, setWorkspaceId] = useState<string>('');
  const [workspaceName, setWorkspaceName] = useState<string>('My Workspace');
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [inboxesCount, setInboxesCount] = useState<number>(0);

  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [isRefreshingLogs, setIsRefreshingLogs] = useState(false);

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Check URL query parameters + browser Back/Forward (popstate) history sync
  useEffect(() => {
    const syncFromUrl = () => {
      const tabParam = getUrlParam('tab') || searchParams.get('tab');
      const secParam = getUrlParam('section') || searchParams.get('section');

      if (tabParam && SETTINGS_TAB_MAP[tabParam]) {
        setSettingsSection(SETTINGS_TAB_MAP[tabParam]);
        setActiveTab('settings');
      } else if (tabParam && CORE_TABS.includes(tabParam as TabView)) {
        setActiveTab(tabParam as TabView);
        if (
          tabParam === 'settings' &&
          secParam &&
          VALID_SETTINGS_SECTIONS.includes(secParam as SettingsSection)
        ) {
          setSettingsSection(secParam as SettingsSection);
        }
      } else if (!tabParam) {
        setActiveTab('fleet');
      }
    };

    syncFromUrl();

    const authStatus = searchParams.get('auth_status');
    const email = searchParams.get('email');
    const errorMsg = searchParams.get('message');

    if (authStatus === 'success' && email) {
      setNotification({
        type: 'success',
        message: `Successfully connected mailbox: ${email}`,
      });
      navigateToTab('fleet');
    } else if (authStatus === 'error') {
      setNotification({
        type: 'error',
        message: `Authentication error: ${errorMsg || 'Failed to authenticate account'}`,
      });
      setUrlParams({ auth_status: null, email: null, message: null });
    }

    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [searchParams]);

  // Load user & workspace profile metadata (including custom avatar)
  const loadProfileMeta = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data: claimsData } = await supabase.auth.getClaims();
      const claims = claimsData?.claims as Record<string, any> | undefined;

      if (claims?.sub) {
        if (typeof claims.email === 'string') {
          setUserEmail(claims.email);
        }
        const userMeta = claims.user_metadata as Record<string, any> | undefined;
        if (typeof userMeta?.avatar_url === 'string') {
          setUserAvatarUrl(userMeta.avatar_url);
        }
        if (typeof userMeta?.full_name === 'string') {
          setUserFullName(userMeta.full_name);
        }
      }

      const [ctxData, profData] = await Promise.all([
        cachedFetchJson('/api/workspace/context', { ttlMs: 30_000 }).catch(() => null),
        cachedFetchJson('/api/profile', { ttlMs: 30_000 }).catch(() => null),
        cachedFetchJson('/api/billing/entitlements', { ttlMs: 30_000 }).catch(() => null),
      ]);
      if (ctxData?.success && ctxData.workspace) {
        setWorkspaceId(ctxData.workspace.id || '');
        if (ctxData.workspace.name) setWorkspaceName(ctxData.workspace.name);
        if (ctxData.workspace_role) setWorkspaceRole(ctxData.workspace_role);
        if (Array.isArray(ctxData.workspaces)) setWorkspaces(ctxData.workspaces);
        if (ctxData.revoked_fallback) {
          setNotification({
            type: 'error',
            message: 'Access to the previous workspace changed; switched to your active workspace.',
          });
        }
      }
      if (profData?.success && profData.profile) {
        if (profData.profile.email) setUserEmail(profData.profile.email);
        setUserAvatarUrl(profData.profile.avatar_url || null);
        setUserFullName(profData.profile.full_name || '');
        if (!ctxData?.success && profData.workspace_role) {
          setWorkspaceRole(profData.workspace_role);
        }
      }
    } catch (err) {
      console.error('Failed to load Supabase auth session:', err);
    }
  }, []);

  const handleSwitchWorkspace = async (nextWorkspaceId: string) => {
    if (!nextWorkspaceId || nextWorkspaceId === workspaceId) return;
    try {
      const res = await fetch('/api/workspace/context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspace_id: nextWorkspaceId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        window.location.reload();
      } else {
        setNotification({ type: 'error', message: data.error || 'Could not switch workspace' });
      }
    } catch {
      setNotification({ type: 'error', message: 'Failed to switch workspace' });
    }
  };

  useEffect(() => {
    loadProfileMeta();
    const onProfileUpdated = () => loadProfileMeta();
    window.addEventListener('scalepods:profile-updated', onProfileUpdated);
    return () => window.removeEventListener('scalepods:profile-updated', onProfileUpdated);
  }, [loadProfileMeta]);

  // Load accounts from Supabase
  const fetchAccounts = useCallback(async () => {
    try {
      setIsLoadingAccounts(true);
      const res = await fetch('/api/email-accounts');
      const data = await res.json();
      if (data.success) {
        if (data.workspace?.name) {
          setWorkspaceName(data.workspace.name);
        }
        setInboxesCount(data.count ?? data.accounts?.length ?? 0);
        if (Array.isArray(data.accounts)) {
          setAccounts(
            data.accounts.map((a: any) => ({
              id: a.id,
              email: a.email,
              name: a.display_name || a.email,
              picture: null,
              status: a.status,
              auth_type: a.provider === 'google_oauth' ? 'oauth' : 'app_password',
              created_at: new Date(a.created_at).getTime(),
              updated_at: new Date(a.updated_at).getTime(),
              last_used_at: a.last_sent_at ? new Date(a.last_sent_at).getTime() : null,
              daily_send_limit: a.daily_send_limit || 30,
              emails_sent_today: a.emails_sent_today || 0,
              last_sent_at: a.last_sent_at ? new Date(a.last_sent_at).getTime() : null,
              quota_reset_at: a.quota_reset_at ? new Date(a.quota_reset_at).getTime() : Date.now(),
              is_active_for_sending: Boolean(a.is_active),
            }))
          );
        }
      }
    } catch (err) {
      console.error('Failed to load accounts:', err);
    } finally {
      setIsLoadingAccounts(false);
    }
  }, []);

  // Load logs only for Owner / Admin (prevents Member 403 noise on mount)
  const fetchLogs = useCallback(async () => {
    if (workspaceRole !== 'owner' && workspaceRole !== 'admin') {
      setLogs([]);
      setAuditLogs([]);
      return;
    }
    try {
      setIsRefreshingLogs(true);
      const res = await fetch('/api/logs');
      const data = await res.json();
      if (data.success && Array.isArray(data.logs)) {
        setLogs(data.logs);
        setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
        setAuditTableReady(data.auditTableReady !== false);
      }
    } catch (err) {
      console.error('Failed to load logs:', err);
    } finally {
      setIsRefreshingLogs(false);
    }
  }, [workspaceRole]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  useEffect(() => {
    if (workspaceRole === 'owner' || workspaceRole === 'admin') {
      fetchLogs();
    }
  }, [workspaceRole, fetchLogs]);

  const fetchCreditsAndJobs = useCallback(async () => {
    try {
      const [credRes, jobsRes] = await Promise.all([
        fetch('/api/credits'),
        fetch('/api/verification/jobs'),
      ]);
      const [credData, jobsData] = await Promise.all([credRes.json(), jobsRes.json()]);
      if (credData.success && credData.wallet) {
        setCreditBalance(credData.wallet.balance);
      }
      if (jobsData.success && Array.isArray(jobsData.jobs)) {
        setVerificationJobs(jobsData.jobs);
      }
    } catch {
      // Ignore transient poll failures
    }
  }, []);

  useEffect(() => {
    fetchCreditsAndJobs();
    const onMutated = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      fetchCreditsAndJobs();
      if (!detail.scope || detail.scope === 'email_accounts' || detail.scope === 'all') {
        fetchAccounts();
      }
    };
    window.addEventListener('scalepods:data-mutated', onMutated);
    return () => window.removeEventListener('scalepods:data-mutated', onMutated);
  }, [fetchCreditsAndJobs, fetchAccounts]);

  useEffect(() => {
    const hasRunning = verificationJobs.some(
      (j) => j.status === 'queued' || j.status === 'processing'
    );
    if (!hasRunning) return;
    const timer = setInterval(fetchCreditsAndJobs, 4000);
    return () => clearInterval(timer);
  }, [verificationJobs, fetchCreditsAndJobs]);

  // Listen for in-app navigation requests from ScalePods AI Drawer links
  useEffect(() => {
    const coreTabs: TabView[] = [
      'fleet',
      'campaigns',
      'leads',
      'unibox',
      'reports',
      'agents',
      'ai-settings',
      'settings',
    ];
    const onNavigate = (e: Event) => {
      const targetTab = (e as CustomEvent)?.detail?.tab;
      if (!targetTab) return;
      if (targetTab === 'security') {
        setIsSecurityModalOpen(true);
        return;
      }
      if (SETTINGS_TAB_MAP[targetTab]) {
        navigateToTab('settings', SETTINGS_TAB_MAP[targetTab]);
        return;
      }
      if (CORE_TABS.includes(targetTab as TabView)) {
        navigateToTab(targetTab as TabView);
      }
    };
    window.addEventListener('scalepods:navigate', onNavigate);
    return () => window.removeEventListener('scalepods:navigate', onNavigate);
  }, []);

  const handleSignOut = async () => {
    try {
      const supabase = createClient();
      await Promise.all([
        supabase.auth.signOut().catch(() => {}),
        fetch('/api/auth/logout', { method: 'POST' }).catch(() => {}),
      ]);
      window.location.href = '/login';
    } catch (err) {
      console.error('Sign out error:', err);
      window.location.href = '/login';
    }
  };

  const prefetchedTabsRef = React.useRef<Set<TabView>>(new Set());
  const prefetchTab = useCallback((tab: TabView) => {
    if (prefetchedTabsRef.current.has(tab)) return;
    prefetchedTabsRef.current.add(tab);
    switch (tab) {
      case 'fleet':
        void import('@/components/SupabaseEmailAccountsView');
        break;
      case 'campaigns':
        void import('@/components/SupabaseCampaignsView');
        break;
      case 'leads':
        void import('@/components/SupabaseLeadsCrmView');
        break;
      case 'unibox':
        void import('@/components/SupabaseUniboxView');
        break;
      case 'crm':
        void import('@/components/SupabaseCrmView');
        break;
      case 'reports':
        void import('@/components/SupabaseReportsView');
        break;
      case 'agents':
        void import('@/components/SupabaseAgentsView');
        break;
      case 'ai-settings':
        void import('@/components/SupabaseAiSettingsView');
        break;
      case 'settings':
        void import('@/components/SupabaseSettingsHub');
        break;
    }
  }, []);

  const navItems = [
    { id: 'fleet' as TabView, label: 'Email Accounts', icon: Mail, badge: inboxesCount > 0 ? inboxesCount : null },
    { id: 'campaigns' as TabView, label: 'Campaigns', icon: Send, badge: null },
    { id: 'leads' as TabView, label: 'Leads', icon: Users, badge: null },
    { id: 'unibox' as TabView, label: 'Unibox', icon: Inbox, badge: null },
    { id: 'crm' as TabView, label: 'Sales CRM', icon: Briefcase, badge: null },
    { id: 'reports' as TabView, label: 'Reports', icon: BarChart3, badge: null },
    { id: 'agents' as TabView, label: 'AI Agents', icon: Bot, badge: null },
    { id: 'ai-settings' as TabView, label: 'AI Copilot', icon: Sparkles, badge: null },
  ];

  const getSectionTitle = () => {
    switch (activeTab) {
      case 'fleet':
        return 'Email Accounts';
      case 'campaigns':
        return 'Campaigns';
      case 'leads':
        return 'Master Leads CRM';
      case 'unibox':
        return 'Unibox';
      case 'crm':
        return 'Sales CRM Pipeline';
      case 'reports':
        return 'Reports & Analytics';
      case 'agents':
        return 'AI Agents Hub';
      case 'ai-settings':
        return 'AI Copilot & Settings';
      case 'settings':
        return 'Settings & Workspace';
      default:
        return 'ScalePods Outreach';
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* ======================================================== */}
      {/* 1. HOVER-EXPANDABLE LEFT RAIL (Desktop >= lg)            */}
      {/* ======================================================== */}
      <aside
        className={`group/sidebar hidden lg:flex fixed left-0 top-0 bottom-0 bg-[#09090B] border-r border-white/[0.08] flex-col justify-between py-3.5 z-40 select-none overflow-hidden transition-[width] duration-200 ease-out shadow-2xl ${
          sidebarPinned ? 'w-56' : 'w-16 hover:w-56'
        }`}
      >
        {/* Top: Brand Logo & Pin Toggle + Navigation */}
        <div className="flex flex-col gap-5 w-full px-3">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => navigateToTab('fleet')}
              className="flex items-center gap-2.5 cursor-pointer group/brand min-w-0"
              title="ScalePods Sales Pod"
            >
              <div className="w-10 h-10 rounded-xl bg-[#101013] border border-white/[0.1] flex items-center justify-center shrink-0 overflow-hidden transition-colors group-hover/brand:border-blue-500/40 shadow-sm">
                <img
                  src="/brand/scalepods-icon.png"
                  alt="ScalePods"
                  className="w-7 h-7 object-contain"
                />
              </div>
              <span
                className={`text-sm font-semibold text-white whitespace-nowrap transition-opacity duration-150 ${
                  sidebarPinned ? 'opacity-100' : 'opacity-0 group-hover/sidebar:opacity-100'
                }`}
              >
                ScalePods
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSidebarPinned((p) => !p)}
              aria-label={sidebarPinned ? 'Collapse sidebar' : 'Pin sidebar open'}
              title={sidebarPinned ? 'Collapse sidebar' : 'Pin sidebar open'}
              className={`p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-[#16161A] transition-opacity duration-150 shrink-0 ${
                sidebarPinned ? 'opacity-100' : 'opacity-0 group-hover/sidebar:opacity-100'
              }`}
            >
              {sidebarPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* 7 Core Navigation Items */}
          <nav className="flex flex-col gap-1.5 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateToTab(item.id)}
                  onMouseEnter={() => prefetchTab(item.id)}
                  onFocus={() => prefetchTab(item.id)}
                  aria-label={item.label}
                  title={item.label}
                  className={`relative w-full h-10 px-3 rounded-xl flex items-center gap-3 transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#2563EB] text-white font-semibold'
                      : 'text-zinc-400 hover:text-white hover:bg-[#16161A]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span
                    className={`text-xs whitespace-nowrap transition-opacity duration-150 ${
                      sidebarPinned ? 'opacity-100' : 'opacity-0 group-hover/sidebar:opacity-100'
                    }`}
                  >
                    {item.label}
                  </span>
                  {item.badge !== null && (
                    <span
                      className={`ml-auto min-w-[18px] h-4 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                        isActive ? 'bg-white/20 text-white' : 'bg-[#2563EB] text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom: Support, Settings Shortcut & Portaled Account Menu Popover */}
        <div className="flex flex-col gap-1.5 w-full px-3">
          <button
            type="button"
            onClick={() => setIsSupportDrawerOpen(true)}
            aria-label="Support & Tickets"
            title="Support & Tickets"
            className={`w-full h-10 px-3 rounded-xl flex items-center gap-3 transition-colors duration-150 ${
              isSupportDrawerOpen
                ? 'bg-[#2563EB] text-white font-semibold'
                : 'text-zinc-400 hover:text-white hover:bg-[#16161A]'
            }`}
          >
            <LifeBuoy className="w-4 h-4 shrink-0" />
            <span
              className={`text-xs whitespace-nowrap transition-opacity duration-150 ${
                sidebarPinned ? 'opacity-100' : 'opacity-0 group-hover/sidebar:opacity-100'
              }`}
            >
              Support
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateToTab('settings', 'profile')}
            onMouseEnter={() => prefetchTab('settings')}
            onFocus={() => prefetchTab('settings')}
            aria-label="Settings"
            title="Settings"
            className={`w-full h-10 px-3 rounded-xl flex items-center gap-3 transition-colors duration-150 ${
              activeTab === 'settings'
                ? 'bg-[#2563EB] text-white font-semibold'
                : 'text-zinc-400 hover:text-white hover:bg-[#16161A]'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span
              className={`text-xs whitespace-nowrap transition-opacity duration-150 ${
                sidebarPinned ? 'opacity-100' : 'opacity-0 group-hover/sidebar:opacity-100'
              }`}
            >
              Settings
            </span>
          </button>

          <Popover open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Account Menu"
                className="w-full h-10 px-2.5 rounded-xl flex items-center gap-3 text-zinc-300 hover:text-white hover:bg-[#16161A] transition-colors cursor-pointer"
              >
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt={userFullName || userEmail || 'Profile'}
                    className="w-6 h-6 rounded-full object-cover border border-white/[0.14] shrink-0"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[#16161A] border border-white/[0.12] flex items-center justify-center text-[11px] font-semibold text-white shrink-0">
                    {(userFullName || userEmail || 'U')[0].toUpperCase()}
                  </div>
                )}
                <span
                  className={`text-xs truncate transition-opacity duration-150 ${
                    sidebarPinned ? 'opacity-100' : 'opacity-0 group-hover/sidebar:opacity-100'
                  }`}
                >
                  {userFullName || userEmail || 'Account'}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={8} className="w-56 p-1.5">
              <div className="px-2.5 py-2 border-b border-white/[0.06] mb-1 flex items-center gap-2.5">
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt={userFullName || userEmail || 'Profile'}
                    className="w-8 h-8 rounded-full object-cover border border-white/[0.14] shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#16161A] border border-white/[0.12] flex items-center justify-center text-xs font-semibold text-white shrink-0">
                    {(userFullName || userEmail || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-white truncate">{workspaceName}</div>
                  <div className="text-[11px] text-zinc-400 truncate">{userEmail}</div>
                </div>
              </div>
              {creditBalance !== null && (
                <div className="px-2.5 pb-1.5 mb-1 border-b border-white/[0.06]">
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-600/15 border border-blue-500/30 text-[10px] font-medium text-blue-300 tabular-nums">
                    <Coins className="w-3 h-3" />
                    {creditBalance.toLocaleString()} credits
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  navigateToTab('settings', 'notifications');
                  setAccountMenuOpen(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-[#16161A] flex items-center gap-2"
              >
                <Bell className="w-3.5 h-3.5 text-zinc-400" />
                Notifications
              </button>
              <button
                type="button"
                onClick={() => {
                  navigateToTab('settings', 'profile');
                  setAccountMenuOpen(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-[#16161A] flex items-center gap-2"
              >
                <Settings className="w-3.5 h-3.5 text-zinc-400" />
                Account &amp; Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setIsSecurityModalOpen(true);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-[#16161A] flex items-center gap-2"
              >
                <Shield className="w-3.5 h-3.5 text-zinc-400" />
                Account Security
              </button>
              <a
                href="/help"
                className="w-full px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-[#16161A] flex items-center gap-2"
              >
                <HelpCircle className="w-3.5 h-3.5 text-zinc-400" />
                Help Center
              </a>
              <div className="my-1 border-t border-white/[0.06]" />
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  handleSignOut();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </PopoverContent>
          </Popover>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#111113] border-r border-[#27272A] h-full flex flex-col justify-between p-4 z-10 animate-drawer-in">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#27272A]">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-[#16161A] border border-white/[0.1] flex items-center justify-center overflow-hidden">
                    <img
                      src="/brand/scalepods-icon.png"
                      alt="ScalePods"
                      className="w-5 h-5 object-contain"
                    />
                  </div>
                  <span className="text-sm font-semibold text-white">ScalePods</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        navigateToTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      onMouseEnter={() => prefetchTab(item.id)}
                      onFocus={() => prefetchTab(item.id)}
                      className={`w-full px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </span>
                      {item.badge !== null && (
                        <span className="px-1.5 py-0.5 rounded-full bg-blue-500/20 text-[10px] font-mono">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  navigateToTab('settings', 'profile');
                  setMobileNavOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
                  activeTab === 'settings'
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : 'border-[#27272A] text-zinc-200 hover:bg-[#18181B]'
                }`}
              >
                <User className="w-3.5 h-3.5 text-blue-400" />
                Profile &amp; Notifications
              </button>
              <button
                onClick={handleSignOut}
                className="w-full px-3 py-2 rounded-lg border border-[#27272A] text-xs text-rose-300 hover:bg-[#18181B] flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. MAIN APP CONTENT CONTAINER                            */}
      {/* ======================================================== */}
      <div
        className={`pl-0 flex-1 flex flex-col min-h-screen min-w-0 bg-[#09090B] transition-[padding] duration-200 ${
          sidebarPinned ? 'lg:pl-56' : 'lg:pl-16'
        }`}
      >
        {/* Minimal Header */}
        <header className="h-14 border-b border-[#27272A] bg-[#09090B]/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg bg-[#111113] border border-[#27272A] text-zinc-300 hover:text-white"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-sm font-semibold text-white tracking-tight truncate max-w-[140px] sm:max-w-none">
              {getSectionTitle()}
            </h1>
            <div className="hidden md:block h-4 w-px bg-[#27272A]" />
            {workspaces.length > 1 ? (
              <div className="hidden md:flex items-center gap-1.5 max-w-[230px]">
                <Select
                  value={workspaceId}
                  onValueChange={handleSwitchWorkspace}
                  triggerClassName="h-8 px-2.5 py-1 rounded-md bg-[#111113] border-[#27272A] text-xs text-white"
                  options={workspaces.map((w) => ({
                    value: w.id,
                    label: `${w.name} (${w.role})`,
                  }))}
                />
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#111113] border border-[#27272A] text-xs text-zinc-400 max-w-[190px]">
                <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="font-medium text-white truncate">{workspaceName}</span>
              </div>
            )}
            {workspaceRole && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#111113] border border-[#27272A] text-[10px] font-mono text-zinc-300 shrink-0">
                Role: <span className="capitalize text-white">{workspaceRole}</span>
                {workspaceRole === 'member' && (
                  <InfoTooltip content="Requires Workspace Admin or Owner permission for workspace administration" />
                )}
              </span>
            )}
          </div>

          {/* Right Header Quick Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateToTab('settings', 'profile')}
              className={`hidden sm:flex items-center gap-2 px-2 sm:px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                activeTab === 'settings'
                  ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                  : 'bg-[#111113] border-[#27272A] hover:border-zinc-600 text-zinc-400 hover:text-white'
              }`}
              aria-label="Open Account Profile & Settings"
              title="Open Settings & Workspace Preferences"
            >
              {userAvatarUrl ? (
                <img
                  src={userAvatarUrl}
                  alt={userFullName || userEmail || 'Profile'}
                  className="w-4 h-4 rounded-full object-cover border border-white/[0.14] shrink-0"
                />
              ) : (
                <div className="w-4 h-4 rounded-full bg-[#16161A] border border-white/[0.12] flex items-center justify-center text-[9px] font-semibold text-white shrink-0">
                  {(userFullName || userEmail || 'U')[0].toUpperCase()}
                </div>
              )}
              <span className="hidden xl:inline font-mono text-zinc-300 max-w-[180px] truncate">
                {userFullName || userEmail || 'Account'}
              </span>
            </button>
          </div>
        </header>

        {/* Expired Session Recovery Banner (z-[70] floats above open z-50 modals so Sign In Again stays clickable without discarding drafts) */}
        {sessionExpired && (
          <div className="fixed top-3 inset-x-0 z-[70] px-4 sm:px-6 pointer-events-none">
            <div
              role="alert"
              data-testid="session-expired-banner"
              className="pointer-events-auto max-w-4xl mx-auto p-3 rounded-xl border bg-amber-950/95 backdrop-blur-md border-amber-500/50 text-amber-100 shadow-2xl flex flex-wrap items-center justify-between gap-3 text-xs font-medium"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
                <span>
                  Your session expired. Your unsaved form drafts are safely preserved — sign in again to continue.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const current = `${window.location.pathname}${window.location.search}`;
                    window.location.href = `/login?expired=1&returnTo=${encodeURIComponent(current)}`;
                  }}
                  className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold transition-colors"
                >
                  Sign In Again
                </button>
                <button
                  type="button"
                  onClick={() => setSessionExpired(false)}
                  className="p-1 rounded text-amber-300/70 hover:text-white transition-colors"
                  aria-label="Dismiss session warning"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Floating Toast Notification */}
        {notification && (
          <div className="px-6 pt-4">
            <div
              role="status"
              aria-live="polite"
              className={`p-3 rounded-lg border flex items-center justify-between gap-3 text-xs font-medium transition-all ${
                notification.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {notification.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                )}
                <span>{notification.message}</span>
              </div>
              <button
                onClick={() => setNotification(null)}
                className="p-1 rounded text-gray-400 hover:text-white transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* View Content Renderer with Tab Error Boundary & Smooth Page Transition */}
        <main className="flex-1 p-4 sm:p-6 pb-24 overflow-y-auto overflow-x-hidden min-w-0">
          <div key={activeTab} className="animate-page-enter min-w-0">
            <TabErrorBoundary tabName={activeTab}>
              {activeTab === 'fleet' && (
                <SupabaseEmailAccountsView
                  onAccountListChanged={fetchAccounts}
                  workspaceRole={workspaceRole || 'member'}
                />
              )}

              {activeTab === 'campaigns' && (
                <SupabaseCampaignsView
                  onRefreshStats={fetchAccounts}
                  onActiveCampaignChange={setActiveCampaignId}
                  onActiveCampaignContextChange={setActiveCampaignContext}
                />
              )}

              {activeTab === 'unibox' && (
                <SupabaseUniboxView onActiveThreadChange={setActiveThreadKey} />
              )}

              {activeTab === 'crm' && (
                <div className="max-w-7xl mx-auto">
                  <SupabaseCrmView />
                </div>
              )}

              {activeTab === 'agents' && (
                <div className="max-w-7xl mx-auto">
                  <SupabaseAgentsView />
                </div>
              )}

              {activeTab === 'ai-settings' && (
                <div className="max-w-7xl mx-auto">
                  <SupabaseAiSettingsView />
                </div>
              )}

              {activeTab === 'leads' && (
                <div className="max-w-7xl mx-auto">
                  <SupabaseLeadsCrmView />
                </div>
              )}

              {activeTab === 'reports' && (
                <div className="max-w-7xl mx-auto">
                  <SupabaseReportsView
                    onOpenCampaign={() => {
                      navigateToTab('campaigns');
                    }}
                  />
                </div>
              )}

              {activeTab === 'settings' && (
                <div className="w-full max-w-[1440px] mx-auto">
                  <SupabaseSettingsHub
                    initialSection={settingsSection}
                    accounts={accounts}
                    logs={logs}
                    auditLogs={auditLogs}
                    auditTableReady={auditTableReady}
                    onRefreshLogs={fetchLogs}
                    isRefreshingLogs={isRefreshingLogs}
                    onOpenSecurityModal={() => setIsSecurityModalOpen(true)}
                    onWorkspaceRenamed={(name) => setWorkspaceName(name)}
                    onSignOut={handleSignOut}
                    workspaceRole={workspaceRole || 'member'}
                  />
                </div>
              )}
            </TabErrorBoundary>
          </div>
        </main>
      </div>

      <AccountSecurityModal
        isOpen={isSecurityModalOpen}
        onClose={() => setIsSecurityModalOpen(false)}
        userEmail={userEmail}
        workspaceName={workspaceName}
        workspaceRole={workspaceRole || 'member'}
      />

      <DraggableAiLauncher
        isOpen={isAiDrawerOpen}
        isStreaming={isAiStreaming}
        onToggle={() => setIsAiDrawerOpen((prev) => !prev)}
      />

      <ScalePodsAiDrawer
        isOpen={isAiDrawerOpen}
        onClose={() => setIsAiDrawerOpen(false)}
        onStreamingChange={setIsAiStreaming}
        pageContext={{
          currentView: activeTab,
          activeCampaignId:
            activeTab === 'campaigns' ? activeCampaignContext.campaignId || activeCampaignId : null,
          activeCampaignName: activeTab === 'campaigns' ? activeCampaignContext.campaignName : null,
          activeCampaignStatus: activeTab === 'campaigns' ? activeCampaignContext.campaignStatus : null,
          activeCampaignSubTab: activeTab === 'campaigns' ? activeCampaignContext.subTab : null,
          activeStepOrder: activeTab === 'campaigns' ? activeCampaignContext.stepOrder : null,
          activeThreadKey: activeTab === 'unibox' ? activeThreadKey : null,
          activeSettingsSection: activeTab === 'settings' ? settingsSection : null,
          activeCampaignSummary:
            activeTab === 'campaigns' ? activeCampaignContext.campaignSummary || null : null,
        }}
      />

      {/* Persistent Background Email Verification Banner */}
      {(() => {
        const runningJob = verificationJobs.find(
          (j) => j.status === 'queued' || j.status === 'processing'
        );
        const readyJob = verificationJobs.find((j) => j.status === 'completed');

        if (runningJob) {
          const pct =
            runningJob.total_emails > 0
              ? Math.round((runningJob.processed_emails / runningJob.total_emails) * 100)
              : 0;
          return (
            <div
              role="status"
              aria-live="polite"
              className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-[#101013] border border-blue-500/40 shadow-2xl flex items-center gap-2.5 text-xs text-white tabular-nums"
            >
              <ScalePodsVerificationSweep active size={22} className="shrink-0" />
              <span>
                Verifying {runningJob.total_emails} leads... {pct}%
              </span>
            </div>
          );
        }

        if (readyJob) {
          return (
            <button
              type="button"
              onClick={() => setReviewJob(readyJob)}
              className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-emerald-950/90 hover:bg-emerald-900 border border-emerald-500/40 shadow-2xl flex items-center gap-2 text-xs font-medium text-emerald-200 transition-colors cursor-pointer"
            >
              <ScalePodsVerificationSweep
                size={20}
                results={['valid', 'valid', 'valid', 'valid', 'valid', 'valid', 'valid', 'valid']}
                className="shrink-0"
              />
              <span>Verification Complete — Review Results</span>
            </button>
          );
        }

        return null;
      })()}

      <SupportTicketDrawer
        isOpen={isSupportDrawerOpen}
        onClose={() => setIsSupportDrawerOpen(false)}
        autoContext={{
          currentView: activeTab,
          activeCampaignId:
            activeTab === 'campaigns' ? activeCampaignContext.campaignId || activeCampaignId : null,
          activeCampaignName: activeTab === 'campaigns' ? activeCampaignContext.campaignName : null,
          activeCampaignStatus: activeTab === 'campaigns' ? activeCampaignContext.campaignStatus : null,
          activeThreadKey: activeTab === 'unibox' ? activeThreadKey : null,
          activeSettingsSection: activeTab === 'settings' ? settingsSection : null,
        }}
      />

      <VerificationResultsModal
        job={reviewJob}
        open={Boolean(reviewJob)}
        onOpenChange={(open) => {
          if (!open) setReviewJob(null);
        }}
        onResolved={() => {
          setReviewJob(null);
          fetchCreditsAndJobs();
        }}
      />
    </div>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#09090B] p-6 max-w-7xl mx-auto">
          <DynamicSkeleton />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
