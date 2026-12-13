import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createClient } from './supabase';
import { AdminNavigation } from '@/components/admin/AdminNavigation';
import { siteConfig } from '@/lib/constants';

type SponsorStatus = 'draft' | 'scheduled' | 'active' | 'paused' | 'completed';
type PaymentStatus = 'pending' | 'received' | 'not_required' | 'refunded';
type SponsorRole = 'owner' | 'manager' | 'analyst';
type Sponsor = { id: string; sponsor_name: string; contact_email: string | null; website_url: string | null; description: string; starts_on: string | null; ends_on: string | null; status: SponsorStatus; agreed_amount_minor: number | null; currency: string; payment_status: PaymentStatus; payment_received_at: string | null; payment_reference: string | null; admin_notes: string; created_at: string };
type Membership = { id: string; sponsor_id: string; user_id: string; role: SponsorRole; status: 'active' | 'suspended' | 'revoked'; display_name: string | null; username: string | null };
type Invoice = { id: string; invoice_number: number; description: string; amount_minor: number; currency: string; issued_on: string; due_on: string; status: 'draft' | 'issued' | 'paid' | 'void'; paid_minor: number; balance_minor: number };
type Transaction = { id: string; invoice_id: string; transaction_type: 'payment' | 'refund'; amount_minor: number; currency: string; bank_reference: string | null; bank_transaction_date: string | null; received_at: string; refund_of_payment_id: string | null };
type Financials = { invoices: Invoice[]; transactions: Transaction[] };
type CampaignStatus = 'draft' | 'pending_approval' | 'approved' | 'paused' | 'completed' | 'rejected';
type Campaign = { id: string; sponsor_id: string; sponsor_name: string; sponsor_status: SponsorStatus; sponsor_payment_status: PaymentStatus; campaign_name: string; headline: string; body: string; image_url: string | null; destination_url: string; cta_label: string; starts_on: string; ends_on: string; target_category_slugs: string[]; placement_weight: number; frequency_cap_per_user_24h: number; frequency_cap_per_user_total: number; daily_impression_cap: number | null; total_impression_cap: number | null; status: CampaignStatus; approved_at: string | null; created_at: string };
type CampaignMetric = { campaign_id: string; viewable_impressions: number; clicks: number; click_through_rate: number };
type AdminSponsorsData = { sponsors: Sponsor[]; memberships: Membership[]; financialsBySponsor: Record<string, Financials>; campaigns: Campaign[]; campaignAnalytics: CampaignMetric[]; analyticsFrom: string; analyticsTo: string; error?: string };

const inputClass = 'border-border bg-bg-primary mt-2 w-full rounded-lg border px-3 py-2.5 text-sm';
const humanize = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const money = (minor: number | null, currency: string) => minor === null ? 'Not specified' : new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(minor / 100);
const todayUtc = () => new Date().toISOString().slice(0, 10);
const addDays = (date: string, days: number) => { const value = new Date(date + 'T00:00:00.000Z'); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10); };
const amountString = (value: FormDataEntryValue | null) => typeof value === 'string' && /^(0|[1-9]\d{0,8})(\.\d{1,2})?$/.test(value) && Number(value) > 0 ? value : null;

export function NativeAdminSponsors({ userId, initialTab = 'organisations' }: { userId: string | null; initialTab?: 'organisations' | 'campaigns' }) {
  const [data, setData] = useState<AdminSponsorsData | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [tab, setTab] = useState<'organisations' | 'campaigns'>(initialTab);
  const requestKey = JSON.stringify([userId, attempt]);
  const loading = Boolean(userId) && loadedKey !== requestKey;
  const error = !userId ? 'Sign in with an administrator account to manage sponsors.' : loadError?.key === requestKey ? loadError.message : '';

  const getToken = useCallback(async () => {
    const { data: session, error: sessionError } = await createClient().auth.getSession();
    if (sessionError) throw sessionError;
    if (!session.session?.access_token || session.session.user.id !== userId) throw new Error('Sign in again to continue.');
    return session.session.access_token;
  }, [userId]);

  const load = useCallback(async (signal: AbortSignal) => {
    const token = await getToken();
    const response = await fetch(new URL('/api/admin/sponsors/native', siteConfig.url), {
      headers: { Authorization: 'Bearer ' + token }, credentials: 'omit', cache: 'no-store', signal,
    });
    const result = await response.json() as AdminSponsorsData;
    if (!response.ok || !Array.isArray(result.sponsors) || !Array.isArray(result.campaigns)) throw new Error(result.error ?? 'Unable to load sponsor management.');
    return result;
  }, [getToken]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    let active = true;
    load(controller.signal).then((result) => { if (active) { setLoadError(null); setData(result); } }).catch((cause: unknown) => {
      if (!active || (cause instanceof DOMException && cause.name === 'AbortError')) return;
      setLoadError({ key: requestKey, message: cause instanceof Error ? cause.message : 'Unable to load sponsor management.' });
    }).finally(() => { if (active) setLoadedKey(requestKey); });
    return () => { active = false; controller.abort(); };
  }, [userId, attempt, load, requestKey]);

  const membershipsBySponsor = useMemo(() => {
    const map = new Map<string, Membership[]>();
    for (const membership of data?.memberships ?? []) map.set(membership.sponsor_id, [...(map.get(membership.sponsor_id) ?? []), membership]);
    return map;
  }, [data?.memberships]);
  const metrics = useMemo(() => new Map((data?.campaignAnalytics ?? []).map((metric) => [metric.campaign_id, metric])), [data?.campaignAnalytics]);

  async function request(path: string, method: 'POST' | 'PATCH', body: unknown) {
    const token = await getToken();
    const response = await fetch(new URL(path, siteConfig.url), {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      credentials: 'omit', body: JSON.stringify(body),
    });
    const result = await response.json() as { error?: string; sponsor?: { sponsor_name?: string }; invoice?: { invoice_number?: number }; campaign?: { campaign_name?: string; status?: string }; payment?: { duplicate?: boolean } };
    if (!response.ok) throw new Error(result.error ?? 'The operation could not be completed.');
    return result;
  }

  async function perform(id: string, success: string, action: () => Promise<void>) {
    if (busyId) return;
    setBusyId(id); setFormError(''); setFormSuccess('');
    try { await action(); setFormSuccess(success); setAttempt((value) => value + 1); }
    catch (cause) { setFormError(cause instanceof Error ? cause.message : 'The operation could not be completed.'); }
    finally { setBusyId(null); }
  }

  async function createSponsor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const agreedAmount = values.get('agreedAmount');
    if (values.get('paymentStatus') === 'not_required' && typeof agreedAmount === 'string' && Number(agreedAmount) > 0) {
      setFormError('A sponsor with an agreed fee must remain pending until its invoices are reconciled.');
      return;
    }
    const payload = {
      sponsorName: values.get('sponsorName'), contactEmail: values.get('contactEmail'), websiteUrl: values.get('websiteUrl'),
      description: values.get('description'), startsOn: values.get('startsOn'), endsOn: values.get('endsOn'),
      status: values.get('status'), agreedAmount, currency: values.get('currency'),
      paymentStatus: values.get('paymentStatus'), paymentReference: null, adminNotes: values.get('adminNotes'),
    };
    await perform('create-sponsor', 'Sponsor organisation created.', async () => { await request('/api/admin/sponsors', 'POST', payload); form.reset(); });
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const payload = {
      sponsorId: values.get('sponsorId'), campaignName: values.get('campaignName'), headline: values.get('headline'),
      body: values.get('body'), imageUrl: values.get('imageUrl'), destinationUrl: values.get('destinationUrl'),
      ctaLabel: values.get('ctaLabel'), startsOn: values.get('startsOn'), endsOn: values.get('endsOn'),
      targetCategorySlugs: values.get('targetCategorySlugs'), placementWeight: values.get('placementWeight'),
      frequencyCapPerUser24h: values.get('frequencyCapPerUser24h'), frequencyCapPerUserTotal: values.get('frequencyCapPerUserTotal'),
      dailyImpressionCap: values.get('dailyImpressionCap'), totalImpressionCap: values.get('totalImpressionCap'),
    };
    await perform('create-campaign', 'Draft campaign created.', async () => { await request('/api/admin/sponsor-campaigns', 'POST', payload); form.reset(); });
  }

  async function createInvoice(sponsor: Sponsor, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const amount = amountString(values.get('amount'));
    if (!amount) { setFormError('Enter a valid invoice amount greater than zero.'); return; }
    await perform('invoice-' + sponsor.id, 'Invoice issued.', async () => {
      await request('/api/admin/sponsors/' + encodeURIComponent(sponsor.id) + '/invoices', 'POST', {
        description: values.get('description'), amount, currency: values.get('currency'),
        issuedOn: values.get('issuedOn'), dueOn: values.get('dueOn'), issueNow: true,
      });
      form.reset();
    });
  }

  async function recordPayment(sponsor: Sponsor, invoice: Invoice, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const amount = amountString(values.get('amount'));
    if (!amount || Number(amount) > invoice.balance_minor / 100) { setFormError('Enter a valid amount no greater than the outstanding invoice balance.'); return; }
    await perform('payment-' + invoice.id, 'Bank payment reconciled.', async () => {
      await request('/api/admin/sponsors/' + encodeURIComponent(sponsor.id) + '/invoices/' + encodeURIComponent(invoice.id) + '/payments', 'POST', {
        amount, currency: invoice.currency, bankReference: values.get('bankReference'),
        bankTransactionDate: values.get('bankTransactionDate'), bankTransactionKey: values.get('bankTransactionKey'),
      });
      form.reset();
    });
  }

  async function recordRefund(sponsor: Sponsor, payment: Transaction, remaining: number, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const amount = amountString(values.get('amount'));
    if (!amount || Number(amount) > remaining / 100) { setFormError('Enter a valid refund no greater than the remaining refundable payment.'); return; }
    await perform('refund-' + payment.id, 'Refund recorded.', async () => {
      await request('/api/admin/sponsors/' + encodeURIComponent(sponsor.id) + '/payments/' + encodeURIComponent(payment.id) + '/refunds', 'POST', {
        amount, bankReference: values.get('bankReference'), bankTransactionDate: values.get('bankTransactionDate'),
        bankTransactionKey: values.get('bankTransactionKey'),
      });
      form.reset();
    });
  }

  const buttonClass = 'rounded-lg border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50';
  const primaryClass = 'bg-accent rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';

  return (
    <main className="container py-12">
      <div className="mt-8"><p className="text-accent text-sm font-semibold uppercase tracking-wider">Administration</p><h1 className="mt-2 text-4xl font-extrabold md:text-5xl">Sponsor management</h1><p className="text-text-secondary mt-4 max-w-3xl">Manage sponsor organisations, account access, invoices, bank transfers, refunds and campaign approval. All changes are online-only and recorded by the server.</p></div>
      <div className="mt-8"><AdminNavigation native showContent={false} /></div>\n      <div className="mt-8 flex flex-wrap gap-2"><button type="button" className={tab === 'organisations' ? primaryClass : buttonClass} onClick={() => setTab('organisations')}>Organisations and finance</button><button type="button" className={tab === 'campaigns' ? primaryClass : buttonClass} onClick={() => setTab('campaigns')}>Campaigns</button></div>
      {loading && <p className="text-text-secondary mt-8">Loading sponsor records…</p>}
      {!loading && error && <div role="alert" className="border-border mt-8 rounded-xl border p-5"><p>{error}</p><button type="button" className="text-accent mt-3 underline" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div>}
      {!loading && !error && data && <div className="mt-8 space-y-8">
        {formError && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{formError}</p>}
        {formSuccess && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{formSuccess}</p>}
        {tab === 'organisations' && <>
          <section className="border-border bg-bg-secondary rounded-2xl border p-5"><h2 className="text-2xl font-bold">Create sponsor</h2><p className="text-text-secondary mt-2 text-sm">Record the commercial agreement. Payments are direct bank transfers; this does not initiate a payment.</p>
            <form onSubmit={createSponsor} className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Sponsor name<input name="sponsorName" required minLength={2} maxLength={120} className={inputClass}/></label>
              <label className="text-sm font-medium">Contact email<input name="contactEmail" type="email" maxLength={254} className={inputClass}/></label>
              <label className="text-sm font-medium">Website (HTTPS)<input name="websiteUrl" type="url" className={inputClass}/></label>
              <label className="text-sm font-medium">Agreed amount<input name="agreedAmount" type="number" min="0" max="1000000000" step="0.01" className={inputClass}/></label>
              <label className="text-sm font-medium">Description<textarea name="description" maxLength={500} rows={3} className={inputClass}/></label>
              <label className="text-sm font-medium">Internal notes<textarea name="adminNotes" maxLength={2000} rows={3} className={inputClass}/></label>
              <label className="text-sm font-medium">Start date<input name="startsOn" type="date" className={inputClass}/></label>
              <label className="text-sm font-medium">End date<input name="endsOn" type="date" className={inputClass}/></label>
              <label className="text-sm font-medium">Status<select name="status" defaultValue="draft" className={inputClass}><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option></select></label>
              <label className="text-sm font-medium">Currency<select name="currency" defaultValue="GBP" className={inputClass}><option>GBP</option><option>EUR</option><option>USD</option></select></label>
              <label className="text-sm font-medium">Payment status<select name="paymentStatus" defaultValue="pending" className={inputClass}><option value="pending">Awaiting transfer</option><option value="not_required">No payment required</option></select></label>
              <div className="flex items-end"><button className={primaryClass} type="submit" disabled={busyId !== null}>{busyId === 'create-sponsor' ? 'Creating…' : 'Create sponsor'}</button></div>
            </form>
          </section>
          {data.sponsors.map((sponsor) => {
            const members = membershipsBySponsor.get(sponsor.id) ?? [];
            const financials = data.financialsBySponsor[sponsor.id] ?? { invoices: [], transactions: [] };
            const outstanding = financials.invoices.filter((invoice) => invoice.status !== 'void').reduce((sum, invoice) => sum + invoice.balance_minor, 0);
            const refundTotals = new Map<string, number>();
            for (const transaction of financials.transactions) if (transaction.transaction_type === 'refund' && transaction.refund_of_payment_id) refundTotals.set(transaction.refund_of_payment_id, (refundTotals.get(transaction.refund_of_payment_id) ?? 0) + transaction.amount_minor);
            return <section key={sponsor.id} className="border-border rounded-2xl border p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold">{sponsor.sponsor_name}</h2><p className="text-text-secondary mt-1 text-sm">{sponsor.contact_email ?? 'No contact email'} · {sponsor.website_url ?? 'No website'}</p><p className="text-text-muted mt-1 text-xs">Agreed {money(sponsor.agreed_amount_minor, sponsor.currency)} · Payment {humanize(sponsor.payment_status)} · Outstanding {money(outstanding, sponsor.currency)}</p></div><span className="rounded-full bg-bg-secondary px-3 py-1 text-xs font-semibold">{humanize(sponsor.status)}</span></div>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]"><label className="text-sm font-medium">Sponsor status<select id={'status-' + sponsor.id} defaultValue={sponsor.status} className={inputClass}><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option></select></label><div className="flex items-end"><button type="button" disabled={busyId !== null} className={buttonClass} onClick={() => { const element = document.getElementById('status-' + sponsor.id); if (element instanceof HTMLSelectElement) void perform('status-' + sponsor.id, 'Sponsor status updated.', async () => { await request('/api/admin/sponsors/' + encodeURIComponent(sponsor.id) + '/status', 'PATCH', { status: element.value }); }); }}>Update status</button></div></div>
              <div><h3 className="font-semibold">Sponsor account access</h3><div className="mt-3 space-y-2">{members.map((member) => <div key={member.id} className="border-border rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm font-semibold">{member.display_name ?? member.username ?? 'CathoScroll user'}</p><p className="text-text-muted text-xs">{member.username ? '@' + member.username : member.user_id} · {humanize(member.role)} · {humanize(member.status)}</p></div><div className="flex flex-wrap gap-2">{member.status === 'active' ? <button type="button" className={buttonClass} disabled={busyId !== null} onClick={() => void perform('member-' + member.id, 'Sponsor access suspended.', async () => { await request('/api/admin/sponsors/' + sponsor.id + '/members', 'PATCH', { membershipId: member.id, action: 'suspend' }); })}>Suspend</button> : member.status === 'suspended' ? <button type="button" className={buttonClass} disabled={busyId !== null} onClick={() => void perform('member-' + member.id, 'Sponsor access restored.', async () => { await request('/api/admin/sponsors/' + sponsor.id + '/members', 'PATCH', { membershipId: member.id, action: 'reactivate' }); })}>Reactivate</button> : null}{member.status !== 'revoked' && <button type="button" className={buttonClass} disabled={busyId !== null} onClick={() => void perform('member-' + member.id, 'Sponsor access revoked.', async () => { await request('/api/admin/sponsors/' + sponsor.id + '/members', 'PATCH', { membershipId: member.id, action: 'revoke' }); })}>Revoke</button>}</div></div></div>)}</div>
                <form className="mt-3 grid gap-3 sm:grid-cols-[1fr_180px_auto]" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); void perform('member-add-' + sponsor.id, 'Sponsor access granted.', async () => { await request('/api/admin/sponsors/' + sponsor.id + '/members', 'POST', { email: values.get('email'), role: values.get('role') }); form.reset(); }); }}><label className="text-sm">Existing account email<input name="email" required type="email" className={inputClass}/></label><label className="text-sm">Role<select name="role" defaultValue="owner" className={inputClass}><option value="owner">Owner</option><option value="manager">Manager</option><option value="analyst">Analyst</option></select></label><div className="flex items-end"><button type="submit" disabled={busyId !== null} className={buttonClass}>Grant access</button></div></form>
              </div>
              <div><h3 className="font-semibold">Invoices and bank transfers</h3><form onSubmit={(event) => void createInvoice(sponsor, event)} className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">Invoice description<input name="description" required minLength={2} maxLength={500} className={inputClass}/></label><label className="text-sm">Amount<input name="amount" type="number" required min="0.01" max="1000000000" step="0.01" className={inputClass}/></label><label className="text-sm">Currency<select name="currency" defaultValue={sponsor.currency} className={inputClass}><option>GBP</option><option>EUR</option><option>USD</option></select></label><label className="text-sm">Issue date<input name="issuedOn" type="date" required defaultValue={todayUtc()} className={inputClass}/></label><label className="text-sm">Due date<input name="dueOn" type="date" required defaultValue={addDays(todayUtc(), 14)} className={inputClass}/></label><div className="flex items-end"><button type="submit" disabled={busyId !== null} className={buttonClass}>{busyId === 'invoice-' + sponsor.id ? 'Issuing…' : 'Issue invoice'}</button></div></form>
                {financials.invoices.map((invoice) => <article key={invoice.id} className="border-border mt-3 rounded-xl border p-4"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold">CS-{invoice.issued_on.slice(0,4)}-{String(invoice.invoice_number).padStart(6,'0')}</p><p className="text-text-secondary text-sm">{invoice.description}</p><p className="text-text-muted mt-1 text-xs">{invoice.issued_on} · Due {invoice.due_on} · {humanize(invoice.status)}</p></div><div className="text-right text-sm"><p className="font-semibold">{money(invoice.amount_minor, invoice.currency)}</p><p className="text-text-secondary">Paid {money(invoice.paid_minor, invoice.currency)} · Balance {money(invoice.balance_minor, invoice.currency)}</p></div></div>
                  {invoice.status === 'issued' && invoice.balance_minor > 0 && <form onSubmit={(event) => void recordPayment(sponsor, invoice, event)} className="mt-3 grid gap-2 sm:grid-cols-2"><label className="text-sm">Payment amount<input name="amount" type="number" min="0.01" max={(invoice.balance_minor / 100).toFixed(2)} step="0.01" required className={inputClass}/></label><label className="text-sm">Bank reference<input name="bankReference" maxLength={120} className={inputClass}/></label><label className="text-sm">Transaction date<input name="bankTransactionDate" type="date" className={inputClass}/></label><label className="text-sm">Unique bank transaction key<input name="bankTransactionKey" maxLength={160} className={inputClass}/></label><div><button type="submit" className={buttonClass} disabled={busyId !== null}>Reconcile transfer</button></div></form>}
                  {financials.transactions.filter((transaction) => transaction.invoice_id === invoice.id).map((transaction) => <div key={transaction.id} className="border-border mt-3 border-t pt-3"><div className="flex flex-wrap justify-between gap-2 text-sm"><span>{humanize(transaction.transaction_type)} · {transaction.bank_reference ?? 'No reference'} · {transaction.bank_transaction_date ?? transaction.received_at.slice(0,10)}</span><strong>{money(transaction.amount_minor, transaction.currency)}</strong></div>{transaction.transaction_type === 'payment' && (transaction.amount_minor - (refundTotals.get(transaction.id) ?? 0)) > 0 && <form onSubmit={(event) => void recordRefund(sponsor, transaction, transaction.amount_minor - (refundTotals.get(transaction.id) ?? 0), event)} className="mt-2 grid gap-2 sm:grid-cols-2"><label className="text-sm">Refund amount<input name="amount" type="number" required min="0.01" max={((transaction.amount_minor - (refundTotals.get(transaction.id) ?? 0)) / 100).toFixed(2)} step="0.01" className={inputClass}/></label><label className="text-sm">Refund bank reference<input name="bankReference" maxLength={120} className={inputClass}/></label><label className="text-sm">Refund transaction date<input name="bankTransactionDate" type="date" className={inputClass}/></label><label className="text-sm">Unique bank transaction key<input name="bankTransactionKey" maxLength={160} className={inputClass}/></label><div><button type="submit" disabled={busyId !== null} className={buttonClass}>Record refund</button></div></form>}</div>)}
                </article>)}
              </div>
            </section>;
          })}
        </>}
        {tab === 'campaigns' && <>
          <section className="border-border bg-bg-secondary rounded-2xl border p-5"><h2 className="text-2xl font-bold">Create draft campaign</h2><p className="text-text-secondary mt-2 text-sm">Campaigns require approval and an eligible active sponsor with reconciled payment before delivery.</p>
            <form onSubmit={createCampaign} className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Sponsor<select name="sponsorId" required defaultValue="" className={inputClass}><option value="" disabled>Select sponsor</option>{data.sponsors.map((sponsor) => <option key={sponsor.id} value={sponsor.id}>{sponsor.sponsor_name} · {humanize(sponsor.status)} / {humanize(sponsor.payment_status)}</option>)}</select></label>
              <label className="text-sm font-medium">Campaign name<input name="campaignName" required minLength={2} maxLength={120} className={inputClass}/></label>
              <label className="text-sm font-medium">Headline<input name="headline" required minLength={2} maxLength={100} className={inputClass}/></label>
              <label className="text-sm font-medium">Call-to-action label<input name="ctaLabel" defaultValue="Learn more" maxLength={32} className={inputClass}/></label>
              <label className="text-sm font-medium sm:col-span-2">Message<textarea name="body" required minLength={2} maxLength={500} rows={3} className={inputClass}/></label>
              <label className="text-sm font-medium">Image URL (HTTPS)<input name="imageUrl" type="url" className={inputClass}/></label>
              <label className="text-sm font-medium">Destination URL (HTTPS)<input name="destinationUrl" type="url" required className={inputClass}/></label>
              <label className="text-sm font-medium">Start date<input name="startsOn" type="date" required defaultValue={todayUtc()} className={inputClass}/></label>
              <label className="text-sm font-medium">End date<input name="endsOn" type="date" required defaultValue={addDays(todayUtc(),30)} className={inputClass}/></label>
              <label className="text-sm font-medium">Category slugs<input name="targetCategorySlugs" placeholder="Blank means all categories" className={inputClass}/></label>
              <label className="text-sm font-medium">Placement weight<input name="placementWeight" type="number" min="1" max="1000" required defaultValue="1" className={inputClass}/></label>
              <label className="text-sm font-medium">Per-user cap / 24h<input name="frequencyCapPerUser24h" type="number" min="1" max="25" required defaultValue="1" className={inputClass}/></label>
              <label className="text-sm font-medium">Per-user cap / 180 days<input name="frequencyCapPerUserTotal" type="number" min="1" max="50" required defaultValue="3" className={inputClass}/></label>
              <label className="text-sm font-medium">Daily viewable cap<input name="dailyImpressionCap" type="number" min="1" className={inputClass}/></label>
              <label className="text-sm font-medium">Lifetime viewable cap<input name="totalImpressionCap" type="number" min="1" className={inputClass}/></label>
              <div className="sm:col-span-2"><button type="submit" disabled={busyId !== null || data.sponsors.length === 0} className={primaryClass}>{busyId === 'create-campaign' ? 'Creating…' : 'Create draft campaign'}</button></div>
            </form>
          </section>
          <section><h2 className="text-2xl font-bold">Campaign inventory</h2><p className="text-text-secondary mt-1 text-sm">Performance {data.analyticsFrom} to {data.analyticsTo}. Approval requires an active or scheduled sponsor and received or waived payment.</p>
            <div className="mt-4 space-y-3">{data.campaigns.map((campaign) => { const metric = metrics.get(campaign.id); const eligible = ['active','scheduled'].includes(campaign.sponsor_status) && ['received','not_required'].includes(campaign.sponsor_payment_status); const actions: Array<{action:'approve'|'pause'|'resume'|'complete'|'reject';label:string}> = campaign.status === 'pending_approval' || campaign.status === 'draft' ? [{action:'approve',label:'Approve'},{action:'reject',label:'Reject'}] : campaign.status === 'approved' ? [{action:'pause',label:'Pause'},{action:'complete',label:'Complete'}] : campaign.status === 'paused' ? [{action:'resume',label:'Resume'},{action:'complete',label:'Complete'}] : []; return <article key={campaign.id} className="border-border rounded-xl border p-4"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{campaign.campaign_name}</h3><p className="text-text-secondary text-sm">{campaign.sponsor_name} · {humanize(campaign.status)}</p><p className="text-text-muted mt-1 text-xs">{campaign.starts_on} - {campaign.ends_on} · Weight {campaign.placement_weight}</p></div><div className="flex flex-wrap gap-2">{actions.map(({action,label}) => <button key={action} type="button" disabled={busyId !== null || (action === 'approve' && !eligible)} className={buttonClass} onClick={() => void perform('campaign-' + campaign.id, 'Campaign ' + humanize(action).toLowerCase() + 'd.', async () => { await request('/api/admin/sponsor-campaigns/' + encodeURIComponent(campaign.id), 'PATCH', {action}); })}>{label}</button>)}</div></div>{!eligible && (campaign.status === 'draft' || campaign.status === 'pending_approval') && <p className="text-text-secondary mt-2 text-xs">Approval unavailable: sponsor must be active or scheduled and payment must be received or not required.</p>}<p className="text-text-secondary mt-3 text-sm">{campaign.headline}</p><div className="mt-3 grid grid-cols-3 gap-3 text-sm"><div><p className="text-text-muted text-xs">Viewable impressions</p><strong>{(metric?.viewable_impressions ?? 0).toLocaleString('en-GB')}</strong></div><div><p className="text-text-muted text-xs">Clicks</p><strong>{(metric?.clicks ?? 0).toLocaleString('en-GB')}</strong></div><div><p className="text-text-muted text-xs">CTR</p><strong>{(metric?.click_through_rate ?? 0).toFixed(2)}%</strong></div></div></article>; })}{data.campaigns.length === 0 && <p className="border-border rounded-xl border p-5 text-sm">No campaigns created.</p>}</div>
          </section>
        </>}
      </div>}
    </main>
  );
}
