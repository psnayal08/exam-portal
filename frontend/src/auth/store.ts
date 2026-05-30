import { create } from "zustand";
import { api, tokenStore } from "../api/client";
import type { User } from "../api/types";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { email: string; name: string; password: string }) => Promise<void>;
  loadMe: () => Promise<void>;
  logout: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  loading: true,

  login: async (email, password) => {
    const { data } = await api.post("/auth/login/", { email, password });
    tokenStore.set(data.access, data.refresh);
    set({ user: data.user, loading: false });
    return data.user as User;
  },

  register: async (input) => {
    await api.post("/auth/register/", input);
  },

  loadMe: async () => {
    if (!tokenStore.getAccess()) {
      set({ user: null, loading: false });
      return;
    }
    try {
      const { data } = await api.get("/auth/me/");
      set({ user: data, loading: false });
    } catch {
      tokenStore.clear();
      set({ user: null, loading: false });
    }
  },

  logout: () => {
    tokenStore.clear();
    set({ user: null });
  },
}));
