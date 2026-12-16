"use client";

import { formatBytes, type PendingImage } from "./image-upload";

export function PendingImageCard({
  item,
  disabled,
  isCover = false,
  onRemove,
  onRetry,
  onMakeCover,
}: {
  item: PendingImage;
  disabled: boolean;
  isCover?: boolean;
  onRemove: () => void;
  onRetry?: () => void;
  onMakeCover?: () => void;
}) {
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-sand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.previewUrl}
          alt={`Preview of ${item.file.name}`}
          className="h-full w-full object-cover"
        />
        {isCover ? (
          <span className="absolute left-2 top-2 rounded-full bg-ink px-2 py-1 text-[11px] font-medium text-paper">
            Cover
          </span>
        ) : null}
      </div>
      <p className="mt-3 break-all text-xs font-medium">{item.file.name}</p>
      <p className="text-xs text-ink/60">{formatBytes(item.file.size)}</p>
      {item.status === "uploading" ? (
        <div className="mt-2">
          <progress
            className="h-2 w-full"
            max={100}
            value={item.progress}
            aria-label={`Upload progress for ${item.file.name}`}
          />
          <p className="mt-1 text-xs text-ink/60">Uploading… {item.progress}%</p>
        </div>
      ) : item.status === "failed" ? (
        <p className="mt-2 text-xs text-danger" role="alert">
          Failed: {item.error ?? "Upload failed."}
        </p>
      ) : (
        <p className="mt-2 text-xs text-ink/60">Ready to upload</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {item.status === "failed" && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            disabled={disabled}
            className="min-h-11 rounded-lg bg-ink px-3 text-xs text-paper disabled:opacity-40"
          >
            Retry
          </button>
        ) : null}
        {onMakeCover && !isCover && item.status !== "uploading" ? (
          <button
            type="button"
            onClick={onMakeCover}
            disabled={disabled}
            className="min-h-11 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
          >
            Set as cover
          </button>
        ) : null}
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled || item.status === "uploading"}
          className="min-h-11 rounded-lg border border-danger/30 px-3 text-xs text-danger disabled:opacity-40"
        >
          Remove
        </button>
      </div>
    </div>
  );
}
