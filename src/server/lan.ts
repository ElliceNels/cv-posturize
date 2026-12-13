/** Laptop's LAN address & HTTPS cert a phone needs to open camera page. */

import { X509Certificate } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";

// Docker, VM & VPN adapters (unreachable from a phone on same network).
const VIRTUAL_INTERFACE = /^(lo|docker|br-|veth|virbr|vmnet|vboxnet|tun|tap|wg|tailscale)/;

// local-ip.sh maps names like 192-168-1-5.local-ip.sh to that IP & shares one trusted cert for all of them, so phones
// get HTTPS on LAN with no warning. Private key is public: fine for demo, not for anything secret.
const CERT_URL = "https://local-ip.sh/";
const CERT_FILE = new URL("../../.cert/local-ip.json", import.meta.url);

type Certificate = { key: string; cert: string };

/** This machine's IPv4 address on LAN, or `undefined` if not on one. */
export function lanAddress(): string | undefined {
    for (const [name, addresses] of Object.entries(networkInterfaces())) {
        if (VIRTUAL_INTERFACE.test(name)) continue;
        const address = addresses?.find(({ family, internal }) => family === "IPv4" && !internal);
        if (address) return address.address;
    }
}

/** local-ip.sh name for `ip`. */
export const lanHostname = (ip: string): string => `${ip.replaceAll(".", "-")}.local-ip.sh`;

const download = async (file: string): Promise<string> => {
    // Server waits for this before starting, so give up quickly on slow network & use saved copy.
    const response = await fetch(CERT_URL + file, { signal: AbortSignal.timeout(3_000) });
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    return response.text();
};

/** local-ip.sh renews its cert every few months, so fetch new one a week before saved one expires. */
const RENEW_BEFORE_MS = 7 * 24 * 60 * 60 * 1000;

function savedCertificate(): Certificate | null {
    try {
        return JSON.parse(readFileSync(CERT_FILE, "utf8"));
    } catch {
        return null;
    }
}

/**
 * local-ip.sh's cert: saved copy, or fresh download if there's none or it's about to expire.
 *
 * @returns `null` if neither saved nor downloadable.
 */
export async function lanCertificate(): Promise<Certificate | null> {
    const saved = savedCertificate();
    if (saved && Date.parse(new X509Certificate(saved.cert).validTo) - Date.now() > RENEW_BEFORE_MS) return saved;

    try {
        const [cert, key] = await Promise.all([download("server.pem"), download("server.key")]);
        mkdirSync(new URL(".", CERT_FILE), { recursive: true });
        writeFileSync(CERT_FILE, JSON.stringify({ key, cert }));
        return { key, cert };
    } catch {
        return saved;
    }
}
