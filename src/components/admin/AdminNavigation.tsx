import Link from 'next/link';

export function AdminNavigation({ showContent = true, native = false }: { showContent?: boolean; native?: boolean }) {
  return (
    <nav aria-label="Admin sections" className="mb-8 flex flex-wrap gap-3">
      <a
        href="/admin"
        className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm"
      >
        Dashboard
      </a>
      {native && <Link href="/admin/analytics" className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm">Analytics</Link>}
      {native && <a href="/admin/audit" className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm">Audit log</a>}
      {native && <a href="/admin/sponsors" className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm">Sponsors and campaigns</a>}
      {!native && (
        <>
          <Link href="/admin/analytics" className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm">Analytics</Link>
          <a href="/admin/audit" className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm">Audit log</a>
          <a href="/admin/sponsors" className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm">Sponsors</a>
          <a href="/admin/sponsor-campaigns" className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm">Sponsor campaigns</a>
        </>
      )}
      <a
        href="/admin/reports"
        className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm"
      >
        All reports
      </a>
      <a
        href="/admin/appeals"
        className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm"
      >
        Comment-ban appeals
      </a>
      {showContent && (
        <a
          href="/admin/content"
          className="border-border hover:bg-bg-secondary rounded-lg border px-4 py-2 text-sm"
        >
          Content library
        </a>
      )}
    </nav>
  );
}
