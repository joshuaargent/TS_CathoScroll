import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createClient } from './supabase';
import { siteConfig } from '@/lib/constants';

type Organization = { id: string; sponsor_name: string; status: string; payment_status: string; agreed_amount_minor: number | null; currency: string; role: 'owner' | 'manager' | 'analyst' };
type Campaign = { id: string; sponsor_id: string; campaign_name: string; headline: string; body: string; image_url: string | null; destination_url: string; cta_label: string; starts_on: string; ends_on: string; target_category_slugs: string[]; target_topic_ids: string[]; status: string; created_at: string };
type Financials = { invoices: Array<{ id: string; invoice_number: number; description: string; amount_minor: number; currency: string; issued_on: string; due_on: string; status: string; paid_minor: number; balance_minor: number }>; transactions: Array<{ id: string; invoice_id: string; transaction_type: 'payment' | 'refund'; amount_minor: number; currency: string; bank_reference: string | null; bank_transaction_date: string | null; received_at: string }> };
type Metric = { campaign_id: string; viewable_impressions: number; clicks: number; click_through_rate: number };
type PortalData = { organizations: Organization[]; campaigns: Campaign[]; analyticsBySponsor: Record<string, { campaigns: Metric[] }>; financialsBySponsor: Record<string, Financials>; error?: string };

const humanize = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const money = (minor: number | null, currency: string) => minor === null ? 'Not specified' : new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(minor / 100);
const dateAfter = (date: string, days: number) => { const value = new Date(date + 'T00:00:00.000Z'); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10); };

export function NativeSponsorPortal({ userId }: { userId: string | null }) {
  const [data, setData] = useState<PortalData | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [loadedKey, setLoadedKey] = useState('');
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const today = new Date().toISOString().slice(0, 10);
  const requestKey = JSON.stringify([userId, attempt]);
  const loading = Boolean(userId) && loadedKey !== requestKey;
  const error = !userId ? 'Sign in to access the sponsor portal.' : loadError?.key === requestKey ? loadError.message : '';
  const [form, setForm] = useState({ campaignName: '', headline: '', body: '', imageUrl: '', destinationUrl: '', ctaLabel: 'Learn more', startsOn: today, endsOn: dateAfter(today, 30), targetCategorySlugs: '', targetTopicIds: '' });

  const getToken = useCallback(async () => {
    const { data: session, error: sessionError } = await createClient().auth.getSession();
    if (sessionError) throw sessionError;
    if (!session.session?.access_token) throw new Error('Sign in again to access the sponsor portal.');
    return session.session.access_token;
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    const token = await getToken();
    const response = await fetch(new URL('/api/sponsor/native', siteConfig.url), { headers: { Authorization: 'Bearer ' + token }, credentials: 'omit', cache: 'no-store', signal });
    const result = await response.json() as PortalData;
    if (!response.ok || !Array.isArray(result.organizations) || !Array.isArray(result.campaigns)) throw new Error(result.error ?? 'Unable to load sponsor portal.');
    return result;
  }, [getToken]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    let active = true;
    load(controller.signal).then((result) => {
      if (!active) return;
      setLoadError(null);
      setData(result);
      setSelectedId((current) => result.organizations.some((item) => item.id === current) ? current : result.organizations[0]?.id ?? '');
    }).catch((cause: unknown) => {
      if (!active || (cause instanceof DOMException && cause.name === 'AbortError')) return;
      setLoadError({ key: requestKey, message: cause instanceof Error ? cause.message : 'Unable to load sponsor portal.' });
    }).finally(() => { if (active) setLoadedKey(requestKey); });
    return () => { active = false; controller.abort(); };
  }, [userId, attempt, load, requestKey]);

  const organization = data?.organizations.find((item) => item.id === selectedId) ?? data?.organizations[0];
  const campaigns = data?.campaigns.filter((item) => item.sponsor_id === organization?.id) ?? [];
  const analytics = organization ? data?.analyticsBySponsor[organization.id] : undefined;
  const financials = organization ? data?.financialsBySponsor[organization.id] : undefined;
  const canManage = organization?.role === 'owner' || organization?.role === 'manager';
  const metrics = new Map((analytics?.campaigns ?? []).map((item) => [item.campaign_id, item]));
  const inputClass = 'border-border bg-bg-primary mt-2 w-full rounded-lg border px-3 py-2.5 text-sm';
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  async function submitCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organization || !canManage || submitting) return;
    setSubmitting(true); setFormError(''); setSuccess('');
    try {
      const token = await getToken();
      const response = await fetch(new URL(editingCampaignId ? '/api/sponsor/campaigns/' + encodeURIComponent(editingCampaignId) : '/api/sponsor/campaigns', siteConfig.url), {
        method: editingCampaignId ? 'PATCH' : 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          sponsorId: organization.id, campaignName: form.campaignName, headline: form.headline, body: form.body,
          imageUrl: form.imageUrl || null, destinationUrl: form.destinationUrl, ctaLabel: form.ctaLabel,
          startsOn: form.startsOn, endsOn: form.endsOn,
          targetCategorySlugs: form.targetCategorySlugs.split(',').map((item) => item.trim()).filter(Boolean),
          targetTopicIds: form.targetTopicIds.split(',').map((item) => item.trim()).filter(Boolean),
        }),
      });
      const result = await response.json() as { error?: string; campaign?: { campaign_name?: string } };
      if (!response.ok) throw new Error(result.error ?? 'Unable to submit campaign.');
      setSuccess(editingCampaignId ? 'Campaign changes submitted for administrator review.' : (result.campaign?.campaign_name ?? 'Campaign') + ' submitted for administrator approval.');
      setEditingCampaignId(null);
      setForm({ campaignName: '', headline: '', body: '', imageUrl: '', destinationUrl: '', ctaLabel: 'Learn more', startsOn: today, endsOn: dateAfter(today, 30), targetCategorySlugs: '', targetTopicIds: '' });
      setAttempt((value) => value + 1);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Unable to submit campaign.');
    } finally { setSubmitting(false); }
  }

  return (
    <main className="container py-12">
      <div><p className="text-accent text-sm font-semibold tracking-wider uppercase">Partner area</p><h1 className="mt-2 text-4xl font-extrabold md:text-5xl">Sponsor portal</h1><p className="text-text-secondary mt-4 max-w-3xl">Manage campaign submissions and review aggregate delivery performance for sponsor organisations linked to your account.</p></div>
      {loading && <p className="text-text-secondary mt-8">Loading sponsor portal…</p>}
      {!loading && error && <div role="alert" className="border-border mt-8 rounded-xl border p-5"><p>{error}</p><button type="button" onClick={() => setAttempt((value) => value + 1)} className="text-accent mt-3 underline">Retry</button></div>}
      {!loading && !error && data && !data.organizations.length && <div className="border-border mt-8 rounded-2xl border p-8 text-center"><h2 className="text-xl font-bold">No sponsor organisation linked</h2><p className="text-text-secondary mt-2 text-sm">Your CathoScroll account does not currently have sponsor access.</p></div>}
      {!loading && !error && organization && <div className="mt-8 space-y-8">
        {data && data.organizations.length > 1 && <label className="block max-w-md text-sm font-semibold">Sponsor organisation<select className={inputClass} value={organization.id} onChange={(event) => setSelectedId(event.target.value)}>{data.organizations.map((item) => <option key={item.id} value={item.id}>{item.sponsor_name}</option>)}</select></label>}
        <section className="border-border bg-bg-secondary/40 rounded-2xl border p-5"><p className="text-text-muted text-xs font-semibold uppercase">Organisation</p><h2 className="mt-1 text-2xl font-bold">{organization.sponsor_name}</h2><p className="text-text-secondary mt-1 text-sm">Access role: {humanize(organization.role)} · Account status: {humanize(organization.status)}</p><p className="mt-3 text-sm">Agreed amount: <strong>{money(organization.agreed_amount_minor, organization.currency)}</strong> · Payment: {humanize(organization.payment_status)}</p></section>
        {canManage && <section className="border-border bg-bg-secondary rounded-2xl border p-5"><h2 className="text-2xl font-bold">{editingCampaignId ? 'Edit campaign submission' : 'Submit a campaign'}</h2><p className="text-text-secondary mt-2 text-sm">Campaigns require administrator review and do not appear in the feed until approved and payment requirements are met.</p>
          <form onSubmit={submitCampaign} className="mt-5 space-y-4">
            <label className="block text-sm font-medium">Campaign name<input required minLength={2} maxLength={120} className={inputClass} value={form.campaignName} onChange={(event) => update('campaignName', event.target.value)} /></label>
            <label className="block text-sm font-medium">Headline<input required minLength={2} maxLength={100} className={inputClass} value={form.headline} onChange={(event) => update('headline', event.target.value)} /></label>
            <label className="block text-sm font-medium">Message<textarea required minLength={2} maxLength={500} rows={4} className={inputClass} value={form.body} onChange={(event) => update('body', event.target.value)} /></label>
            <label className="block text-sm font-medium">Image URL (HTTPS)<input type="url" className={inputClass} value={form.imageUrl} onChange={(event) => update('imageUrl', event.target.value)} /></label>
            <label className="block text-sm font-medium">Destination URL (HTTPS)<input type="url" required className={inputClass} value={form.destinationUrl} onChange={(event) => update('destinationUrl', event.target.value)} /></label>
            <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium">Button label<input required minLength={2} maxLength={32} className={inputClass} value={form.ctaLabel} onChange={(event) => update('ctaLabel', event.target.value)} /></label><label className="block text-sm font-medium">Start date<input type="date" required className={inputClass} value={form.startsOn} onChange={(event) => update('startsOn', event.target.value)} /></label><label className="block text-sm font-medium">End date<input type="date" required min={form.startsOn} className={inputClass} value={form.endsOn} onChange={(event) => update('endsOn', event.target.value)} /></label></div>
            <label className="block text-sm font-medium">Category targeting (optional)<input className={inputClass} value={form.targetCategorySlugs} onChange={(event) => update('targetCategorySlugs', event.target.value)} placeholder="Comma-separated category slugs" /></label>
            <label className="block text-sm font-medium">Topic targeting (optional)<input className={inputClass} value={form.targetTopicIds} onChange={(event) => update('targetTopicIds', event.target.value)} placeholder="Comma-separated topic IDs" /></label>
            {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}{success && <p role="status" className="text-sm text-emerald-700">{success}</p>}
            <button type="submit" disabled={submitting} className="bg-accent rounded-lg px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Submitting…' : editingCampaignId ? 'Submit changes for review' : 'Submit campaign for review'}</button>{editingCampaignId && <button type="button" onClick={() => { setEditingCampaignId(null); setForm({ campaignName: '', headline: '', body: '', imageUrl: '', destinationUrl: '', ctaLabel: 'Learn more', startsOn: today, endsOn: dateAfter(today, 30), targetCategorySlugs: '', targetTopicIds: '' }); }} className="border-border ml-3 rounded-lg border px-5 py-2.5 text-sm font-semibold">Cancel editing</button>}
          </form>
        </section>}
        <section><h2 className="text-2xl font-bold">Invoices and payments</h2><p className="text-text-secondary mt-1 text-sm">Your organisation’s invoices and recorded bank transfers.</p>
          {!financials?.invoices.length ? <p className="border-border mt-4 rounded-xl border p-5 text-sm">No invoices yet.</p> : <div className="mt-4 space-y-3">{financials.invoices.map((invoice) => <article key={invoice.id} className="border-border rounded-xl border p-5"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">CS-{invoice.issued_on.slice(0, 4)}-{String(invoice.invoice_number).padStart(6, '0')}</h3><p className="text-text-secondary mt-1 text-sm">{invoice.description}</p><p className="text-text-muted mt-1 text-xs">Issued {invoice.issued_on} · Due {invoice.due_on} · {humanize(invoice.status)}</p></div><div className="text-right text-sm"><strong>{money(invoice.amount_minor, invoice.currency)}</strong><p className="text-text-secondary mt-1">Outstanding: {money(invoice.balance_minor, invoice.currency)}</p></div></div>{financials.transactions.filter((transaction) => transaction.invoice_id === invoice.id).map((transaction) => <p key={transaction.id} className="text-text-secondary mt-3 text-xs">{humanize(transaction.transaction_type)} · {transaction.bank_reference || 'No bank reference'} · {money(transaction.amount_minor, transaction.currency)}</p>)}</article>)}</div>}
        </section>
        <section><h2 className="text-2xl font-bold">Campaign performance</h2><p className="text-text-secondary mt-1 text-sm">Aggregate reporting for the last 30 days. Individual user identities are never shared.</p>
          {!campaigns.length ? <p className="border-border mt-4 rounded-xl border p-5 text-sm">No campaigns yet.</p> : <div className="mt-4 space-y-3">{campaigns.map((campaign) => { const metric = metrics.get(campaign.id); return <article key={campaign.id} className="border-border rounded-xl border p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{campaign.campaign_name}</h3><p className="text-text-secondary mt-1 text-sm">{campaign.headline}</p></div>{canManage && ['draft', 'pending_approval', 'rejected'].includes(campaign.status) && <button type="button" onClick={() => { setEditingCampaignId(campaign.id); setSelectedId(campaign.sponsor_id); setForm({ campaignName: campaign.campaign_name, headline: campaign.headline, body: campaign.body, imageUrl: campaign.image_url ?? '', destinationUrl: campaign.destination_url, ctaLabel: campaign.cta_label, startsOn: campaign.starts_on, endsOn: campaign.ends_on, targetCategorySlugs: campaign.target_category_slugs.join(', '), targetTopicIds: campaign.target_topic_ids.join(', ') }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="border-border rounded-lg border px-3 py-2 text-xs font-semibold">Edit submission</button>}</div><p className="text-text-muted mt-2 text-xs">{campaign.starts_on} - {campaign.ends_on} · {humanize(campaign.status)}</p><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3"><div><p className="text-text-muted text-xs">Viewable impressions</p><p className="font-semibold tabular-nums">{(metric?.viewable_impressions ?? 0).toLocaleString('en-GB')}</p></div><div><p className="text-text-muted text-xs">Clicks</p><p className="font-semibold tabular-nums">{(metric?.clicks ?? 0).toLocaleString('en-GB')}</p></div><div><p className="text-text-muted text-xs">Measured CTR</p><p className="font-semibold tabular-nums">{(metric?.click_through_rate ?? 0).toFixed(2)}%</p></div></div></article>; })}</div>}
        </section>
      </div>}
    </main>
  );
}
