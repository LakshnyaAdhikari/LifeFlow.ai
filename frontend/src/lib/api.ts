/**
 * Central API base URL.
 * In production this is set via NEXT_PUBLIC_API_URL in Vercel env vars.
 * In local dev it falls back to localhost.
 */
export const API_BASE =
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";
