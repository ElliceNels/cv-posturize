import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";

// Docker, VM and VPN adapters, which a phone on the same Wi-Fi can't reach.
const VIRTUAL_INTERFACE = /^(lo|docker|br-|veth|virbr|vmnet|vboxnet|tun|tap|wg|tailscale)/;

// local-ip.sh points each name like 192-168-1-5.local-ip.sh at that IP, and shares a trusted certificate for all of
// them, so phones get HTTPS on the local network with no warning. Its private key is public: fine for a demo, not
// for anything secret.
const CERT_URL = "https://local-ip.sh/";
const CERT_FILE = new URL("../../.cert/local-ip.json", import.meta.url);

type Certificate = { key: string; cert: string };

/** This machine's IPv4 address on the local network, or `undefined` when it isn't on one. */
export function lanAddress(): string | undefined {
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    if (VIRTUAL_INTERFACE.test(name)) continue;
    const address = addresses?.find(({ family, internal }) => family === "IPv4" && !internal);
    if (address) return address.address;
  }
}

/** The local-ip.sh name for `ip`. */
export const lanHostname = (ip: string): string => `${ip.replaceAll(".", "-")}.local-ip.sh`;

const download = async (file: string): Promise<string> => {
  const response = await fetch(CERT_URL + file);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response.text();
};

/**
 * local-ip.sh's certificate, downloaded fresh as it's renewed every few months, or the last copy when offline.
 *
 * @returns `null` when it's neither downloadable nor saved.
 */
export async function lanCertificate(): Promise<Certificate | null> {
  try {
    const [cert, key] = await Promise.all([download("server.pem"), download("server.key")]);
    mkdirSync(new URL(".", CERT_FILE), { recursive: true });
    writeFileSync(CERT_FILE, JSON.stringify({ key, cert }));
    return { key, cert };
  } catch {
    try {
      return JSON.parse(readFileSync(CERT_FILE, "utf8"));
    } catch {
      return null;
    }
  }
}
