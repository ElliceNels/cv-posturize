import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { generate } from "selfsigned";

// Docker, VM and VPN adapters, which a phone on the same Wi-Fi can't reach.
const VIRTUAL_INTERFACE = /^(lo|docker|br-|veth|virbr|vmnet|vboxnet|tun|tap|wg|tailscale)/;

const CERT_FILE = new URL("../../.cert/lan.json", import.meta.url);

type Certificate = { ip: string; key: string; cert: string };

/** This machine's IPv4 address on the local network, or `undefined` when it isn't on one. */
export function lanAddress(): string | undefined {
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    if (VIRTUAL_INTERFACE.test(name)) continue;
    const address = addresses?.find(({ family, internal }) => family === "IPv4" && !internal);
    if (address) return address.address;
  }
}

/** A self-signed certificate for `ip`, kept across restarts so a phone only warns about it once per network. */
export async function certificateFor(ip: string): Promise<Certificate> {
  try {
    const saved: Certificate = JSON.parse(readFileSync(CERT_FILE, "utf8"));
    if (saved.ip === ip) return saved;
  } catch {
    // None saved yet.
  }

  const { private: key, cert } = await generate([{ name: "commonName", value: "posturize" }], {
    keyType: "ec",
    curve: "P-256",
    notAfterDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    extensions: [
      { name: "extKeyUsage", serverAuth: true },
      { name: "subjectAltName", altNames: [{ type: 7, ip }] },
    ],
  });
  const certificate = { ip, key, cert };
  mkdirSync(new URL(".", CERT_FILE), { recursive: true });
  writeFileSync(CERT_FILE, JSON.stringify(certificate));
  return certificate;
}
