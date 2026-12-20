import { createPublicKey, verify } from "node:crypto";

const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

let cachedCerts = { keys: [], expiresAt: 0 };

function decodeBase64UrlJson(segment) {
  const json = Buffer.from(segment, "base64url").toString("utf8");
  return JSON.parse(json);
}

async function defaultFetchGoogleCerts() {
  if (cachedCerts.keys.length && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.keys;
  }
  const response = await fetch(GOOGLE_CERTS_URL, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error("Gagal mengambil sertifikat publik Google.");
  }
  const cacheControl = response.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const payload = await response.json();
  const keys = Array.isArray(payload?.keys) ? payload.keys : [];
  cachedCerts = { keys, expiresAt: Date.now() + Math.max(60000, maxAgeMs) };
  return keys;
}

export async function verifyGoogleIdToken(
  idToken,
  {
    expectedClientId = process.env.GOOGLE_CLIENT_ID,
    jwksFetcher = defaultFetchGoogleCerts,
    now = new Date()
  } = {}
) {
  if (!expectedClientId) {
    const error = new Error("Login Google belum dikonfigurasi pada server.");
    error.status = 503;
    throw error;
  }
  if (typeof idToken !== "string") {
    const error = new Error("Token Google tidak valid.");
    error.status = 400;
    throw error;
  }
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    const error = new Error("Format token Google tidak valid.");
    error.status = 401;
    throw error;
  }

  let header;
  let claims;
  try {
    header = decodeBase64UrlJson(parts[0]);
    claims = decodeBase64UrlJson(parts[1]);
  } catch {
    const error = new Error("Token Google tidak dapat dibaca.");
    error.status = 401;
    throw error;
  }

  if (header?.alg !== "RS256" || typeof header?.kid !== "string") {
    const error = new Error("Algoritma tanda tangan token Google tidak didukung.");
    error.status = 401;
    throw error;
  }

  let keys = await jwksFetcher();
  let jwk = keys.find((item) => item.kid === header.kid);
  if (!jwk && jwksFetcher === defaultFetchGoogleCerts) {
    cachedCerts = { keys: [], expiresAt: 0 };
    keys = await jwksFetcher();
    jwk = keys.find((item) => item.kid === header.kid);
  }
  if (!jwk) {
    const error = new Error("Kunci verifikasi token Google tidak ditemukan.");
    error.status = 401;
    throw error;
  }

  let validSignature = false;
  try {
    const publicKey = createPublicKey({ key: jwk, format: "jwk" });
    validSignature = verify(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      publicKey,
      Buffer.from(parts[2], "base64url")
    );
  } catch {
    validSignature = false;
  }
  if (!validSignature) {
    const error = new Error("Tanda tangan token Google tidak valid.");
    error.status = 401;
    throw error;
  }

  const nowSeconds = Math.floor(now.getTime() / 1000);
  if (!GOOGLE_ISSUERS.has(claims?.iss)
    || claims?.aud !== expectedClientId
    || typeof claims?.exp !== "number"
    || claims.exp <= nowSeconds
    || (typeof claims?.iat === "number" && claims.iat > nowSeconds + 300)) {
    const error = new Error("Token Google sudah kedaluwarsa atau bukan untuk aplikasi ini.");
    error.status = 401;
    throw error;
  }

  if (claims?.email_verified !== true || typeof claims?.email !== "string" || typeof claims?.sub !== "string") {
    const error = new Error("Email akun Google belum terverifikasi.");
    error.status = 403;
    throw error;
  }

  return {
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    name: typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 80) : claims.email.split("@")[0],
    picture: typeof claims.picture === "string" ? claims.picture : null
  };
}
