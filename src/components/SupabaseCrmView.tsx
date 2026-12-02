'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Briefcase,
  Plus,
  Search,
  RefreshCw,
  DollarSign,
  Trophy,
  CheckSquare,
  LayoutGrid,
  List,
  X,
  Calendar,
  Building2,
  Mail,
  User,
  Trash2,
  Check,
  Clock,
  ExternalLink,
  MessageSquarePlus,
  Users,
  ArrowUpDown,
  Filter,
  Send,
} from 'lucide-react';

import { ConfirmDialog, CardGridSkeleton, TableSkeleton, PlanFeatureGateCard } from '@/components/ui';
import { cachedFetchJson, invalidateClientCache } from '@/lib/client-cache';

interface CrmDeal {
  id: string;
  workspace_id: string;
  lead_id: string | null;
  campaign_lead_id: string | null;
  thread_key: string | null;
  title: string;
  company: string | null;
  contact_name: string | null;
  contact_email: string | null;
  stage: string;
  value_cents: number;
  currency: string;
  expected_close_date: string | null;
  notes: string | null;
  lost_reason: string | null;
  open_tasks_count?: number;
  created_at: string;
  updated_at: string;
}

interface CrmTask {
  id: string;
  deal_id: string;
  deal_title?: string;
  contact_email?: string | null;
  title: string;
  due_at: string | null;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
}

interface CrmActivity {
  id: string;
  activity_type: string;
  summary: string;
  created_at: string;
}

interface CrmMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  from_email: string;
  to_email: string;
  subject: string | null;
  body_text: string | null;
  received_at: string;
  detected_intent: string | null;
}

interface CrmLeadRow {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  company: string | null;
  job_title: string | null;
  phone: string | null;
  location: string | null;
  linkedin_url: string | null;
  website: string | null;
  verification_status: string;
  esp_type: string;
  campaign_lead_id: string | null;
  campaign_status: string | null;
  crm_status: string;
  campaign_name: string | null;
}

interface CompanyPerson {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  job_title: string | null;
}

const PIPELINE_STAGES = [
  { id: 'interested', label: 'Interested', accent: 'border-blue-500/40 text-blue-300 bg-blue-950/30', bar: 'bg-blue-500' },
  { id: 'meeting_booked', label: 'Meeting Booked', accent: 'border-indigo-500/40 text-indigo-300 bg-indigo-950/30', bar: 'bg-indigo-500' },
  { id: 'meeting_completed', label: 'Meeting Done', accent: 'border-cyan-500/40 text-cyan-300 bg-cyan-950/30', bar: 'bg-cyan-500' },
  { id: 'proposal_sent', label: 'Proposal Sent', accent: 'border-amber-500/40 text-amber-300 bg-amber-950/30', bar: 'bg-amber-500' },
  { id: 'won', label: 'Won', accent: 'border-emerald-500/40 text-emerald-300 bg-emerald-950/30', bar: 'bg-emerald-500' },
  { id: 'lost', label: 'Lost', accent: 'border-rose-500/40 text-rose-300 bg-rose-950/30', bar: 'bg-rose-500' },
] as const;

function formatCurrency(cents: number): string {
  return `$${Math.round((cents || 0) / 100).toLocaleString()}`;
}

export function SupabaseCrmView() {
  const [crmSubTab, setCrmSubTab] = useState<'opportunities' | 'tasks' | 'leads'>('opportunities');
  const [deals, setDeals] = useState<CrmDeal[]>([]);
  const [allTasks, setAllTasks] = useState<CrmTask[]>([]);
  const [crmLeads, setCrmLeads] = useState<CrmLeadRow[]>([]);
  const [summary, setSummary] = useState({
    total_deals: 0,
    open_deals: 0,
    open_pipeline_cents: 0,
    won_value_cents: 0,
    win_rate: 0,
    open_tasks: 0,
  });
  const [loading, setLoading] = useState(true);
  const [featureBlockedPlan, setFeatureBlockedPlan] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest_value' | 'lowest_value'>('newest');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isSyncingLeads, setIsSyncingLeads] = useState(false);

  // Create Deal Modal
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newStage, setNewStage] = useState('interested');
  const [newValueDollars, setNewValueDollars] = useState('2500');
  const [newCloseDate, setNewCloseDate] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const createLockRef = React.useRef(false);

  const CRM_DEAL_DRAFT_KEY = 'scalepods_crm_deal_draft_v1';

  // Restore unsaved New Deal modal draft on mount (e.g. after expired session re-login)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(CRM_DEAL_DRAFT_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && saved.open && (saved.title || saved.company || saved.contactName || saved.contactEmail)) {
        setNewModalOpen(true);
        if (typeof saved.title === 'string') setNewTitle(saved.title);
        if (typeof saved.company === 'string') setNewCompany(saved.company);
        if (typeof saved.contactName === 'string') setNewContactName(saved.contactName);
        if (typeof saved.contactEmail === 'string') setNewContactEmail(saved.contactEmail);
        if (typeof saved.stage === 'string') setNewStage(saved.stage);
        if (typeof saved.valueDollars === 'string') setNewValueDollars(saved.valueDollars);
        if (typeof saved.closeDate === 'string') setNewCloseDate(saved.closeDate);
      }
    } catch {}
  }, []);

  // Keep New Deal modal draft synced to sessionStorage while open
  useEffect(() => {
    try {
      if (newModalOpen) {
        sessionStorage.setItem(
          CRM_DEAL_DRAFT_KEY,
          JSON.stringify({
            open: true,
            title: newTitle,
            company: newCompany,
            contactName: newContactName,
            contactEmail: newContactEmail,
            stage: newStage,
            valueDollars: newValueDollars,
            closeDate: newCloseDate,
          })
        );
      }
    } catch {}
  }, [newModalOpen, newTitle, newCompany, newContactName, newContactEmail, newStage, newValueDollars, newCloseDate]);

  // 360 Lead & Deal Modal
  const [activeDealId, setActiveDealId] = useState<string | null>(null);
  const [activeDeal, setActiveDeal] = useState<CrmDeal | null>(null);
  const [dealTasks, setDealTasks] = useState<CrmTask[]>([]);
  const [dealActivities, setDealActivities] = useState<CrmActivity[]>([]);
  const [dealMessages, setDealMessages] = useState<CrmMessage[]>([]);
  const [companyPeople, setCompanyPeople] = useState<CompanyPerson[]>([]);
  const [modalTimelineTab, setModalTimelineTab] = useState<'all' | 'emails' | 'tasks' | 'notes'>('all');
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [newActivityNote, setNewActivityNote] = useState('');
  const [editValueDollars, setEditValueDollars] = useState('0');
  const [editCloseDate, setEditCloseDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);
  const [confirmDeleteDealOpen, setConfirmDeleteDealOpen] = useState(false);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchDeals = useCallback(async (signal?: AbortSignal, force = false) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.set('include', 'all');
      if (search.trim()) params.set('search', search.trim());
      if (stageFilter !== 'all') params.set('stage', stageFilter);
      if (sortBy !== 'newest') params.set('sort', sortBy);

      const url = `/api/crm/deals?${params.toString()}`;
      if (force) {
        invalidateClientCache('/api/crm/deals');
      }
      const data = await cachedFetchJson<any>(url, { ttlMs: 20_000, signal, force });
      if (data?.code === 'FEATURE_NOT_IN_PLAN') {
        setFeatureBlockedPlan(String(data.current_plan || 'Free'));
        return;
      }
      if (data.success) {
        setFeatureBlockedPlan(null);
        setDeals(data.deals || []);
        setAllTasks(data.tasks || []);
        setCrmLeads(data.crm_leads || []);
        if (data.summary) setSummary(data.summary);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.error('Failed loading CRM deals:', err);
    } finally {
      setLoading(false);
    }
  }, [search, stageFilter, sortBy]);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      fetchDeals(controller.signal);
    }, search.trim() ? 300 : 0);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [fetchDeals, search]);

  const loadDealDetail = useCallback(async (dealId: string) => {
    setActiveDealId(dealId);
    setModalTimelineTab('all');
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/crm/deals/${dealId}`);
      const data = await res.json();
      if (data.success) {
        setActiveDeal(data.deal);
        setEditValueDollars(String(Math.round((data.deal.value_cents || 0) / 100)));
        setEditCloseDate(data.deal.expected_close_date || '');
        setEditNotes(data.deal.notes || '');
        setDealTasks(data.tasks || []);
        setDealActivities(data.activities || []);
        setDealMessages(data.messages || []);
        setCompanyPeople(data.company_people || []);
      }
    } catch (err) {
      console.error('Failed loading deal detail:', err);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleOpenOrCreateLeadDeal = async (lead: CrmLeadRow) => {
    const existing = deals.find(
      (d) =>
        d.lead_id === lead.id ||
        (d.contact_email && d.contact_email.toLowerCase() === lead.email.toLowerCase())
    );
    if (existing) {
      loadDealDetail(existing.id);
      return;
    }

    const fullName = [lead.first_name, lead.last_name].filter(Boolean).join(' ').trim();
    const title = lead.company
      ? `${lead.company}${fullName ? ` — ${fullName}` : ''}`
      : fullName || lead.email;
    const validStage = PIPELINE_STAGES.some((s) => s.id === lead.crm_status)
      ? lead.crm_status
      : 'interested';

    try {
      const res = await fetch('/api/crm/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead_id: lead.id,
          campaign_lead_id: lead.campaign_lead_id,
          title,
          company: lead.company,
          contact_name: fullName || null,
          contact_email: lead.email,
          stage: validStage,
          value_dollars: 0,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.deal?.id) {
        fetchDeals(undefined, true);
        loadDealDetail(data.deal.id);
      }
    } catch {
      showToast('error', 'Failed opening lead record');
    }
  };

  const handleMoveStage = async (dealId: string, nextStage: string) => {
    const prevDeals = deals;
    setDeals((cur) => cur.map((d) => (d.id === dealId ? { ...d, stage: nextStage } : d)));
    if (activeDeal?.id === dealId) {
      setActiveDeal((cur) => (cur ? { ...cur, stage: nextStage } : cur));
    }

    try {
      const res = await fetch(`/api/crm/deals/${dealId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: nextStage }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setDeals(prevDeals);
        showToast('error', data.error || 'Failed to update stage');
        return;
      }
      fetchDeals(undefined, true);
      if (activeDealId === dealId) {
        loadDealDetail(dealId);
      }
    } catch {
      setDeals(prevDeals);
      showToast('error', 'Network error updating stage');
    }
  };

  const handleSyncQualifiedLeads = async () => {
    setIsSyncingLeads(true);
    try {
      const res = await fetch('/api/crm/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import_qualified_leads' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(
          'success',
          data.imported > 0
            ? `Imported ${data.imported} qualified lead(s) into CRM pipeline.`
            : data.message || 'Pipeline is already up to date.'
        );
        fetchDeals(undefined, true);
      } else {
        showToast('error', data.error || 'Failed syncing qualified leads');
      }
    } catch {
      showToast('error', 'Network error syncing leads');
    } finally {
      setIsSyncingLeads(false);
    }
  };

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || createLockRef.current) return;
    createLockRef.current = true;
    setIsCreating(true);
    try {
      const res = await fetch('/api/crm/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          company: newCompany.trim() || null,
          contact_name: newContactName.trim() || null,
          contact_email: newContactEmail.trim() || null,
          stage: newStage,
          value_dollars: Number(newValueDollars || 0),
          expected_close_date: newCloseDate || null,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        try {
          sessionStorage.removeItem(CRM_DEAL_DRAFT_KEY);
        } catch {}
        setNewModalOpen(false);
        setNewTitle('');
        setNewCompany('');
        setNewContactName('');
        setNewContactEmail('');
        setNewValueDollars('2500');
        setNewCloseDate('');
        showToast('success', 'Deal created');
        fetchDeals(undefined, true);
      } else {
        showToast('error', data.error || 'Failed to create deal');
      }
    } catch {
      showToast('error', 'Network error creating deal');
    } finally {
      createLockRef.current = false;
      setIsCreating(false);
    }
  };

  const handleSaveDealDetails = async () => {
    if (!activeDeal) return;
    setSavingDetail(true);
    try {
      const res = await fetch(`/api/crm/deals/${activeDeal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          value_dollars: Number(editValueDollars || 0),
          expected_close_date: editCloseDate || null,
          notes: editNotes,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', 'Deal details saved');
        loadDealDetail(activeDeal.id);
        fetchDeals(undefined, true);
      }
    } finally {
      setSavingDetail(false);
    }
  };

  const handleAddActivityNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeal || !newActivityNote.trim()) return;
    setSavingDetail(true);
    try {
      const res = await fetch(`/api/crm/deals/${activeDeal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activity_note: newActivityNote.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNewActivityNote('');
        loadDealDetail(activeDeal.id);
      }
    } finally {
      setSavingDetail(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeal || !newTaskTitle.trim()) return;
    setSavingDetail(true);
    try {
      const res = await fetch(`/api/crm/deals/${activeDeal.id}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          due_at: newTaskDue ? new Date(newTaskDue).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNewTaskTitle('');
        setNewTaskDue('');
        loadDealDetail(activeDeal.id);
        fetchDeals(undefined, true);
      }
    } finally {
      setSavingDetail(false);
    }
  };

  const handleToggleTask = async (task: CrmTask) => {
    const nextCompleted = !task.completed;
    const prevTasks = allTasks;
    const prevDealTasks = dealTasks;
    const prevSummary = summary;

    setAllTasks((cur) =>
      cur.map((t) => (t.id === task.id ? { ...t, completed: nextCompleted } : t))
    );
    setDealTasks((cur) =>
      cur.map((t) => (t.id === task.id ? { ...t, completed: nextCompleted } : t))
    );
    setSummary((cur) => ({
      ...cur,
      open_tasks: Math.max(0, cur.open_tasks + (nextCompleted ? -1 : 1)),
    }));

    try {
      const res = await fetch(`/api/crm/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: nextCompleted }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        fetchDeals(undefined, true);
      } else {
        setAllTasks(prevTasks);
        setDealTasks(prevDealTasks);
        setSummary(prevSummary);
        showToast('error', data.error || 'Failed to update task');
      }
    } catch {
      setAllTasks(prevTasks);
      setDealTasks(prevDealTasks);
      setSummary(prevSummary);
      showToast('error', 'Network error updating task');
    }
  };

  const handleDeleteDeal = async () => {
    if (!activeDeal) return;
    const res = await fetch(`/api/crm/deals/${activeDeal.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok && data.success) {
      setActiveDealId(null);
      setActiveDeal(null);
      showToast('success', 'Deal removed');
      fetchDeals(undefined, true);
    } else {
      showToast('error', data.error || 'Failed to delete deal');
    }
  };

  const dealsByStage = useMemo(() => {
    const grouped: Record<string, CrmDeal[]> = {};
    for (const s of PIPELINE_STAGES) grouped[s.id] = [];
    for (const d of deals) {
      const key = grouped[d.stage] ? d.stage : 'interested';
      grouped[key].push(d);
    }
    return grouped;
  }, [deals]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return crmLeads.filter((l) => {
      if (stageFilter !== 'all' && l.crm_status !== stageFilter) return false;
      if (!q) return true;
      return (
        l.email.toLowerCase().includes(q) ||
        (l.first_name || '').toLowerCase().includes(q) ||
        (l.last_name || '').toLowerCase().includes(q) ||
        (l.company || '').toLowerCase().includes(q)
      );
    });
  }, [crmLeads, search, stageFilter]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allTasks;
    return allTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.deal_title || '').toLowerCase().includes(q) ||
        (t.contact_email || '').toLowerCase().includes(q)
    );
  }, [allTasks, search]);

  if (featureBlockedPlan) {
    return (
      <PlanFeatureGateCard
        featureName="Built-in Sales CRM Pipeline"
        currentPlanName={featureBlockedPlan}
      />
    );
  }

  return (
    <div className="space-y-4">
      {toast && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
            toast.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
          }`}
        >
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} className="text-current opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* CRM Sub-Navigation + KPI Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'opportunities', label: 'Opportunities', icon: Briefcase, count: summary.total_deals },
            { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: summary.open_tasks },
            { id: 'leads', label: 'Leads', icon: Users, count: crmLeads.length },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = crmSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCrmSubTab(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span className="px-1.5 py-0.2 rounded-full bg-white/[0.07] text-[10px] font-mono">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5 text-zinc-400">
            <DollarSign className="w-3.5 h-3.5 text-blue-400" />
            <span>Pipeline:</span>
            <span className="font-mono font-semibold text-white">{formatCurrency(summary.open_pipeline_cents)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-zinc-400">
            <Trophy className="w-3.5 h-3.5 text-emerald-400" />
            <span>Won:</span>
            <span className="font-mono font-semibold text-emerald-300">{formatCurrency(summary.won_value_cents)}</span>
            <span className="text-zinc-500">({summary.win_rate}%)</span>
          </div>
        </div>
      </div>

      {/* Search, Filter & Sort Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search deals, contacts, companies..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#101013] border border-white/[0.08] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500/50"
            />
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#101013] border border-white/[0.08] text-xs text-zinc-300">
            <Filter className="w-3.5 h-3.5 text-zinc-500" />
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              aria-label="Filter by status"
              className="bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-[#101013]">All statuses</option>
              {PIPELINE_STAGES.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#101013]">
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {crmSubTab === 'opportunities' && (
            <>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#101013] border border-white/[0.08] text-xs text-zinc-300">
                <ArrowUpDown className="w-3.5 h-3.5 text-zinc-500" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  aria-label="Sort deals"
                  className="bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer"
                >
                  <option value="newest" className="bg-[#101013]">Newest first</option>
                  <option value="oldest" className="bg-[#101013]">Oldest first</option>
                  <option value="highest_value" className="bg-[#101013]">Highest value</option>
                  <option value="lowest_value" className="bg-[#101013]">Lowest value</option>
                </select>
              </div>

              <div className="inline-flex rounded-lg bg-[#101013] border border-white/[0.08] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('kanban')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    viewMode === 'kanban' ? 'bg-blue-600/20 text-blue-300' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Board</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    viewMode === 'list' ? 'bg-blue-600/20 text-blue-300' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>List</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSyncQualifiedLeads}
            disabled={isSyncingLeads}
            className="px-3 py-1.5 rounded-lg bg-[#16161A] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-zinc-400 ${isSyncingLeads ? 'animate-spin' : ''}`} />
            <span>Sync Qualified Leads</span>
          </button>
          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Deal</span>
          </button>
        </div>
      </div>

      {/* TAB 1: OPPORTUNITIES */}
      {crmSubTab === 'opportunities' && (
        loading && deals.length === 0 ? (
          viewMode === 'kanban' ? <CardGridSkeleton cards={4} /> : <TableSkeleton rows={6} cols={5} />
        ) : viewMode === 'kanban' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3 items-start">
            {PIPELINE_STAGES.map((stage) => {
              const stageDeals = dealsByStage[stage.id] || [];
              const stageTotal = stageDeals.reduce((s, d) => s + Number(d.value_cents || 0), 0);
              return (
                <div
                  key={stage.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedDealId) {
                      handleMoveStage(draggedDealId, stage.id);
                      setDraggedDealId(null);
                    }
                  }}
                  className="rounded-xl bg-[#0d0f13] border border-white/[0.08] p-2.5 min-h-[340px] flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between px-1 pb-2 border-b border-white/[0.06]">
                    <div>
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${stage.accent}`}>
                        {stage.label}
                      </span>
                      <div className="mt-1 text-[11px] font-mono text-zinc-400 tabular-nums">
                        {formatCurrency(stageTotal)}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500">{stageDeals.length}</span>
                  </div>

                  <div className="space-y-2 flex-1">
                    {stageDeals.map((deal) => (
                      <div
                        key={deal.id}
                        draggable
                        onDragStart={() => setDraggedDealId(deal.id)}
                        onClick={() => loadDealDetail(deal.id)}
                        title={[deal.contact_email, deal.notes].filter(Boolean).join(' · ') || deal.title}
                        className="group relative p-3 rounded-lg bg-[#14161c] hover:bg-[#191c24] border border-white/[0.07] hover:border-blue-500/40 cursor-pointer transition-all space-y-2"
                      >
                        <div className="text-xs font-semibold text-white line-clamp-2">{deal.title}</div>
                        {(deal.company || deal.contact_name) && (
                          <div className="text-[11px] text-zinc-400 truncate">
                            {[deal.contact_name, deal.company].filter(Boolean).join(' · ')}
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1 border-t border-white/[0.05] text-[11px]">
                          <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                            {formatCurrency(deal.value_cents)}
                          </span>
                          {(deal.open_tasks_count || 0) > 0 && (
                            <span className="inline-flex items-center gap-1 text-amber-300 text-[10px]">
                              <CheckSquare className="w-3 h-3" />
                              {deal.open_tasks_count}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    {stageDeals.length === 0 && (
                      <div className="py-8 text-center text-[11px] text-zinc-600 border border-dashed border-white/[0.06] rounded-lg">
                        Drop deal here
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl bg-[#101013] border border-white/[0.08] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="py-3 px-4">Deal</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4">Value</th>
                  <th className="py-3 px-4">Tasks</th>
                  <th className="py-3 px-4">Close Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {deals.map((deal) => (
                  <tr
                    key={deal.id}
                    onClick={() => loadDealDetail(deal.id)}
                    className="hover:bg-[#16181f] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-white">
                      <div>{deal.title}</div>
                      {deal.company && <div className="text-[11px] text-zinc-500">{deal.company}</div>}
                    </td>
                    <td className="py-3 px-4 text-zinc-300">
                      <div>{deal.contact_name || '—'}</div>
                      <div className="text-[11px] text-zinc-500">{deal.contact_email || ''}</div>
                    </td>
                    <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={deal.stage}
                        onChange={(e) => handleMoveStage(deal.id, e.target.value)}
                        className="px-2 py-1 rounded bg-[#09090B] border border-white/[0.1] text-xs text-zinc-200"
                      >
                        {PIPELINE_STAGES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-300 tabular-nums">
                      {formatCurrency(deal.value_cents)}
                    </td>
                    <td className="py-3 px-4 text-zinc-400">{deal.open_tasks_count || 0} open</td>
                    <td className="py-3 px-4 text-zinc-400">
                      {deal.expected_close_date || '—'}
                    </td>
                  </tr>
                ))}
                {deals.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-zinc-500">
                      No deals match your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* TAB 2: TASKS QUEUE */}
      {crmSubTab === 'tasks' && (
        <div className="rounded-xl bg-[#101013] border border-white/[0.08] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between text-xs">
            <span className="font-semibold text-white">CRM Follow-up Tasks ({filteredTasks.length})</span>
            <span className="text-zinc-500">Click any task to toggle completion or open its deal</span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {filteredTasks.map((task) => (
              <div
                key={task.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#16181f] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleToggleTask(task)}
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      task.completed ? 'bg-emerald-600 border-emerald-500 text-white' : 'border-zinc-600'
                    }`}
                  >
                    {task.completed && <Check className="w-3 h-3" />}
                  </button>
                  <div className="min-w-0">
                    <div className={`text-xs font-medium truncate ${task.completed ? 'line-through text-zinc-500' : 'text-white'}`}>
                      {task.title}
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">
                      {task.deal_title} {task.contact_email ? `· ${task.contact_email}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {task.due_at && (
                    <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(task.due_at).toLocaleDateString()}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => loadDealDetail(task.deal_id)}
                    className="px-2.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-zinc-200"
                  >
                    Open Deal
                  </button>
                </div>
              </div>
            ))}
            {filteredTasks.length === 0 && (
              <div className="py-12 text-center text-xs text-zinc-500">
                No CRM follow-up tasks yet. Open any deal to add a task.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CRM LEADS TABLE WITH STATUS HOVER POPOVER */}
      {crmSubTab === 'leads' && (
        <div className="rounded-xl bg-[#101013] border border-white/[0.08] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-zinc-500">
                <th className="py-3 px-4">Lead</th>
                <th className="py-3 px-4">Company</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Job Title</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Belongs To</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredLeads.map((lead) => {
                const fullName = [lead.first_name, lead.last_name].filter(Boolean).join(' ').trim() || lead.email;
                return (
                  <tr
                    key={lead.id}
                    onClick={() => handleOpenOrCreateLeadDeal(lead)}
                    className="hover:bg-[#16181f] cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-white whitespace-nowrap">{fullName}</td>
                    <td className="py-2.5 px-4 text-zinc-300 whitespace-nowrap">{lead.company || '—'}</td>
                    <td className="py-2.5 px-4 text-emerald-300 whitespace-nowrap">{lead.email}</td>
                    <td className="py-2.5 px-4 text-zinc-400 whitespace-nowrap">{lead.job_title || '—'}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="group/status relative inline-flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-950/50 text-emerald-300 border border-emerald-500/30">
                          {lead.verification_status}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-950/50 text-blue-300 border border-blue-500/30">
                          {lead.crm_status}
                        </span>
                        {/* Status Hover Popover */}
                        <div className="pointer-events-none opacity-0 group-hover/status:opacity-100 transition-opacity absolute left-0 bottom-full mb-1.5 z-30 px-2.5 py-1.5 rounded-lg bg-[#16181f] border border-white/[0.15] shadow-xl flex items-center gap-1.5 whitespace-nowrap">
                          <span className="text-[10px] text-emerald-300">Verify: {lead.verification_status}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-[10px] text-blue-300">CRM: {lead.crm_status}</span>
                          {lead.campaign_status && (
                            <>
                              <span className="text-zinc-600">·</span>
                              <span className="text-[10px] text-zinc-300">Seq: {lead.campaign_status}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-zinc-400 whitespace-nowrap">
                      {lead.campaign_name || '—'}
                    </td>
                  </tr>
                );
              })}
              {filteredLeads.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-zinc-500">
                    No CRM leads match your search/filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* New Deal Modal (Portal to document.body) */}
      {newModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateDeal}
            className="w-full max-w-md rounded-2xl bg-[#101013] border border-white/[0.12] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Create New CRM Deal</h3>
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(CRM_DEAL_DRAFT_KEY);
                  } catch {}
                  setNewModalOpen(false);
                }}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1">Deal Title *</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Acme Corp — Annual Outbound Pod"
                  className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-400 mb-1">Contact Name</label>
                  <input
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Company</label>
                  <input
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="Acme Corp"
                    className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Contact Email</label>
                <input
                  type="email"
                  value={newContactEmail}
                  onChange={(e) => setNewContactEmail(e.target.value)}
                  placeholder="jane@acme.com"
                  className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-zinc-400 mb-1">Stage</label>
                  <select
                    value={newStage}
                    onChange={(e) => setNewStage(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-white"
                  >
                    {PIPELINE_STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Value ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={newValueDollars}
                    onChange={(e) => setNewValueDollars(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Close Date</label>
                  <input
                    type="date"
                    value={newCloseDate}
                    onChange={(e) => setNewCloseDate(e.target.value)}
                    className="w-full px-2 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(CRM_DEAL_DRAFT_KEY);
                  } catch {}
                  setNewModalOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-white/[0.1] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
              >
                {isCreating ? 'Creating...' : 'Create Deal'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* 360° Lead & Opportunity Modal (Portal to document.body) */}
      {activeDealId && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-[#0d0f13] border border-white/[0.12] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 bg-[#101218]">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white truncate">
                  {activeDeal?.title || 'Loading record...'}
                </h3>
                {activeDeal && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                    {activeDeal.contact_name && (
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        {activeDeal.contact_name}
                      </span>
                    )}
                    {activeDeal.company && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5" />
                        {activeDeal.company}
                      </span>
                    )}
                    {activeDeal.contact_email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" />
                        {activeDeal.contact_email}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeDeal?.thread_key && (
                  <a
                    href={`/?tab=unibox&thread=${encodeURIComponent(activeDeal.thread_key)}`}
                    className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-xs font-medium text-blue-300 inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send email</span>
                  </a>
                )}
                {activeDeal && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteDealOpen(true)}
                    title="Delete deal"
                    className="p-1.5 rounded-lg border border-white/[0.08] text-zinc-400 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveDealId(null);
                    setActiveDeal(null);
                  }}
                  className="p-1.5 rounded-lg border border-white/[0.08] text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {loadingDetail || !activeDeal ? (
              <div className="p-16 text-center text-xs text-zinc-500">Loading 360° CRM record...</div>
            ) : (
              <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
                {/* Left Column: Timeline (All / Emails / Tasks / Notes) */}
                <div className="lg:col-span-7 p-5 space-y-4 overflow-y-auto">
                  <div className="flex items-center gap-1.5 border-b border-white/[0.08] pb-2.5">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'emails', label: `Emails (${dealMessages.length})` },
                      { id: 'tasks', label: `Tasks (${dealTasks.length})` },
                      { id: 'notes', label: 'Notes' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setModalTimelineTab(t.id as any)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                          modalTimelineTab === t.id
                            ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {/* Quick Note & Task Composers */}
                  {(modalTimelineTab === 'all' || modalTimelineTab === 'notes') && (
                    <form onSubmit={handleAddActivityNote} className="flex gap-2">
                      <input
                        value={newActivityNote}
                        onChange={(e) => setNewActivityNote(e.target.value)}
                        placeholder="Log a call summary or note..."
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[#12141a] border border-white/[0.1] text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={savingDetail || !newActivityNote.trim()}
                        className="px-3 py-1.5 rounded-lg bg-[#181b22] hover:bg-[#20242e] border border-white/[0.1] text-xs font-medium text-zinc-200 inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                        <span>Log</span>
                      </button>
                    </form>
                  )}

                  {(modalTimelineTab === 'all' || modalTimelineTab === 'tasks') && (
                    <div className="space-y-2">
                      <form onSubmit={handleAddTask} className="flex gap-2">
                        <input
                          value={newTaskTitle}
                          onChange={(e) => setNewTaskTitle(e.target.value)}
                          placeholder="Add follow-up task..."
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#12141a] border border-white/[0.1] text-xs text-white"
                        />
                        <input
                          type="date"
                          value={newTaskDue}
                          onChange={(e) => setNewTaskDue(e.target.value)}
                          className="px-2 py-1.5 rounded-lg bg-[#12141a] border border-white/[0.1] text-xs text-zinc-300"
                        />
                        <button
                          type="submit"
                          disabled={savingDetail || !newTaskTitle.trim()}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white disabled:opacity-40"
                        >
                          Add
                        </button>
                      </form>
                      <div className="space-y-1.5">
                        {dealTasks.map((task) => (
                          <div
                            key={task.id}
                            onClick={() => handleToggleTask(task)}
                            className="p-2.5 rounded-lg bg-[#12141a] border border-white/[0.06] flex items-center justify-between gap-2 cursor-pointer hover:border-white/[0.15]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  task.completed
                                    ? 'bg-emerald-600 border-emerald-500 text-white'
                                    : 'border-zinc-600'
                                }`}
                              >
                                {task.completed && <Check className="w-3 h-3" />}
                              </span>
                              <span
                                className={`text-xs truncate ${
                                  task.completed ? 'line-through text-zinc-500' : 'text-zinc-200'
                                }`}
                              >
                                {task.title}
                              </span>
                            </div>
                            {task.due_at && (
                              <span className="text-[10px] text-zinc-500 inline-flex items-center gap-1 shrink-0">
                                <Calendar className="w-3 h-3" />
                                {new Date(task.due_at).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Emails History */}
                  {(modalTimelineTab === 'all' || modalTimelineTab === 'emails') && dealMessages.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Email Thread History
                      </div>
                      {dealMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className="p-3 rounded-lg bg-[#12141a] border border-white/[0.07] text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white truncate">
                              {msg.direction === 'inbound' ? `From: ${msg.from_email}` : `Sent to: ${msg.to_email}`}
                            </span>
                            <span className="text-[10px] text-zinc-500 shrink-0">
                              {new Date(msg.received_at).toLocaleString()}
                            </span>
                          </div>
                          {msg.subject && <div className="text-[11px] text-blue-300 font-medium">{msg.subject}</div>}
                          <div className="text-zinc-300 whitespace-pre-wrap line-clamp-4">
                            {msg.body_text || ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Activity Log */}
                  {(modalTimelineTab === 'all' || modalTimelineTab === 'notes') && (
                    <div className="space-y-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Activity & Status Timeline
                      </div>
                      {dealActivities.map((act) => (
                        <div
                          key={act.id}
                          className="p-2.5 rounded-lg bg-[#12141a] border border-white/[0.06] text-xs flex items-center justify-between gap-2"
                        >
                          <span className="text-zinc-200">{act.summary}</span>
                          <span className="text-[10px] text-zinc-500 shrink-0">
                            {new Date(act.created_at).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Column: Details, Opportunity Segmented Bar & Company People */}
                <div className="lg:col-span-5 p-5 space-y-5 bg-[#0b0d11]">
                  {/* Details */}
                  <div className="space-y-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Details
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#12141a] border border-white/[0.07] space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-zinc-500">Status</span>
                        <span className="font-medium text-blue-300">
                          {PIPELINE_STAGES.find((s) => s.id === activeDeal.stage)?.label || activeDeal.stage}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-zinc-500">Email</span>
                        <span className="text-zinc-200 truncate">{activeDeal.contact_email || '—'}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-zinc-500">Company</span>
                        <span className="text-zinc-200 truncate">{activeDeal.company || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Opportunity */}
                  <div className="space-y-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Opportunity Stage
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#12141a] border border-white/[0.07] space-y-3">
                      <div className="grid grid-cols-3 gap-1.5">
                        {PIPELINE_STAGES.map((s) => {
                          const isCurrent = activeDeal.stage === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => handleMoveStage(activeDeal.id, s.id)}
                              className={`px-2 py-1.5 rounded-lg text-[10px] font-medium border transition-colors ${
                                isCurrent
                                  ? `${s.accent}`
                                  : 'border-white/[0.08] bg-[#09090B] text-zinc-400 hover:text-white'
                              }`}
                            >
                              {s.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
                            Deal Value ($)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={editValueDollars}
                            onChange={(e) => setEditValueDollars(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
                            Close Date
                          </label>
                          <input
                            type="date"
                            value={editCloseDate}
                            onChange={(e) => setEditCloseDate(e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
                          Deal Notes
                        </label>
                        <textarea
                          rows={2}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Key requirements, decision makers, next steps..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-white resize-none"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleSaveDealDetails}
                        disabled={savingDetail}
                        className="w-full px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {savingDetail ? 'Saving...' : 'Save Deal Details'}
                      </button>
                    </div>
                  </div>

                  {/* People at Company */}
                  {companyPeople.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        People at {activeDeal.company || activeDeal.contact_email?.split('@')[1]} ({companyPeople.length})
                      </div>
                      <div className="space-y-1.5">
                        {companyPeople.map((p) => {
                          const pName = [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || p.email;
                          const isSame = p.email.toLowerCase() === (activeDeal.contact_email || '').toLowerCase();
                          return (
                            <div
                              key={p.id}
                              className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                isSame
                                  ? 'bg-blue-950/30 border-blue-500/30 text-white'
                                  : 'bg-[#12141a] border-white/[0.06] text-zinc-300'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-medium truncate">{pName}</div>
                                <div className="text-[10px] text-zinc-500 truncate">{p.email}</div>
                              </div>
                              {p.job_title && (
                                <span className="text-[10px] text-zinc-400 shrink-0">{p.job_title}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      <ConfirmDialog
        open={confirmDeleteDealOpen}
        onOpenChange={setConfirmDeleteDealOpen}
        title="Delete Opportunity?"
        description={`This permanently removes "${activeDeal?.title || 'this deal'}" along with its follow-up tasks and activity timeline.`}
        confirmLabel="Delete Deal"
        onConfirm={handleDeleteDeal}
      />
    </div>
  );
}
