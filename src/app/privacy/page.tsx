import React from 'react';
import Link from 'next/link';
import { LegalPageShell } from '@/components/LegalPageShell';

export const metadata = {
  title: 'Privacy Policy | ScalePods Sales Pod',
  description:
    'Privacy Policy for ScalePods Sales Pod (sales.scalepods.tech), covering AES-256-GCM credential protection, Razorpay billing data, and Google API Limited Use compliance.',
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      title="Privacy Policy"
      subtitle="How ScalePods AI Infrastructure collects, protects, and processes data on sales.scalepods.tech."
      activePath="/privacy"
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">1. Information We Collect</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-zinc-300">
          <li>
            <strong className="text-white">Account &amp; Authentication Data:</strong> Name, work email address,
            workspace membership, and session metadata managed through Supabase Auth.
          </li>
          <li>
            <strong className="text-white">Connected Mailbox Credentials:</strong> SMTP/IMAP host settings, app
            passwords, and Google OAuth tokens encrypted at rest using <strong className="text-white">AES-256-GCM</strong>.
          </li>
          <li>
            <strong className="text-white">Workspace Outreach &amp; CRM Data:</strong> Prospect contact records,
            campaign steps, Unibox message threads, deals, tasks, and opt-out/blocklist entries isolated per tenant
            via Row-Level Security (RLS).
          </li>
          <li>
            <strong className="text-white">Billing Metadata:</strong> Company legal name, GSTIN, billing address,
            subscription state, and invoice records. Payment card, UPI, and mandate details are collected and
            tokenized directly by <strong className="text-white">Razorpay</strong> and are never stored on ScalePods servers.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">2. How We Use Information</h2>
        <p>
          We process workspace data strictly to authenticate users, dispatch scheduled outreach via user-connected
          inboxes, sync prospect replies into Unibox, prevent sending to suppressed/DNC addresses, enforce plan
          quotas, generate GST invoices, and maintain audit &amp; security telemetry. We never sell personal data.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">
          3. Google API Services User Data Policy (Limited Use)
        </h2>
        <p>
          ScalePods&apos; use and transfer to any other app of information received from Google APIs strictly adheres
          to the{' '}
          <span className="text-white font-medium">
            Google API Services User Data Policy, including the Limited Use requirements
          </span>
          .
        </p>
        <p>
          Specifically, Gmail API scopes authorized by a workspace user are used exclusively to send user-initiated
          outbound emails and synchronize replies into that workspace&apos;s Unibox. Google Workspace data is never
          used for targeted advertising, sold to third parties, or used to train generalized AI/ML models.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">4. Sub-Processors &amp; Infrastructure</h2>
        <p>We rely on vetted infrastructure partners under strict confidentiality and security controls:</p>
        <ul className="list-disc pl-5 space-y-1 text-zinc-300">
          <li><strong className="text-white">Vercel:</strong> Application hosting and edge TLS termination.</li>
          <li><strong className="text-white">Supabase:</strong> Multi-tenant PostgreSQL database, RLS, and authentication.</li>
          <li><strong className="text-white">Razorpay:</strong> Subscription mandate orchestration, payment processing, and billing webhooks.</li>
          <li><strong className="text-white">Cloudflare:</strong> Edge DNS and scheduled background cron triggers.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">5. Data Retention, Security &amp; Your Rights</h2>
        <p>
          Workspace owners can export workspace data or permanently delete their workspace and purge encrypted
          mailbox credentials anytime from Account Security. Prospects and visitors can submit opt-out, access, or
          deletion requests directly through our{' '}
          <Link href="/privacy-center" className="text-blue-400 hover:text-blue-300 underline">
            Privacy &amp; Opt-Out Center
          </Link>{' '}
          or by emailing{' '}
          <a href="mailto:info@scalepods.tech" className="text-blue-400 hover:text-blue-300 underline">
            info@scalepods.tech
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
