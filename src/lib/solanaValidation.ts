import bs58 from "bs58";

export function isValidSolanaAddress(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const address = value.trim();
  if (!address) return false;
  try {
    const bytes = bs58.decode(address);
    return bytes.length === 32 && bs58.encode(bytes) === address;
  } catch {
    return false;
  }
}

export function isValidSolanaTxSignature(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const signature = value.trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return false;
  try {
    return bs58.decode(signature).length === 64;
  } catch {
    return false;
  }
}
