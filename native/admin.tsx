import { useCallback, useEffect, useState } from 'react';
import { AdminAppealList } from '@/components/admin/AdminAppealList';
import { AdminContentManager, type AdminContentCategory, type AdminContentTopic } from '@/components/admin/AdminContentManager';
import { AdminNavigation } from '@/components/admin/AdminNavigation';
import { AdminReportList } from '@/components/admin/AdminReportList';
import type { AdminCommentBanAppeal, AdminCommentReport } from '@/lib/moderation/types';
import { siteConfig } from '@/lib/constants';
import { createClient } from './supabase';
import { NativeGridSkeleton } from './skeletons';

type AdminSection = 'dashboard' | 'reports' | 'appeals' | 'content' | 'audit';

type AdminAuditEntry = { id: number; actor_user_id: string; action: string; target_type: string; target_id: string; target_user_id: string | null; details: Record<string, unknown>; created_at: string };

type AdminResponse = {
  adminUserId?: string;
  reports?: AdminCommentReport[];
  appeals?: AdminCommentBanAppeal[];
  items?: AdminCommentReport[] | AdminCommentBanAppeal[];
  hasNext?: boolean;
  categories?: AdminContentCategory[];
  topics?: AdminContentTopic[];
  auditEntries?: AdminAuditEntry[];
  nextCursor?: number | null;
  error?: string;
};

export function NativeAdmin({
  userId,
  section,
  page,
}: {
  userId: string | null;
  section: AdminSection;
  page: number;
}) {
  const [reports, setReports] = useState<AdminCommentReport[]>([]);
  const [appeals, setAppeals] = useState<AdminCommentBanAppeal[]>([]);
  const [adminUserId, setAdminUserId] = useState('');
  const [hasNext, setHasNext] = useState(false);
  const [categories, setCategories] = useState<AdminContentCategory[]>([]);
  const [topics, setTopics] = useState<AdminContentTopic[]>([]);
  const [auditEntries, setAuditEntries] = useState<AdminAuditEntry[]>([]);
  const [nextAuditCursor, setNextAuditCursor] = useState<number | null>(null);
  const [auditBefore, setAuditBefore] = useState<number | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [historyBusy, setHistoryBusy] = useState<'undo' | 'redo' | null>(null);
  const [historyError, setHistoryError] = useState('');
  const requestKey = JSON.stringify([userId, section, page, attempt, auditBefore]);
  const loading = Boolean(userId) && loadedKey !== requestKey;
  const error = !userId
    ? 'Sign in with an administrator account to use moderation tools.'
    : loadError?.key === requestKey
      ? loadError.message
      : '';

  const fetcher = useCallback<typeof fetch>(async (input, init) => {
    const { data, error: sessionError } = await createClient().auth.getSession();
    if (sessionError) throw sessionError;
    const token = data.session?.access_token;
    if (!token) throw new Error('Sign in again to access admin tools.');

    const requestUrl =
      typeof input === 'string'
        ? new URL(input, siteConfig.url)
        : input instanceof URL
          ? input
          : new URL(input.url);
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return globalThis.fetch(requestUrl, {
      ...init,
      headers,
      credentials: 'omit',
    });
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    async function load() {
      try {
        const params = new URLSearchParams({ section, page: String(page) });
        if (section === 'audit' && auditBefore !== null) params.set('before', String(auditBefore));
        const response = section === 'content'
          ? await fetcher('/api/admin/content')
          : section === 'audit'
            ? await fetcher(`/api/admin/audit/native${auditBefore === null ? '' : `?before=${auditBefore}`}`)
            : await fetcher(`/api/admin/native?${params.toString()}`);
        const result = (await response.json()) as AdminResponse;
        if (!response.ok) {
          throw new Error(
            result.error ??
              (response.status === 403
                ? 'This account does not have administrator access.'
                : 'Unable to load moderation tools.')
          );
        }
        if (!active) return;
        setLoadError(null);
        if (section === 'content') {
          if (!Array.isArray(result.categories) || !Array.isArray(result.topics)) {
            throw new Error('The content library returned invalid data.');
          }
          setCategories(result.categories);
          setTopics(result.topics);
          setReports([]);
          setAppeals([]);
        } else if (section === 'audit') {
          if (!Array.isArray(result.auditEntries)) throw new Error('The audit log returned invalid data.');
          setAuditEntries(result.auditEntries);
          setNextAuditCursor(typeof result.nextCursor === 'number' ? result.nextCursor : null);
          setReports([]);
          setAppeals([]);
        } else if (section === 'dashboard') {
          if (!Array.isArray(result.reports) || !Array.isArray(result.appeals)) {
            throw new Error('The moderation dashboard returned invalid data.');
          }
          setReports(result.reports);
          setAppeals(result.appeals);
        } else if (section === 'reports') {
          if (!Array.isArray(result.items)) throw new Error('The report list returned invalid data.');
          setReports(result.items as AdminCommentReport[]);
          setAppeals([]);
        } else {
          if (!Array.isArray(result.items)) throw new Error('The appeal list returned invalid data.');
          setAppeals(result.items as AdminCommentBanAppeal[]);
          setReports([]);
        }
        setAdminUserId(result.adminUserId ?? userId ?? '');
        setHasNext(Boolean(result.hasNext));
      } catch (cause) {
        console.error('Unable to load native moderation tools:', cause);
        if (active) {
          setLoadError({
            key: requestKey,
            message: cause instanceof Error ? cause.message : 'Unable to load moderation tools.',
          });
        }
      } finally {
        if (active) setLoadedKey(requestKey);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [userId, section, page, fetcher, attempt, requestKey, auditBefore]);

  useEffect(() => {
    const retry = () => setAttempt((value) => value + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  async function applyModerationHistory(direction: 'undo' | 'redo') {
    if (historyBusy) return;
    setHistoryBusy(direction);
    setHistoryError('');
    try {
      const response = await fetcher('/api/admin/moderation-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction }),
      });
      const result = await response.json() as { changed?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error ?? `Unable to ${direction} report review.`);
      if (!result.changed) {
        setHistoryError(direction === 'undo'
          ? 'There is no report review to undo.'
          : 'There is no report review to redo.');
        return;
      }
      setAttempt((value) => value + 1);
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : 'Unable to update moderation history.');
    } finally {
      setHistoryBusy(null);
    }
  }

  const title =
    section === 'reports'
      ? 'Comment reports'
      : section === 'appeals'
        ? 'Comment-ban appeals'
        : section === 'content'
          ? 'Content library'
          : section === 'audit'
            ? 'Administrator audit log'
            : 'Admin dashboard';

  return (
    <main className="container py-12">
      <div className="mt-8">
        <h1 className="mt-2 text-4xl font-extrabold md:text-5xl">{title}</h1>
        <p className="text-text-secondary mt-3 max-w-3xl">
          {section === 'content'
            ? 'Create, edit, organise, publish, and maintain the shared learning library.'
            : section === 'audit'
              ? 'Append-only records of administrator moderation, role changes and security actions. This area is restricted to the CathoScroll owner.'
              : 'Review private reports, comment-ban appeals, and user comment restrictions. All privileged actions are verified by the server.'}
        </p>
      </div>
      <div className="mt-8">
        <AdminNavigation native />
      </div>

      {loading && <NativeGridSkeleton label="Loading moderation data" />}
      {!loading && error && (
        <div role="alert" className="border-border rounded-xl border p-5">
          <p>{error}</p>
          {userId && (
            <button
              type="button"
              className="text-accent mt-3 underline"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Retry
            </button>
          )}
        </div>
      )}

      {!loading && !error && section === 'dashboard' && (
        <>
          <section className="mb-8">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void applyModerationHistory('undo')} disabled={historyBusy !== null}
                className="border-border rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
                {historyBusy === 'undo' ? 'Undoing…' : 'Undo latest report review'}
              </button>
              <button type="button" onClick={() => void applyModerationHistory('redo')} disabled={historyBusy !== null}
                className="border-border rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
                {historyBusy === 'redo' ? 'Redoing…' : 'Redo report review'}
              </button>
            </div>
            <p className="text-text-muted mt-2 text-xs">Undo and redo apply only to your report-review actions. The server rejects stale or conflicting changes.</p>
            {historyError && <p role="alert" className="mt-2 text-sm text-red-600">{historyError}</p>}
          </section>
          <section className="mb-12">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Latest comment reports</h2>
                <p className="text-text-muted mt-1 text-sm">Reporter identities are visible only to admins.</p>
              </div>
              <a href="/admin/reports" className="text-accent text-sm font-medium hover:underline">
                View all reports
              </a>
            </div>
            <AdminReportList reports={reports} adminUserId={adminUserId} fetcher={fetcher} onChange={() => setAttempt((value) => value + 1)} />
          </section>
          <section>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Latest comment-ban appeals</h2>
                <p className="text-text-muted mt-1 text-sm">Review the full comment and reply history before deciding.</p>
              </div>
              <a href="/admin/appeals" className="text-accent text-sm font-medium hover:underline">
                View all appeals
              </a>
            </div>
            <AdminAppealList appeals={appeals} fetcher={fetcher} />
          </section>
        </>
      )}

      {!loading && !error && section === 'audit' && (
        <section className="space-y-4">
          {auditEntries.length === 0 ? (
            <p className="text-text-secondary border-border rounded-xl border p-5">No administrator actions have been recorded yet.</p>
          ) : auditEntries.map((entry) => (
            <article key={entry.id} className="border-border rounded-xl border p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-semibold">{entry.action}</h2><p className="text-text-secondary mt-1 text-sm">{entry.target_type} · {entry.target_id}</p></div>
                <time className="text-text-muted text-sm" dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC</time>
              </div>
              <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2"><div><dt className="text-text-muted">Administrator</dt><dd className="break-all">{entry.actor_user_id}</dd></div>{entry.target_user_id && <div><dt className="text-text-muted">Target user</dt><dd className="break-all">{entry.target_user_id}</dd></div>}</dl>
              {Object.keys(entry.details ?? {}).length > 0 && <pre className="bg-bg-secondary mt-3 overflow-x-auto rounded-lg p-3 text-xs">{JSON.stringify(entry.details, null, 2)}</pre>}
            </article>
          ))}
          {nextAuditCursor !== null && <button type="button" onClick={() => setAuditBefore(nextAuditCursor)} className="border-border rounded-lg border px-4 py-2 text-sm">Load older actions</button>}
        </section>
      )}

      {!loading && !error && section === 'content' && (
        <AdminContentManager
          categories={categories}
          topics={topics}
          fetcher={fetcher}
          onSaved={() => setAttempt((value) => value + 1)}
        />
      )}

      {!loading && !error && section === 'reports' && (
        <>
          <AdminReportList reports={reports} adminUserId={adminUserId} fetcher={fetcher} onChange={() => setAttempt((value) => value + 1)} />
          <div className="mt-8 flex justify-between">
            {page > 0 ? (
              <a href={`/admin/reports?page=${page - 1}`} className="border-border rounded-lg border px-4 py-2 text-sm">
                Newer reports
              </a>
            ) : <span />}
            {hasNext && (
              <a href={`/admin/reports?page=${page + 1}`} className="border-border rounded-lg border px-4 py-2 text-sm">
                Older reports
              </a>
            )}
          </div>
        </>
      )}

      {!loading && !error && section === 'appeals' && (
        <>
          <AdminAppealList appeals={appeals} fetcher={fetcher} />
          <div className="mt-8 flex justify-between">
            {page > 0 ? (
              <a href={`/admin/appeals?page=${page - 1}`} className="border-border rounded-lg border px-4 py-2 text-sm">
                Newer appeals
              </a>
            ) : <span />}
            {hasNext && (
              <a href={`/admin/appeals?page=${page + 1}`} className="border-border rounded-lg border px-4 py-2 text-sm">
                Older appeals
              </a>
            )}
          </div>
        </>
      )}
    </main>
  );
}
