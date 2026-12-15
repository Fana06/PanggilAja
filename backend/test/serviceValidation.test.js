import test from "node:test";
import assert from "node:assert/strict";
import { serviceUpdateInput } from "../src/utils/serviceValidation.js";

test("service updates accept partial cleaning-service fields", () => {
  assert.deepEqual(serviceUpdateInput.parse({ title: "Pembersihan Kamar" }), {
    title: "Pembersihan Kamar"
  });
});

test("service updates still reject titles outside the cleaning catalog", () => {
  assert.throws(
    () => serviceUpdateInput.parse({ title: "Servis AC Rumah" }),
    (error) => error.name === "ZodError"
      && error.issues.some((issue) => issue.path[0] === "title")
  );
});
