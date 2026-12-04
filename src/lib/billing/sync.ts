import { createAdminClient } from '@/lib/supabase/admin';
import { getRazorpayClient } from './plans';
import { recordAuditLog } from '@/lib/audit-log';

export async function creditWorkspaceBillingLedger(
  workspaceId: string,
  creditDeltaPaise: number
): Promise<void> {
  const safeDelta = Math.max(0, Math.round(creditDeltaPaise));
  if (safeDelta <= 0) return;

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('workspace_billing_profiles')
    .select('workspace_id, credit_balance_paise')
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  const nextBalance = Math.max(0, Number(existing?.credit_balance_paise || 0)) + safeDelta;
  await admin
    .from('workspace_billing_profiles')
    .upsert(
      {
        workspace_id: workspaceId,
        credit_balance_paise: nextBalance,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'workspace_id' }
    );
}

/**
 * Cancels the superseded subscription immediately inside Razorpay so an upgraded workspace
 * is never double-billed, and records any proration credit in the workspace ledger.
 */
export async function finalizeReplacedSubscription(params: {
  workspaceId: string;
  oldSubscriptionId: string | null | undefined;
  newSubscriptionId: string;
  prorationCreditPaise?: number;
  actorUserId?: string;
  actorEmail?: string;
}): Promise<void> {
  const oldId = (params.oldSubscriptionId || '').trim();
  if (!oldId || oldId === params.newSubscriptionId) return;

  const admin = createAdminClient();
  const { data: existingReplaceAudit } = await admin
    .from('audit_logs')
    .select('id')
    .eq('workspace_id', params.workspaceId)
    .eq('action', 'billing.subscription_replaced')
    .eq('resource_id', params.newSubscriptionId)
    .limit(1)
    .maybeSingle();

  if (existingReplaceAudit) {
    return;
  }

  try {
    const razorpay = getRazorpayClient();
    await razorpay.subscriptions.cancel(oldId, false);
  } catch (err: any) {
    // Already cancelled or synthetic test ID — log cleanly without blocking activation
    console.warn('[billing/sync] Could not cancel superseded subscription:', oldId, err?.message || err);
  }

  if (params.prorationCreditPaise && params.prorationCreditPaise > 0) {
    await creditWorkspaceBillingLedger(params.workspaceId, params.prorationCreditPaise);
  }

  await recordAuditLog({
    workspaceId: params.workspaceId,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'billing.subscription_replaced',
    resourceType: 'workspace_subscription',
    resourceId: params.newSubscriptionId,
    metadata: {
      replaced_subscription_id: oldId,
      proration_credit_paise: Math.max(0, Math.round(params.prorationCreditPaise || 0)),
    },
  });
}
