export function VisitNote() {
  return (
    <>
      Visits are counted anonymously with{' '}
      <a href="https://www.goatcounter.com/help/privacy" target="_blank" rel="noopener" className="underline">
        GoatCounter
      </a>
      : no cookies, and no IP addresses stored.
    </>
  );
}

export function Footer() {
  return (
    <footer className="px-4 py-6 text-center text-xs text-slate-400">
      <div>
        © 2026 Half Assed Apps · v{__APP_VERSION__} ({__APP_COMMIT__})
      </div>
      <div className="mt-1 text-[11px]">
        <VisitNote />
      </div>
    </footer>
  );
}
