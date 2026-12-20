import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api("/auth/me")
      .then((result) => { if (active) setUser(result.user); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    notice,
    clearNotice() { setNotice(""); },
    async login(credentials) {
      const result = await api("/auth/login", { method: "POST", body: credentials });
      setUser(result.user);
      return result.user;
    },
    async loginWithGoogle(credential) {
      const result = await api("/auth/google/login", { method: "POST", body: { credential } });
      setUser(result.user);
      return result.user;
    },
    async prefillGoogleRegistration(credential) {
      return api("/auth/google/prefill", { method: "POST", body: { credential } });
    },
    async register(data) {
      return api("/auth/register", { method: "POST", body: data });
    },
    async logout() {
      await api("/auth/logout", { method: "POST" });
      setUser(null);
      setNotice("Anda berhasil keluar.");
    },
    refreshUser: async () => {
      const result = await api("/auth/me");
      setUser(result.user);
      return result.user;
    }
  }), [user, loading, notice]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth harus digunakan di dalam AuthProvider.");
  return context;
}
