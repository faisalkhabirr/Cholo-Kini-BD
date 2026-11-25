import { sql } from "drizzle-orm";
import type { Notification, PoolClient } from "pg";
import { db, pool } from "@/db";

export type OrderEventPayload = {
  eventId: number | null;
  type: "order.created" | "order.updated" | "order.alert";
  orderId: string;
  orderNumber: string;
  status: string;
  previousStatus?: string | null;
  message?: string;
  at: string;
};

export type OrderEventSubscriber = {
  next: (payload: OrderEventPayload) => void;
  close: () => void;
};

const subscribers = new Set<OrderEventSubscriber>();
let listenerPromise: Promise<PoolClient> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let stopping = false;

function handleNotification(notification: Notification) {
  if (notification.channel !== "order_events" || !notification.payload) return;

  let payload: OrderEventPayload;
  try {
    payload = JSON.parse(notification.payload) as OrderEventPayload;
  } catch {
    return;
  }

  for (const subscriber of subscribers) {
    try {
      subscriber.next(payload);
    } catch {
      // A broken SSE stream is removed by its own abort handler.
    }
  }
}

function closeAllSubscribers() {
  for (const subscriber of subscribers) {
    try {
      subscriber.close();
    } catch {
      // Ignore streams that are already closed.
    }
  }
  subscribers.clear();
}

function scheduleReconnect() {
  if (stopping || reconnectTimer || subscribers.size === 0) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void ensureOrderEventListener().catch(() => {
      scheduleReconnect();
    });
  }, 5_000);
}

async function connectListener(): Promise<PoolClient> {
  const client = await pool.connect();
  let released = false;

  const onFailure = () => {
    if (released) return;
    released = true;
    listenerPromise = null;
    try {
      client.release(true);
    } catch {
      // The connection may already be gone.
    }
    closeAllSubscribers();
    scheduleReconnect();
  };

  client.on("notification", handleNotification);
  client.on("error", onFailure);
  client.on("end", onFailure);

  try {
    await client.query("LISTEN order_events");
  } catch (error) {
    onFailure();
    throw error;
  }

  return client;
}

export async function ensureOrderEventListener(): Promise<void> {
  if (!listenerPromise) {
    listenerPromise = connectListener().catch((error) => {
      listenerPromise = null;
      throw error;
    });
  }
  await listenerPromise;
}

export function subscribeOrderEvents(
  subscriber: OrderEventSubscriber,
): () => void {
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
  };
}

export async function stopOrderEventListener(): Promise<void> {
  stopping = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  closeAllSubscribers();

  const pending = listenerPromise;
  listenerPromise = null;
  if (pending) {
    try {
      const client = await pending;
      client.removeAllListeners();
      client.release();
    } catch {
      // The listener already failed and was released.
    }
  }

  stopping = false;
}

async function publishOrderEvent(payload: OrderEventPayload): Promise<void> {
  try {
    await db.execute(
      sql`select pg_notify('order_events', ${JSON.stringify(payload)})`,
    );
  } catch (error) {
    console.error(
      "Failed to publish order event",
      error instanceof Error ? error.message : error,
    );
  }
}

export async function notifyOrderEvent(
  event: Omit<OrderEventPayload, "at" | "eventId" | "type"> & {
    eventId: number;
    type: "order.created" | "order.updated";
    at?: Date;
  },
): Promise<void> {
  await publishOrderEvent({
    ...event,
    at: (event.at ?? new Date()).toISOString(),
  });
}

export async function notifyOrderAlert(event: {
  orderId: string;
  orderNumber: string;
  status: string;
  message: string;
  at?: Date;
}): Promise<void> {
  await publishOrderEvent({
    eventId: null,
    type: "order.alert",
    orderId: event.orderId,
    orderNumber: event.orderNumber,
    status: event.status,
    message: event.message,
    at: (event.at ?? new Date()).toISOString(),
  });
}
