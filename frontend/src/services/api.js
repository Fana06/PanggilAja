const API_BASE = "/api/v1";
let csrfToken = null;
let csrfTokenRequest = null;

export class ApiError extends Error {
  constructor(message, status = 500, payload = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

async function fetchCsrfToken() {
  const response = await fetch(`${API_BASE}/auth/csrf`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || typeof payload.csrfToken !== "string" || payload.csrfToken.length === 0) {
    const message = payload.message || (response.ok
      ? "Respons server tidak menyertakan token keamanan."
      : `Tidak dapat membuat token keamanan (HTTP ${response.status}).`);
    throw new ApiError(message, response.status, payload);
  }
  csrfToken = payload.csrfToken;
  return csrfToken;
}

function ensureCsrfToken() {
  if (csrfToken) return Promise.resolve(csrfToken);
  if (!csrfTokenRequest) {
    csrfTokenRequest = fetchCsrfToken().finally(() => { csrfTokenRequest = null; });
  }
  return csrfTokenRequest;
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const isSafeMethod = ["GET", "HEAD", "OPTIONS"].includes(method);
  if (!isSafeMethod) await ensureCsrfToken();

  const headers = { Accept: "application/json", ...(options.headers || {}) };
  let body = options.body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  if (!isSafeMethod && csrfToken) headers["X-CSRF-Token"] = csrfToken;

  const sendRequest = () => fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    body,
    credentials: "same-origin"
  });
  let response = await sendRequest();
  let payload = response.status === 204 ? {} : await response.json().catch(() => ({}));
  const csrfRejected = response.status === 403
    && String(payload.message || "").toLowerCase().includes("csrf");
  if (!isSafeMethod && csrfRejected) {
    csrfToken = null;
    await ensureCsrfToken();
    headers["X-CSRF-Token"] = csrfToken;
    response = await sendRequest();
    payload = response.status === 204 ? {} : await response.json().catch(() => ({}));
  }
  if (payload.csrfToken) csrfToken = payload.csrfToken;
  if (!response.ok) {
    if (response.status === 403 && String(payload.message || "").toLowerCase().includes("csrf")) csrfToken = null;
    const issues = Array.isArray(payload.issues) ? payload.issues
      .map((issue) => {
        const path = Array.isArray(issue.path) ? issue.path.join(".") : "";
        return `${path ? `${path}: ` : ""}${issue.message || "Nilai tidak valid."}`;
      })
      .filter(Boolean) : [];
    const message = payload.message || "Permintaan gagal diproses.";
    throw new ApiError(issues.length ? `${message} ${issues.join(" ")}` : message, response.status, payload);
  }
  if (path === "/auth/logout") csrfToken = null;
  return payload;
}

export const formatCurrency = (value) => new Intl.NumberFormat("id-ID", {
  style: "currency", currency: "IDR", maximumFractionDigits: 0
}).format(Number(value || 0));

export const formatDate = (value, includeTime = false) => {
  if (!value) return "Belum dijadwalkan";
  const date = new Date(value);
  // Jadwal dan waktu platform selalu ditampilkan dalam WIB, sama dengan aturan pemesanan.
  const formatted = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeZone: "Asia/Jakarta",
    ...(includeTime ? { timeStyle: "short" } : {})
  }).format(date);
  return includeTime ? `${formatted} WIB` : formatted;
};
