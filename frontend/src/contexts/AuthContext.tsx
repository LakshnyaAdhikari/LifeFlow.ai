"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";

const API_BASE = "http://127.0.0.1:8000";
const ACCESS_COOKIE_MAX_AGE = 60 * 240; // 4h in seconds

interface User {
    id: number;
    full_name: string;
    email: string;
    profile?: {
        location_state?: string;
        location_city?: string;
        age_range?: string;
        preferred_language: string;
        family_status?: string;
    };
}

interface AuthContextType {
    user: User | null;
    loading: boolean;
    login: (token: string, refreshToken: string, userId: string) => void;
    logout: () => void;
    refreshUser: () => Promise<void>;
    /** Use this instead of raw fetch for any authenticated API call.
     *  Automatically retries once with a refreshed token on 401. */
    authFetch: (input: RequestInfo, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const router = useRouter();

    // Prevent concurrent refresh calls
    const isRefreshing = useRef(false);
    const refreshPromise = useRef<Promise<string | null> | null>(null);

    // ── Token helpers ──────────────────────────────────────────────────────────

    const setTokens = (accessToken: string, refreshToken: string) => {
        localStorage.setItem("access_token", accessToken);
        localStorage.setItem("refresh_token", refreshToken);
        document.cookie = `access_token=${accessToken}; path=/; max-age=${ACCESS_COOKIE_MAX_AGE}; SameSite=Lax`;
    };

    const clearTokens = () => {
        localStorage.removeItem("access_token");
        localStorage.removeItem("refresh_token");
        localStorage.removeItem("user_id");
        document.cookie = "access_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    };

    // ── Refresh logic ──────────────────────────────────────────────────────────

    /** Attempts to get a new access token using the stored refresh token.
     *  Returns the new access token on success, null on failure. */
    const tryRefresh = useCallback((): Promise<string | null> => {
        // If a refresh is already in flight, return the same promise
        if (isRefreshing.current && refreshPromise.current) {
            return refreshPromise.current;
        }

        isRefreshing.current = true;
        refreshPromise.current = (async () => {
            const storedRefresh = localStorage.getItem("refresh_token");
            if (!storedRefresh) return null;

            try {
                const res = await fetch(`${API_BASE}/auth/refresh`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ refresh_token: storedRefresh }),
                });

                if (!res.ok) return null;

                const data = await res.json();
                setTokens(data.access_token, data.refresh_token);
                localStorage.setItem("user_id", data.user_id.toString());
                return data.access_token as string;
            } catch {
                return null;
            } finally {
                isRefreshing.current = false;
                refreshPromise.current = null;
            }
        })();

        return refreshPromise.current;
    }, []);

    // ── Authenticated fetch ────────────────────────────────────────────────────

    /** Drop-in replacement for fetch() that handles token refresh automatically. */
    const authFetch = useCallback(async (
        input: RequestInfo,
        init: RequestInit = {}
    ): Promise<Response> => {
        const token = localStorage.getItem("access_token");

        const withAuth = (t: string): RequestInit => ({
            ...init,
            headers: {
                ...(init.headers || {}),
                "Authorization": `Bearer ${t}`,
            },
        });

        // First attempt
        let res = await fetch(input, withAuth(token || ""));

        if (res.status === 401) {
            // Try to refresh
            const newToken = await tryRefresh();

            if (newToken) {
                // Retry original request with new token
                res = await fetch(input, withAuth(newToken));
            } else {
                // Refresh failed — log out
                logout();
            }
        }

        return res;
    }, [tryRefresh]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── User fetching ──────────────────────────────────────────────────────────

    const fetchUser = useCallback(async () => {
        const token = localStorage.getItem("access_token");
        if (!token) {
            setLoading(false);
            return;
        }

        try {
            // Use authFetch so a stale token at app-load gets refreshed automatically
            const res = await authFetch(`${API_BASE}/auth/me`);

            if (res.ok) {
                const data = await res.json();
                setUser({
                    id: data.id,
                    full_name: data.full_name,
                    email: data.email,
                    profile: data.profile,
                });
            } else {
                // authFetch already called logout() if refresh failed
                setUser(null);
            }
        } catch (err) {
            console.error("Failed to fetch user:", err);
        } finally {
            setLoading(false);
        }
    }, [authFetch]);

    useEffect(() => {
        fetchUser();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Public API ─────────────────────────────────────────────────────────────

    const login = (token: string, refreshToken: string, userId: string) => {
        setTokens(token, refreshToken);
        localStorage.setItem("user_id", userId);
        fetchUser();
    };

    const logout = useCallback(() => {
        clearTokens();
        setUser(null);
        router.push("/");
    }, [router]);

    return (
        <AuthContext.Provider value={{ user, loading, login, logout, refreshUser: fetchUser, authFetch }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}
