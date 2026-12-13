import { env } from "@/lib/env";

/**
 * Server-only contact values. Import this from Server Components, route
 * handlers and server modules — never from a file marked `"use client"`.
 */
export const SUPPORT_EMAIL = env.SUPPORT_EMAIL;
