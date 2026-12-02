import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha256";
import { fromByteArray, toByteArray } from "base64-js";
import { z } from "zod";

export const CONNECTION_READY_MESSAGE = "cal-video:connection-ready";
export const connectionReadySchema = z.object({
  peerId: z.string().min(1).max(128),
  signature: z.base64().length(44),
});

function signatureBytes(key: string, peerId: string): Uint8Array {
  return hmac(sha256, toByteArray(key), peerId);
}

export function signConnectionReadiness(key: string, peerId: string): string {
  return fromByteArray(signatureBytes(key, peerId));
}

export function verifyConnectionReadiness(key: string, peerId: string, signature: string): boolean {
  const expected = signatureBytes(key, peerId);
  const actual = toByteArray(signature);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected[i] ^ actual[i];
  return difference === 0;
}
