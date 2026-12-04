import React from 'react';
import Link from 'next/link';
import { LegalPageShell } from '@/components/LegalPageShell';

export const metadata = {
  title: 'Terms of Service | ScalePods Sales Pod',
  description:
    'Terms of Service governing ScalePods Sales Pod (sales.scalepods.tech), multi-tenant outbound email automation, CRM, and Razorpay billing.',
};

export default function TermsOfServicePage() {
  return (
    <LegalPageShell
      title="Terms of Service"
      subtitle="Terms governing access to ScalePods Sales Pod on sales.scalepods.tech."
      activePath="/terms"
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">1. Acceptance of Terms</h2>
        <p>
          Welcome to ScalePods (&ldquo;ScalePods&rdquo;, &ldquo;we&rdquo;, or &ldquo;us&rdquo;), operated by{' '}
          <strong className="text-white">ScalePods AI Infrastructure</strong>. By registering a workspace or
          accessing <span className="text-zinc-200">sales.scalepods.tech</span> (&ldquo;ScalePods Sales Pod&rdquo;),
          you agree to be bound by these Terms of Service, our{' '}
          <Link href="/privacy" className="text-blue-400 hover:text-blue-300 underline">
            Privacy Policy
          </Link>
          , and our{' '}
          <Link href="/refund-policy" className="text-blue-400 hover:text-blue-300 underline">
            Refund &amp; Cancellation Policy
          </Link>
          .
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">2. Description of Services</h2>
        <p>
          ScalePods Sales Pod is a multi-tenant B2B outbound sales SaaS platform providing multi-inbox email
          rotation, SMTP/IMAP and OAuth mailbox connectivity, campaign sequence scheduling, AI-assisted Unibox
          reply triage, email verification, and built-in pipeline CRM tools. We may update or enhance platform
          features over time with reasonable notice.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">3. Workspace Accounts &amp; Security</h2>
        <p>
          You must provide accurate registration details and maintain the confidentiality of your login credentials
          and connected mailbox authorizations. Workspace owners and administrators are responsible for team member
          permissions and all outbound activity initiated from their workspace.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">4. Acceptable Use &amp; Anti-Spam Compliance</h2>
        <p>
          You agree to use ScalePods Sales Pod strictly for lawful B2B outreach and never to transmit malicious
          code, phishing payloads, deceptive headers, or unsolicited bulk spam. You are solely responsible for
          complying with applicable commercial email and privacy laws, including:
        </p>
        <ul className="list-disc pl-5 space-y-1 text-zinc-300">
          <li>The U.S. CAN-SPAM Act (accurate sender identity, valid physical mailing address, and functioning opt-out).</li>
          <li>The EU/UK General Data Protection Regulation (GDPR) and ePrivacy requirements.</li>
          <li>The India Digital Personal Data Protection (DPDP) Act and applicable telecom/electronic messaging rules.</li>
          <li>Immediate honoring of unsubscribe and Global Blocklist / Do-Not-Contact (DNC) requests.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">5. Subscriptions &amp; Razorpay Billing</h2>
        <p>
          Paid plans (Basic, Pro, and Enterprise) are billed on a recurring subscription basis in Indian Rupees (INR)
          or supported international currencies (USD) via our authorized payment processor,{' '}
          <strong className="text-white">Razorpay</strong>. Subscriptions renew automatically at the end of each
          billing cycle unless cancelled prior to renewal in <strong className="text-white">Settings → Billing</strong>.
          Applicable GST is itemized on tax invoices for Indian billing profiles.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">6. Customer Data &amp; Intellectual Property</h2>
        <p>
          You retain full ownership of all lead lists, campaign copy, CRM records, and email messages stored in your
          workspace. You grant ScalePods a limited license to process that data solely to deliver outreach,
          synchronization, and analytics services on your behalf. All platform software, interfaces, and trademarks
          remain the exclusive property of ScalePods AI Infrastructure.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">7. Limitation of Liability &amp; Termination</h2>
        <p>
          ScalePods Sales Pod is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. To the
          maximum extent permitted by law, ScalePods AI Infrastructure shall not be liable for indirect, incidental,
          consequential, or lost-profit damages, or for email deliverability outcomes controlled by third-party
          mailbox providers. We may suspend or terminate workspaces that violate our anti-spam or security terms.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">8. Governing Law &amp; Contact</h2>
        <p>
          These Terms are governed by the laws of India, with exclusive jurisdiction vested in the competent courts
          of Mumbai, Maharashtra, India. Questions regarding these Terms may be sent to{' '}
          <a href="mailto:info@scalepods.tech" className="text-blue-400 hover:text-blue-300 underline">
            info@scalepods.tech
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
