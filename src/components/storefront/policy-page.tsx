import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/contact-server";
import { POLICIES, type PolicySlug } from "@/lib/policies";

const LABELS: Record<PolicySlug, string> = {
  privacy: "Privacy",
  terms: "Terms",
  returns: "Returns",
  shipping: "Shipping",
};

function headingId(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function PolicyPage({ slug }: { slug: PolicySlug }) {
  const policy = POLICIES[slug];

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Policies
      </p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl">{policy.title}</h1>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-ink/65">
        {policy.intro}
      </p>
      <p className="mt-3 text-xs text-ink/50">
        Last updated <time dateTime="2026-12-07">{policy.updated}</time>
      </p>

      <div className="mt-10 space-y-10 border-t border-line pt-8">
        {policy.sections.map((section) => {
          const id = headingId(section.heading);
          return (
            <section key={section.heading} aria-labelledby={id}>
              <h2 id={id} className="font-display text-2xl">
                {section.heading}
              </h2>
              {section.paragraphs?.map((paragraph) => (
                <p
                  key={paragraph}
                  className="mt-3 text-sm leading-7 text-ink/65"
                >
                  {paragraph}
                </p>
              ))}
              {section.bullets ? (
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-ink/65">
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>

      <div className="mt-12 rounded-2xl border border-line/70 bg-surface p-5 sm:p-6">
        <h2 className="font-display text-xl">Questions about this policy?</h2>
        <p className="mt-2 text-sm leading-7 text-ink/65">
          Email{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-ink underline underline-offset-4 transition-colors hover:text-accent"
          >
            {SUPPORT_EMAIL}
          </a>{" "}
          or use the{" "}
          <Link
            href="/contact"
            className="text-ink underline underline-offset-4 transition-colors hover:text-accent"
          >
            contact page
          </Link>
          . Include your order number if the question is about an order.
        </p>
      </div>

      <nav aria-label="Other policies" className="mt-10">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
          Other policies
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {(Object.keys(LABELS) as PolicySlug[])
            .filter((key) => key !== slug)
            .map((key) => (
              <li key={key}>
                <Link
                  href={`/${key}`}
                  className="inline-flex min-h-11 items-center text-ink/65 underline underline-offset-4 transition-colors hover:text-accent sm:min-h-0"
                >
                  {LABELS[key]}
                </Link>
              </li>
            ))}
          <li>
            <Link
              href="/contact"
              className="inline-flex min-h-11 items-center text-ink/65 underline underline-offset-4 transition-colors hover:text-accent sm:min-h-0"
            >
              Contact
            </Link>
          </li>
        </ul>
      </nav>
    </main>
  );
}
