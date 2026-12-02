import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { BillingPlanSlug, getPlanSlugByRazorpayPlanId } from '@/lib/billing/plans';
import { SubscriptionStatus, syncWorkspaceQuotasRow } from '@/lib/billing/quotas';
import { recordAuditLog } from '@/lib/audit-log';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_WEBHOOK_BYTES = 256 * 1024; // 256 KB

function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(signature.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { ok: false, error: 'Webhook verification is not configured.' },
      { status: 503 }
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'Webhook payload exceeds 256 KB limit.' },
      { status: 413 }
    );
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_WEBHOOK_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'Webhook payload exceeds 256 KB limit.' },
      { status: 413 }
    );
  }

  const signature = request.headers.get('x-razorpay-signature');
  if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json({ ok: false, error: 'Invalid webhook signature' }, { status: 400 });
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON payload' }, { status: 400 });
  }

  const eventType = String(event?.event || '');
  const eventCreatedAt = Number(event?.created_at || 0);
  const subEntity = event?.payload?.subscription?.entity || null;
  const payEntity = event?.payload?.payment?.entity || null;

  const subNotesApp = subEntity?.notes?.app;
  const payNotesApp = payEntity?.notes?.app;
  const subscriptionId: string | null =
    subEntity?.id || payEntity?.subscription_id || null;

  // Shared Razorpay account isolation: ignore any event not belonging to sales_saas
  const isSalesSaasApp = subNotesApp === 'sales_saas' || payNotesApp === 'sales_saas';
  if (!isSalesSaasApp || !subscriptionId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const admin = createAdminClient();
  const { data: subRow } = await admin
    .from('workspace_subscriptions')
    .select('*')
    .eq('razorpay_subscription_id', subscriptionId)
    .maybeSingle();

  if (!subRow) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  // Out-of-order webhook guard: ignore stale events older than last applied event
  const lastEventAt = Number(subRow.last_webhook_event_at || 0);
  if (eventCreatedAt > 0 && lastEventAt > 0 && eventCreatedAt < lastEventAt) {
    return NextResponse.json({ ok: true, stale: true });
  }

  // Strict webhook idempotency via x-razorpay-event-id
  const eventId = (request.headers.get('x-razorpay-event-id') || '').trim();
  if (eventId) {
    const { data: insertedEvent, error: dedupErr } = await admin
      .from('razorpay_webhook_events')
      .upsert(
        {
          event_id: eventId,
          event_type: eventType,
          subscription_id: subscriptionId,
        },
        { onConflict: 'event_id', ignoreDuplicates: true }
      )
      .select('event_id');

    if (dedupErr) {
      console.error('[razorpay/webhook] Dedup insert error:', dedupErr);
      return NextResponse.json({ ok: false, error: 'Webhook processing error' }, { status: 500 });
    }
    if (!insertedEvent || insertedEvent.length === 0) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
  }

  const nowIso = new Date().toISOString();
  const periodStart = subEntity?.current_start
    ? new Date(Number(subEntity.current_start) * 1000).toISOString()
    : subRow.current_period_start;
  const periodEnd = subEntity?.current_end
    ? new Date(Number(subEntity.current_end) * 1000).toISOString()
    : subRow.current_period_end;

  let nextStatus: SubscriptionStatus = subRow.subscription_status;
  let nextPlanSlug: BillingPlanSlug = subRow.plan_slug;
  let nextPlanId: string | null = subRow.razorpay_plan_id;
  let lastError: string | null = subRow.last_payment_error;
  let effectiveQuotaSlug: BillingPlanSlug = subRow.plan_slug;

  if (
    [
      'subscription.authenticated',
      'subscription.activated',
      'subscription.charged',
      'subscription.resumed',
    ].includes(eventType)
  ) {
    nextStatus = 'active';
    lastError = null;
    effectiveQuotaSlug = nextPlanSlug;
  } else if (eventType === 'subscription.pending' || eventType === 'payment.failed') {
    nextStatus = 'pending';
    lastError =
      payEntity?.error_description ||
      payEntity?.error_reason ||
      'Payment failed — please update your payment method.';
    effectiveQuotaSlug = nextPlanSlug;
  } else if (
    [
      'subscription.halted',
      'subscription.cancelled',
      'subscription.paused',
      'subscription.completed',
    ].includes(eventType)
  ) {
    nextStatus = eventType.split('.')[1] as SubscriptionStatus;
    if (eventType === 'subscription.halted') {
      lastError = 'Subscription halted after payment retries failed.';
    }
    effectiveQuotaSlug = 'free';
  } else if (eventType === 'subscription.updated') {
    if (subEntity?.plan_id) {
      nextPlanId = String(subEntity.plan_id);
      nextPlanSlug = getPlanSlugByRazorpayPlanId(nextPlanId);
      effectiveQuotaSlug =
        nextStatus === 'active' || nextStatus === 'authenticated' || nextStatus === 'pending'
          ? nextPlanSlug
          : 'free';
    }
  }

  await admin
    .from('workspace_subscriptions')
    .update({
      plan_slug: nextPlanSlug,
      subscription_status: nextStatus,
      razorpay_plan_id: nextPlanId,
      current_period_start: periodStart,
      current_period_end: periodEnd,
      last_payment_error: lastError,
      last_webhook_event_at: Math.max(lastEventAt, eventCreatedAt),
      updated_at: nowIso,
    })
    .eq('workspace_id', subRow.workspace_id);

  await syncWorkspaceQuotasRow(subRow.workspace_id, effectiveQuotaSlug);

  await recordAuditLog({
    workspaceId: subRow.workspace_id,
    action:
      eventType === 'payment.failed' || eventType === 'subscription.pending'
        ? 'billing.payment_failed'
        : 'billing.webhook_applied',
    resourceType: 'workspace_subscription',
    resourceId: subscriptionId,
    request,
    metadata: { event_type: eventType, subscription_status: nextStatus, plan_slug: nextPlanSlug },
  });

  return NextResponse.json({
    ok: true,
    event_type: eventType,
    subscription_status: nextStatus,
  });
}
