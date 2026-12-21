import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";

const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
let gsiLoaderPromise = null;

function loadGoogleIdentityScript() {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser tidak tersedia."));
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (gsiLoaderPromise) return gsiLoaderPromise;

  gsiLoaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google?.accounts?.id), { once: true });
      existing.addEventListener("error", () => reject(new Error("Gagal memuat skrip Google Identity Services.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
      } else {
        reject(new Error("Google Identity Services tidak tersedia."));
      }
    };
    script.onerror = () => {
      gsiLoaderPromise = null;
      reject(new Error("Gagal memuat layanan masuk Google."));
    };
    document.head.appendChild(script);
  });

  return gsiLoaderPromise;
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.41-.19-2.08H12z" />
      <path fill="#34A853" d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0 0 12 22z" />
      <path fill="#4A90E2" d="M6.3 13.74A5.99 5.99 0 0 1 5.98 12c0-.6.11-1.19.32-1.74V7.62H2.89A10 10 0 0 0 2 12c0 1.61.39 3.13 1.08 4.38l3.22-2.64z" />
      <path fill="#FBBC05" d="M12 6.06c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 3.02 14.74 2 12 2A10 10 0 0 0 2.89 7.62l3.41 2.64C7.1 7.85 9.35 6.06 12 6.06z" />
    </svg>
  );
}

export function useGoogleAuthProvider() {
  const [provider, setProvider] = useState({ loaded: false, googleEnabled: false, googleClientId: null });

  useEffect(() => {
    let active = true;
    api("/auth/providers")
      .then((result) => {
        if (!active) return;
        setProvider({
          loaded: true,
          googleEnabled: Boolean(result?.googleEnabled && result?.googleClientId),
          googleClientId: result?.googleClientId || null
        });
      })
      .catch(() => {
        if (active) setProvider({ loaded: true, googleEnabled: false, googleClientId: null });
      });
    return () => { active = false; };
  }, []);

  return provider;
}

export default function GoogleAuthButton({
  mode = "signin",
  onCredential,
  onError,
  disabled = false,
  provider: externalProvider = null
}) {
  const buttonHostRef = useRef(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  const [localProvider, setLocalProvider] = useState({ loaded: false, googleEnabled: false, googleClientId: null });
  const provider = externalProvider || localProvider;
  const [scriptError, setScriptError] = useState("");

  useEffect(() => {
    if (externalProvider) return undefined;
    let active = true;
    api("/auth/providers")
      .then((result) => {
        if (!active) return;
        setLocalProvider({
          loaded: true,
          googleEnabled: Boolean(result?.googleEnabled && result?.googleClientId),
          googleClientId: result?.googleClientId || null
        });
      })
      .catch(() => {
        if (active) setLocalProvider({ loaded: true, googleEnabled: false, googleClientId: null });
      });
    return () => { active = false; };
  }, [externalProvider]);

  useEffect(() => {
    if (!provider.googleEnabled || !provider.googleClientId || !buttonHostRef.current) return undefined;
    let cancelled = false;
    setScriptError("");

    loadGoogleIdentityScript()
      .then((googleId) => {
        if (cancelled || !buttonHostRef.current) return;
        googleId.initialize({
          client_id: provider.googleClientId,
          callback: (response) => {
            if (response?.credential) {
              callbackRef.current?.(response.credential);
            } else {
              onError?.("Autentikasi Google dibatalkan atau token tidak diterima.");
            }
          }
        });
        buttonHostRef.current.innerHTML = "";
        const width = Math.max(240, Math.min(380, Math.floor(buttonHostRef.current.getBoundingClientRect().width || 320)));
        googleId.renderButton(buttonHostRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: mode === "signup" ? "signup_with" : "signin_with",
          locale: "id",
          width
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setScriptError(error?.message || "Tombol Google tidak dapat dimuat.");
          onError?.(error?.message || "Tombol Google tidak dapat dimuat.");
        }
      });

    return () => { cancelled = true; };
  }, [mode, provider.googleClientId, provider.googleEnabled, onError]);

  if (!provider.loaded || !provider.googleEnabled) {
    return null;
  }

  return (
    <div className={`google-auth-wrapper ${disabled ? "is-disabled" : ""}`}>
      <div ref={buttonHostRef} className="google-gsi-slot" />
      {scriptError && <small className="field-error" role="alert">{scriptError}</small>}
    </div>
  );
}
