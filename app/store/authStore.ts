import { create } from "zustand";
import { sendGAEvent } from "@next/third-parties/google";

interface AuthState {
  userId: string | null;
  userEmail: string | null;
  isAuthenticated: boolean;
  isAnonymous: boolean;
  usedPrompts: number;
  totalPrompts: number;
  setPromptUsage: (used: number, total: number) => void;
  setUsageFromHeaders: (headers: Headers | Record<string, string>) => void;
  setAuthStatus: (email: string, id: string) => void;
  setAnonymous: () => void;
  clearAuth: () => void;
}

const useAuthStore = create<AuthState>()((set) => ({
  userId: null,
  userEmail: null,
  isAuthenticated: false,
  isAnonymous: false,
  usedPrompts: 0,
  totalPrompts: 10,
  setPromptUsage: (used: number, total: number) => {
    set({ usedPrompts: used, totalPrompts: total });
  },
  setUsageFromHeaders: (headers: Headers | Record<string, string>) => {
    const getHeader = (name: string): string | null => {
      if (typeof Headers !== "undefined" && headers instanceof Headers) {
        // Case-insensitive get
        for (const [k, v] of (headers as Headers).entries()) {
          if (k.toLowerCase() === name.toLowerCase()) return v;
        }
        return null;
      } else {
        const rec = headers as Record<string, string>;
        const match = Object.keys(rec).find(
          (k) => k.toLowerCase() === name.toLowerCase()
        );
        return match ? rec[match] : null;
      }
    };

    const usedStr = getHeader("X-Prompts-Used");
    const quotaStr = getHeader("X-Prompts-Quota");
    const used = usedStr != null ? Number(usedStr) : null;
    const quota = quotaStr != null ? Number(quotaStr) : null;

    set(({ usedPrompts, totalPrompts }) => {
      const newUsed =
        typeof used === "number" && !Number.isNaN(used) ? used : usedPrompts;
      const newTotal =
        typeof quota === "number" && !Number.isNaN(quota)
          ? quota
          : totalPrompts;

      if (newUsed >= newTotal) {
        sendGAEvent("event", "prompt_limit_reached", {
          prompts_remaining: newTotal - newUsed,
          quota: newTotal,
        });
      }

      return {
        usedPrompts: newUsed,
        totalPrompts: newTotal,
      };
    });
  },
  setAnonymous: () => {
    set({
      userEmail: null,
      isAuthenticated: false,
      isAnonymous: true,
    });
  },
  setAuthStatus: (email, id) => {
    set({
      userId: id,
      userEmail: email,
      isAuthenticated: true,
      isAnonymous: false,
    });
    // GA4 login event per @next/third-parties/google requires name first and params second
    sendGAEvent("event", "login", { method: "token", user_id: id });
  },
  clearAuth: () => {
    set({
      userId: null,
      userEmail: null,
      isAuthenticated: false,
      isAnonymous: false,
    });
  },
}));

export default useAuthStore;
