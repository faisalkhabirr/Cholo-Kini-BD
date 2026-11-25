import { and, asc, eq, gt, inArray, type SQL } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/db";
import { orderEvents, orders } from "@/db/schema/index";
import { handleApiError, problem } from "@/lib/api-problem";
import { AuthError } from "@/modules/auth/errors";
import { requireRequestPermission } from "@/modules/auth/guard";
import {
  ensureOrderEventListener,
  subscribeOrderEvents,
  type OrderEventPayload,
} from "@/modules/orders/realtime";
import { FULFILMENT_STATUSES } from "@/modules/orders/state-machine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  let user;
  try {
    const session = await requireRequestPermission(request, "orders.view");
    user = session.user;
    await ensureOrderEventListener();
  } catch (error) {
    if (error instanceof AuthError) {
      return handleApiError(error, "/api/v1/admin/events");
    }
    console.error(
      "SSE listener unavailable",
      error instanceof Error ? error.message : error,
    );
    const response = problem(
      503,
      "EVENTS_UNAVAILABLE",
      "Live updates unavailable",
      "The live order stream is reconnecting. Refresh to continue.",
      "/api/v1/admin/events",
    );
    response.headers.set("Retry-After", "5");
    return response;
  }

  const encoder = new TextEncoder();
  const lastEventHeader = request.headers.get("last-event-id");
  const lastEventId =
    lastEventHeader && /^\d+$/.test(lastEventHeader)
      ? Number(lastEventHeader)
      : null;

  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  let replaying = true;
  const buffered: OrderEventPayload[] = [];

  const visible = (payload: OrderEventPayload) =>
    user.role !== "WORKER" ||
    (FULFILMENT_STATUSES as readonly string[]).includes(payload.status);

  const send = (payload: OrderEventPayload) => {
    if (closed || !controllerRef) return;
    const idLine = payload.eventId === null ? "" : `id: ${payload.eventId}\n`;
    controllerRef.enqueue(
      encoder.encode(`${idLine}data: ${JSON.stringify(payload)}\n\n`),
    );
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    unsubscribe?.();
    request.signal.removeEventListener("abort", onAbort);
  };

  const onAbort = () => {
    cleanup();
    try {
      controllerRef?.close();
    } catch {
      // Already closed.
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controllerRef = controller;
      controller.enqueue(encoder.encode(": connected\n\n"));

      unsubscribe = subscribeOrderEvents({
        next: (payload) => {
          if (!visible(payload)) return;
          if (replaying) {
            buffered.push(payload);
            return;
          }
          send(payload);
        },
        close: () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        },
      });

      const replayedIds = new Set<number>();

      if (lastEventId !== null) {
        try {
          const conditions: SQL[] = [gt(orderEvents.id, lastEventId)];
          if (user.role === "WORKER") {
            conditions.push(inArray(orders.status, [...FULFILMENT_STATUSES]));
          }

          const rows = await db
            .select({
              eventId: orderEvents.id,
              fromStatus: orderEvents.fromStatus,
              toStatus: orderEvents.toStatus,
              orderId: orderEvents.orderId,
              orderNumber: orders.orderNumber,
              createdAt: orderEvents.createdAt,
            })
            .from(orderEvents)
            .innerJoin(orders, eq(orderEvents.orderId, orders.id))
            .where(and(...conditions))
            .orderBy(asc(orderEvents.id))
            .limit(100);

          for (const row of rows) {
            replayedIds.add(row.eventId);
            send({
              eventId: row.eventId,
              type: row.fromStatus ? "order.updated" : "order.created",
              orderId: row.orderId,
              orderNumber: row.orderNumber,
              status: row.toStatus,
              previousStatus: row.fromStatus,
              at: row.createdAt.toISOString(),
            });
          }
        } catch {
          if (!closed) controller.enqueue(encoder.encode(": replay unavailable\n\n"));
        }
      }

      replaying = false;
      buffered
        .filter(
          (payload) =>
            payload.eventId === null || !replayedIds.has(payload.eventId),
        )
        .sort((a, b) => (a.eventId ?? -1) - (b.eventId ?? -1))
        .forEach((payload) => send(payload));
      buffered.length = 0;

      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": heartbeat\n\n"));
        } catch {
          cleanup();
        }
      }, 25_000);

      request.signal.addEventListener("abort", onAbort);
      if (request.signal.aborted) onAbort();
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
