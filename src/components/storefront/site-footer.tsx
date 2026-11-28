import Link from "next/link";
import { ConsentSettingsButton } from "@/components/analytics/consent-banner";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 sm:grid-cols-3">
        <div>
          <p className="font-display text-xl">Cholo Kini</p>
          <p className="mt-3 max-w-xs text-sm leading-6 text-ink/60">
            Imported accessories, delivered across Bangladesh. Cash on Delivery.
          </p>
        </div>
        <div className="text-sm">
          <p className="font-medium">Shop</p>
          <div className="mt-3 flex flex-col gap-2 text-ink/60">
            <Link href="/shop" className="hover:text-ink">All products</Link>
            <Link href="/search" className="hover:text-ink">Search</Link>
            <ConsentSettingsButton />
          </div>
        </div>
        <div className="text-sm">
          <p className="font-medium">Ordering</p>
          <p className="mt-3 leading-6 text-ink/60">
            We call every order to confirm. Delivery charges are shown at checkout.
          </p>
        </div>
      </div>
      <div className="border-t border-line px-6 py-5 text-center text-xs text-ink/60">
        © {new Date().getFullYear()} Cholo Kini BD.
      </div>
    </footer>
  );
}
