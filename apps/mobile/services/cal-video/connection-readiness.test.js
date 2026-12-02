import { createHmac } from "node:crypto";
import { expect, test } from "@jest/globals";
import { signConnectionReadiness, verifyConnectionReadiness } from "./connection-readiness";

test("matches the browser's HMAC and binds readiness to one connection", () => {
  const key = Buffer.alloc(32, 42);
  const secret = key.toString("base64");
  const signature = createHmac("sha256", key).update("joined-peer").digest("base64");

  expect(signConnectionReadiness(secret, "joined-peer")).toBe(signature);
  expect(verifyConnectionReadiness(secret, "joined-peer", signature)).toBe(true);
  expect(verifyConnectionReadiness(secret, "other-peer", signature)).toBe(false);
});
