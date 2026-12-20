import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { requireUuidParams } from "../src/utils/params.js";

async function request(app, path) {
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}${path}`);
    return { status: response.status, body: await response.json() };
  } finally {
    server.close();
  }
}

function buildApp() {
  const router = express.Router();
  requireUuidParams(router, { id: "ID pesanan tidak valid." });
  router.get("/items/:id", (req, res) => res.json({ id: req.params.id }));
  const app = express();
  app.use(router);
  return app;
}

test("parameter bukan UUID dijawab HTTP 400 sebelum handler berjalan", async () => {
  const result = await request(buildApp(), "/items/bukan-uuid");
  assert.equal(result.status, 400);
  assert.equal(result.body.message, "ID pesanan tidak valid.");
});

test("parameter UUID valid diteruskan ke handler", async () => {
  const id = "4b7c0f5e-2d7a-4c1e-9b8f-0a1b2c3d4e5f";
  const result = await request(buildApp(), `/items/${id}`);
  assert.equal(result.status, 200);
  assert.equal(result.body.id, id);
});
