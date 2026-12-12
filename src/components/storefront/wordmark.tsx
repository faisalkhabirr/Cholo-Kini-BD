/**
 * Interim typographic wordmark.
 *
 * The old raster logo carried the previous brand name, so the header and footer
 * render text until the final ThreeCart artwork arrives. Swapping it in means
 * replacing this component, not hunting for `<Image>` calls.
 */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`font-display lowercase leading-none tracking-[-0.02em] ${className}`}
    >
      threecart
    </span>
  );
}
