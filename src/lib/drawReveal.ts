export const DRAW_STAGE_MS = 5200;

export const DRAW_STAGES = ["verify", "scan", "decelerate", "reveal"] as const;
export type DrawStage = (typeof DRAW_STAGES)[number];

export interface DrawProofInput {
  roundId: number;
  seedHash?: string | null;
  serverSeed?: string | null;
  serials?: readonly string[] | null;
  winningSerial: string;
}

export const DRAW_STAGE_WINDOWS: ReadonlyArray<{ stage: DrawStage; startMs: number; endMs: number }> = [
  { stage: "verify", startMs: 0, endMs: 1200 },
  { stage: "scan", startMs: 1200, endMs: 3600 },
  { stage: "decelerate", startMs: 3600, endMs: 4800 },
  { stage: "reveal", startMs: 4800, endMs: DRAW_STAGE_MS },
];

export async function verifyDrawProof(draw: DrawProofInput): Promise<boolean> {
  const { roundId, seedHash, serverSeed, serials, winningSerial } = draw;
  if (
    !Number.isSafeInteger(roundId) ||
    roundId <= 0 ||
    typeof seedHash !== "string" ||
    !/^[0-9a-f]{64}$/i.test(seedHash) ||
    typeof serverSeed !== "string" ||
    !Array.isArray(serials) ||
    !serials.length ||
    typeof winningSerial !== "string" ||
    serials.some((serial) => typeof serial !== "string" || !serial) ||
    new Set(serials).size !== serials.length ||
    !serials.includes(winningSerial)
  ) {
    return false;
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return false;

  const encoder = new TextEncoder();
  const seed = encoder.encode(serverSeed);
  const committedHash = Array.from(new Uint8Array(await subtle.digest("SHA-256", seed)))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  if (committedHash !== seedHash.toLowerCase()) return false;

  const key = await subtle.importKey("raw", seed, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const message = encoder.encode(`${roundId}:${serials.join(",")}`);
  const digest = Array.from(new Uint8Array(await subtle.sign("HMAC", key, message)))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const index = Number.parseInt(digest.slice(0, 13), 16) % serials.length;
  return serials[index] === winningSerial;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function drawStageAt(elapsedMs: number, totalMs = DRAW_STAGE_MS): DrawStage {
  if (elapsedMs >= totalMs) return "reveal";
  const ratio = clamp(elapsedMs / totalMs, 0, 1);
  const scaled = ratio * totalMs;
  for (const window of DRAW_STAGE_WINDOWS) {
    if (scaled >= window.startMs && scaled < window.endMs) return window.stage;
  }
  return "reveal";
}

export function drawStageProgress(elapsedMs: number, stage: DrawStage, totalMs = DRAW_STAGE_MS) {
  const window = DRAW_STAGE_WINDOWS.find((item) => item.stage === stage) ?? DRAW_STAGE_WINDOWS[0];
  const scaled = clamp(elapsedMs, 0, totalMs);
  if (window.endMs <= window.startMs) return 1;
  return clamp((scaled - window.startMs) / (window.endMs - window.startMs), 0, 1);
}

export function drawCandidateSerial(
  serials: readonly string[],
  winningSerial: string,
  elapsedMs: number,
  totalMs = DRAW_STAGE_MS,
): string {
  if (elapsedMs >= totalMs) return winningSerial;
  const candidates = serials.filter((serial) => serial !== winningSerial);
  if (!candidates.length) return "---- ---- ----";
  const progress = clamp(elapsedMs / totalMs, 0, 1);
  const decelProgress = 1 - Math.pow(1 - progress, 3.4);
  const index = Math.min(candidates.length - 1, Math.floor(decelProgress * candidates.length));
  return progress >= 0.985 ? winningSerial : candidates[index];
}

export function chunkSerial(serial: string, size = 8): string[] {
  if (!serial) return [""];
  const chunks: string[] = [];
  for (let i = 0; i < serial.length; i += size) chunks.push(serial.slice(i, i + size));
  if (chunks.length > 1 && chunks[chunks.length - 1].length === 1) {
    const previous = chunks[chunks.length - 2];
    chunks[chunks.length - 2] = previous.slice(0, -1);
    chunks[chunks.length - 1] = `${previous.slice(-1)}${chunks[chunks.length - 1]}`;
  }
  return chunks;
}

export function winnerWallet(draw: { winnerWalletAddress?: string | null; winnerName: string }) {
  return draw.winnerWalletAddress || draw.winnerName;
}

export function winnerAccount(draw: { winnerAccount?: string | null; winnerName: string }) {
  return draw.winnerAccount || draw.winnerName;
}
