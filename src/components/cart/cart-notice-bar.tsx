import { DEFAULT_CART_NOTICE } from "@/lib/cart-notice";

export function CartNoticeBar({
  notice,
  className = "",
}: {
  notice: string;
  className?: string;
}) {
  const text = notice.trim() || DEFAULT_CART_NOTICE;
  return (
    <aside
      role="note"
      aria-label="Delivery charge notice"
      data-testid="cart-notice-bar"
      className={`rounded-xl bg-danger px-4 py-3 text-sm font-medium leading-6 text-white ${className}`}
    >
      <p dir="auto" className="whitespace-pre-line break-words">
        {text}
      </p>
    </aside>
  );
}
