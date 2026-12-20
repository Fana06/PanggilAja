import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyGoogleIdToken } from "../src/utils/googleAuth.js";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: "test-key-1",
  use: "sig",
  alg: "RS256"
};

function createSignedJwt(claims, headerOverrides = {}) {
  const header = { alg: "RS256", typ: "JWT", kid: jwk.kid, ...headerOverrides };
  const h = Buffer.from(JSON.stringify(header)).toString("base64url");
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url");
  return `${h}.${p}.${sig}`;
}

const CLIENT_ID = "123456789-test.apps.googleusercontent.com";
const jwksFetcher = async () => [jwk];

test("verifyGoogleIdToken accepts valid RS256 Google ID token", async () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const exp = Math.floor(now.getTime() / 1000) + 300;
  const token = createSignedJwt({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "google-sub-001",
    email: "Aquilla.User@gmail.com",
    email_verified: true,
    name: "Aquilla Test",
    exp
  });

  const profile = await verifyGoogleIdToken(token, { expectedClientId: CLIENT_ID, jwksFetcher, now });
  assert.deepEqual(profile, {
    sub: "google-sub-001",
    email: "aquilla.user@gmail.com",
    name: "Aquilla Test",
    picture: null
  });
});

test("verifyGoogleIdToken rejects expired token, wrong aud, unverified email, tampered signature, and unconfigured server", async () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const validExp = Math.floor(now.getTime() / 1000) + 300;

  await assert.rejects(
    verifyGoogleIdToken("abc.def.ghi", { expectedClientId: "", jwksFetcher, now }),
    (err) => err.status === 503
  );

  const expired = createSignedJwt({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "google-sub-001",
    email: "u@gmail.com",
    email_verified: true,
    exp: Math.floor(now.getTime() / 1000) - 10
  });
  await assert.rejects(
    verifyGoogleIdToken(expired, { expectedClientId: CLIENT_ID, jwksFetcher, now }),
    (err) => err.status === 401
  );

  const wrongAud = createSignedJwt({
    iss: "https://accounts.google.com",
    aud: "other-client.apps.googleusercontent.com",
    sub: "google-sub-001",
    email: "u@gmail.com",
    email_verified: true,
    exp: validExp
  });
  await assert.rejects(
    verifyGoogleIdToken(wrongAud, { expectedClientId: CLIENT_ID, jwksFetcher, now }),
    (err) => err.status === 401
  );

  const unverified = createSignedJwt({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "google-sub-001",
    email: "u@gmail.com",
    email_verified: false,
    exp: validExp
  });
  await assert.rejects(
    verifyGoogleIdToken(unverified, { expectedClientId: CLIENT_ID, jwksFetcher, now }),
    (err) => err.status === 403
  );

  const valid = createSignedJwt({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "google-sub-001",
    email: "u@gmail.com",
    email_verified: true,
    exp: validExp
  });
  const tamperedParts = valid.split(".");
  tamperedParts[2] = `${tamperedParts[2].slice(0, -2)}AA`;
  await assert.rejects(
    verifyGoogleIdToken(tamperedParts.join("."), { expectedClientId: CLIENT_ID, jwksFetcher, now }),
    (err) => err.status === 401
  );
});
