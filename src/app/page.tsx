export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">Cholo Kini</p>
      <h1 className="mt-4 max-w-3xl font-display text-5xl leading-[1.02] sm:text-6xl">
        Imported accessories, delivered across Bangladesh.
      </h1>
      <p className="mt-6 max-w-xl text-lg text-ink/70">
        Cash on Delivery. Phone-confirmed orders. Built for fast mobile browsing.
      </p>
      <div className="mt-10 flex flex-wrap gap-3">
        <a
          href="/api/health"
          className="rounded-full bg-ink px-5 py-3 text-sm font-medium text-paper transition-opacity hover:opacity-80"
        >
          Health check
        </a>
        <span className="rounded-full border border-line px-5 py-3 text-sm text-ink/60">
          WP0 foundation
        </span>
      </div>
    </main>
  );
}
