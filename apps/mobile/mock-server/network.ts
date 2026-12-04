/** Transport policy for the development HTTP listener. */
function isLoopback(host: string): boolean {
  return ["127.0.0.1", "::1", "[::1]", "localhost"].includes(host.toLowerCase());
}

export function resolveNetworkPolicy(host: string, publicUrl: string, allowInsecureLan: boolean) {
  const url = new URL(publicUrl);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("MOCK_CAL_PUBLIC_URL must be an HTTP(S) origin");
  }
  const localBind = isLoopback(host);
  const localPublic = isLoopback(url.hostname);
  // This server uses HTTP. An HTTPS public URL alone cannot protect an
  // externally bound HTTP listener from direct connections that bypass a tunnel.
  const plaintext = !localBind || (!localPublic && url.protocol === "http:");
  if (plaintext && !allowInsecureLan) {
    throw new Error(
      "Non-loopback HTTP access requires --allow-insecure-lan. " +
      "Prefer a loopback listener behind a trusted HTTPS tunnel."
    );
  }
  return { requireNetworkKey: !localBind || !localPublic, plaintext };
}
