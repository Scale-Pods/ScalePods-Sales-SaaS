import Razorpay from 'razorpay';

export type BillingPlanSlug =
  | 'free'
  | 'basic_monthly'
  | 'pro_monthly'
  | 'enterprise_monthly';

export type PaidBillingPlanSlug = Exclude<BillingPlanSlug, 'free'>;

export interface BillingPlanConfig {
  slug: BillingPlanSlug;
  name: string;
  priceInr: number;
  priceLabel: string;
  maxInboxes: number; // -1 = unlimited
  maxActiveLeads: number;
  maxMonthlyEmails: number;
  features: {
    aiUniboxTriage: boolean;
    aiReplyCopilot: boolean;
    salesCrm: boolean;
    prioritySupport: boolean;
  };
  highlights: string[];
}

export const BILLING_PLANS: Record<BillingPlanSlug, BillingPlanConfig> = {
  free: {
    slug: 'free',
    name: 'Free',
    priceInr: 0,
    priceLabel: '₹0/mo',
    maxInboxes: 1,
    maxActiveLeads: 500,
    maxMonthlyEmails: 500,
    features: {
      aiUniboxTriage: true,
      aiReplyCopilot: false,
      salesCrm: false,
      prioritySupport: false,
    },
    highlights: ['1 connected inbox', '500 active leads', '500 monthly emails', 'AI Unibox triage (basic)'],
  },
  basic_monthly: {
    slug: 'basic_monthly',
    name: 'Basic',
    priceInr: 1,
    priceLabel: '₹1/mo',
    maxInboxes: 3,
    maxActiveLeads: 2500,
    maxMonthlyEmails: 5000,
    features: {
      aiUniboxTriage: true,
      aiReplyCopilot: false,
      salesCrm: false,
      prioritySupport: false,
    },
    highlights: ['3 connected inboxes', '2,500 active leads', '5,000 monthly emails', 'AI Unibox triage'],
  },
  pro_monthly: {
    slug: 'pro_monthly',
    name: 'Pro',
    priceInr: 2,
    priceLabel: '₹2/mo',
    maxInboxes: 15,
    maxActiveLeads: 15000,
    maxMonthlyEmails: 50000,
    features: {
      aiUniboxTriage: true,
      aiReplyCopilot: true,
      salesCrm: true,
      prioritySupport: false,
    },
    highlights: [
      '15 connected inboxes',
      '15,000 active leads',
      '50,000 monthly emails',
      'AI Reply Copilot + Sales CRM',
    ],
  },
  enterprise_monthly: {
    slug: 'enterprise_monthly',
    name: 'Enterprise',
    priceInr: 3,
    priceLabel: '₹3/mo',
    maxInboxes: -1,
    maxActiveLeads: 100000,
    maxMonthlyEmails: 250000,
    features: {
      aiUniboxTriage: true,
      aiReplyCopilot: true,
      salesCrm: true,
      prioritySupport: true,
    },
    highlights: [
      'Unlimited inboxes',
      '100,000 active leads',
      '250,000 monthly emails',
      'AI Reply Copilot + Sales CRM + Priority support',
    ],
  },
};

export const PAID_PLAN_SLUGS: PaidBillingPlanSlug[] = [
  'basic_monthly',
  'pro_monthly',
  'enterprise_monthly',
];

export function isPaidPlanSlug(val: unknown): val is PaidBillingPlanSlug {
  return typeof val === 'string' && PAID_PLAN_SLUGS.includes(val as PaidBillingPlanSlug);
}

export function getRazorpayPlanId(slug: PaidBillingPlanSlug): string {
  const envMap: Record<PaidBillingPlanSlug, string | undefined> = {
    basic_monthly: process.env.RAZORPAY_PLAN_BASIC_MONTHLY,
    pro_monthly: process.env.RAZORPAY_PLAN_PRO_MONTHLY,
    enterprise_monthly: process.env.RAZORPAY_PLAN_ENTERPRISE_MONTHLY,
  };
  const planId = (envMap[slug] || '').trim();
  if (!planId) {
    throw new Error(`Missing Razorpay plan ID env var for ${slug}`);
  }
  return planId;
}

export function getPlanSlugByRazorpayPlanId(razorpayPlanId: string | null | undefined): BillingPlanSlug {
  if (!razorpayPlanId) return 'free';
  const target = razorpayPlanId.trim();
  for (const slug of PAID_PLAN_SLUGS) {
    const candidate =
      slug === 'basic_monthly'
        ? process.env.RAZORPAY_PLAN_BASIC_MONTHLY
        : slug === 'pro_monthly'
        ? process.env.RAZORPAY_PLAN_PRO_MONTHLY
        : process.env.RAZORPAY_PLAN_ENTERPRISE_MONTHLY;
    if (candidate && candidate.trim() === target) {
      return slug;
    }
  }
  return 'free';
}

export function getRazorpayClient(): Razorpay {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) {
    throw new Error('Missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET');
  }
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}
