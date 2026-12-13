import { useCallback, useEffect, useState } from 'react';
import { createClient } from './supabase';
import { siteConfig } from '@/lib/constants';

type AnalyticsPeriod = '7d' | '30d' | '90d' | '180d';
type AnalyticsData = {
  totals: Record<string, number>;
  categories: Array<{ slug: string; name: string; topic_count: number; impressions: number; viewable_impressions: number }>;
  topics: Array<{ id: string; slug: string; question: string; category_slug: string; impressions: number; viewable_impressions: number; active_duration_ms: number }>;
  sponsors: Array<{ id: string; sponsor_name: string; status: string; campaign_count: number; viewable_impressions: number; clicks: number }>;
  comments: Array<{ id: number; topic_id: string; topic_question: string | null; created_at: string; impressions: number; viewable_impressions: number; active_duration_ms: number; skips: number; opens: number; likes: number; replies: number }>;
};
type AnalyticsResponse = { period?: AnalyticsPeriod; overview?: AnalyticsData; series?: Array<{ event_date: string; topic_impressions: number; sponsor_viewable_impressions: number; comment_impressions: number }>; error?: string };

const periods: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }, { value: '90d', label: '90 days' }, { value: '180d', label: '180 days' },
];
const format = (value: number) => new Intl.NumberFormat('en-GB').format(value);

export function NativeAdminAnalytics({ userId }: { userId: string | null }) {
  const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [series, setSeries] = useState<AnalyticsResponse['series']>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([userId, period, attempt]);
  const loading = Boolean(userId) && loadedKey !== requestKey;
  const error = !userId ? 'Sign in with an administrator account to view analytics.' : loadError?.key === requestKey ? loadError.message : '';

  const fetcher = useCallback(async (selectedPeriod: AnalyticsPeriod, signal: AbortSignal) => {
    const { data: session, error: sessionError } = await createClient().auth.getSession();
    if (sessionError) throw sessionError;
    const token = session.session?.access_token;
    if (!token) throw new Error('Sign in again to access analytics.');
    const response = await fetch(new URL('/api/admin/analytics/native?period=' + selectedPeriod, siteConfig.url), {
      headers: { Authorization: 'Bearer ' + token },
      credentials: 'omit',
      cache: 'no-store',
      signal,
    });
    const result = await response.json() as AnalyticsResponse;
    if (!response.ok || !result.overview || !Array.isArray(result.series)) {
      throw new Error(result.error ?? 'Unable to load analytics.');
    }
    return result;
  }, []);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    let active = true;
    fetcher(period, controller.signal).then((result) => {
      if (!active) return;
      setData(result.overview ?? null);
      setSeries(result.series ?? []);
    }).catch((cause: unknown) => {
      if (!active || (cause instanceof DOMException && cause.name === 'AbortError')) return;
      setLoadError({ key: requestKey, message: cause instanceof Error ? cause.message : 'Unable to load analytics.' });
    }).finally(() => { if (active) setLoadedKey(requestKey); });
    return () => { active = false; controller.abort(); };
  }, [userId, period, attempt, fetcher, requestKey]);

  const totals = data?.totals;
  const metrics: Array<[string, string]> = [
    ['Topic impressions', 'topic_impressions'],
    ['Viewable topic impressions', 'topic_viewable_impressions'],
    ['Sponsor viewable impressions', 'sponsor_viewable_impressions'],
    ['Sponsor clicks', 'sponsor_clicks'],
    ['Comment-card impressions', 'comment_card_impressions'],
    ['Unique feed viewers', 'unique_feed_viewers'],
    ['Topic likes', 'topic_likes'],
    ['Bookmarks', 'bookmarks'],
    ['Completed topics', 'completed_topics'],
    ['Comments created', 'comments_created'],
  ];

  return (
    <main className="container py-12">
      <div className="mt-8">
        <h1 className="mt-2 text-4xl font-extrabold md:text-5xl">Analytics</h1>
        <p className="text-text-secondary mt-3 max-w-3xl">Learning activity, community engagement and sponsored delivery. Data is loaded live and is not stored in the offline cache.</p>
      </div>
      <div className="mt-8 flex flex-wrap gap-2" aria-label="Analytics date range">
        {periods.map((item) => <button key={item.value} type="button" aria-pressed={period === item.value} onClick={() => setPeriod(item.value)}
          className={`rounded-lg border px-4 py-2 text-sm font-medium ${period === item.value ? 'border-accent bg-accent text-white' : 'border-border'}`}>{item.label}</button>)}
      </div>
      {loading && <div className="text-text-secondary mt-8">Loading analytics…</div>}
      {!loading && error && <div role="alert" className="border-border mt-8 rounded-xl border p-5"><p>{error}</p><button type="button" className="text-accent mt-3 underline" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div>}
      {!loading && !error && data && (
        <>
          <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {metrics.map(([label, key]) => <article key={key} className="border-border rounded-xl border p-4">
              <p className="text-text-secondary text-sm">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums">{format(totals?.[key] ?? 0)}</p>
            </article>)}
          </section>
          <section className="mt-10">
            <h2 className="text-2xl font-bold">Category performance</h2>
            <div className="mt-4 space-y-2">{data.categories.map((item) => <article key={item.slug} className="border-border flex flex-wrap justify-between gap-3 rounded-xl border p-4">
              <div><h3 className="font-semibold">{item.name}</h3><p className="text-text-muted text-xs">{format(item.topic_count)} topics</p></div>
              <div className="text-right text-sm"><p className="font-semibold tabular-nums">{format(item.impressions)} impressions</p><p className="text-text-muted">{format(item.viewable_impressions)} viewable</p></div>
            </article>)}</div>
          </section>
          <section className="mt-10">
            <h2 className="text-2xl font-bold">Topic performance</h2>
            <div className="mt-4 space-y-2">{data.topics.slice(0, 100).map((item) => <article key={item.id} className="border-border rounded-xl border p-4">
              <h3 className="font-semibold">{item.question}</h3><p className="text-text-muted mt-1 text-xs">{item.category_slug}</p>
              <p className="mt-2 text-sm tabular-nums">{format(item.impressions)} impressions · {format(item.viewable_impressions)} viewable · {Math.round(item.active_duration_ms / 1000)} sec active</p>
            </article>)}</div>
          </section>
          <section className="mt-10">
            <h2 className="text-2xl font-bold">Sponsor performance</h2>
            <div className="mt-4 space-y-2">{data.sponsors.map((item) => <article key={item.id} className="border-border flex flex-wrap justify-between gap-3 rounded-xl border p-4">
              <div><h3 className="font-semibold">{item.sponsor_name}</h3><p className="text-text-muted text-xs">{item.status} · {format(item.campaign_count)} campaigns</p></div>
              <p className="text-sm tabular-nums">{format(item.viewable_impressions)} viewable · {format(item.clicks)} clicks</p>
            </article>)}</div>
          </section>
          <section className="mt-10">
            <h2 className="text-2xl font-bold">Comment performance</h2>
            <div className="mt-4 space-y-2">{data.comments.map((item) => <article key={item.id} className="border-border rounded-xl border p-4">
              <h3 className="font-semibold">{item.topic_question ?? 'Comment #' + item.id}</h3>
              <p className="text-text-muted mt-1 text-xs">{item.created_at.slice(0, 10)} · Topic {item.topic_id}</p>
              <p className="mt-2 text-sm tabular-nums">{format(item.impressions)} impressions · {format(item.viewable_impressions)} viewable · {Math.round(item.active_duration_ms / 1000)} sec active</p>
              <p className="text-text-secondary mt-1 text-xs">{format(item.opens)} opens · {format(item.likes)} likes · {format(item.replies)} replies · {format(item.skips)} skips</p>
            </article>)}</div>
          </section>
          <section className="mt-10">
            <h2 className="text-2xl font-bold">Daily activity</h2>
            <div className="mt-4 space-y-2">{(series ?? []).map((day) => <article key={day.event_date} className="border-border grid grid-cols-2 gap-2 rounded-xl border p-3 text-sm sm:grid-cols-4">
              <strong>{day.event_date}</strong><span>Topics: {format(day.topic_impressions)}</span><span>Sponsors: {format(day.sponsor_viewable_impressions)}</span><span>Comments: {format(day.comment_impressions)}</span>
            </article>)}</div>
          </section>
        </>
      )}
    </main>
  );
}
