'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function AdminModerationHistoryControls() {
  const router = useRouter();
  const [busy, setBusy] = useState<'undo' | 'redo' | null>(null);
  const [error, setError] = useState('');

  /**
   * Submit one history transition and let the server/database decide whether
   * it is still safe. Do not optimistically edit report data: the RPC checks
   * the recorded before/after state and rejects conflicts instead of replacing
   * a later moderator change. Refresh the server-rendered report list only
   * after the database confirms that a transition actually occurred.
   */
  async function apply(direction: 'undo' | 'redo') {
    setBusy(direction);
    setError('');
    try {
      const response = await fetch('/api/admin/moderation-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction }),
      });
      const result = (await response.json()) as { changed?: boolean; error?: string };
      if (!response.ok) {
        setError(result.error ?? `Unable to ${direction} moderation action.`);
        return;
      }
      if (result.changed) router.refresh();
      else setError(direction === 'undo' ? 'There is no report review to undo.' : 'There is no report review to redo.');
    } catch (requestError) {
      console.error(`Unable to ${direction} moderation action:`, requestError);
      setError(`Unable to ${direction} moderation action. Please try again.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-4 mb-6">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void apply('undo')} disabled={busy !== null}
          className="border-border rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
          {busy === 'undo' ? 'Undoing…' : 'Undo latest report review'}
        </button>
        <button type="button" onClick={() => void apply('redo')} disabled={busy !== null}
          className="border-border rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
          {busy === 'redo' ? 'Redoing…' : 'Redo report review'}
        </button>
      </div>
      <p className="text-text-muted mt-2 text-xs">
        Undo/redo applies to your report-review actions only. It refuses to overwrite later changes.
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
