import type { getState } from "@/lib/store";

export interface ActivityItem {
  id: number;
  type: "ticket_buy" | "prize";
  user: string;
  amount: number;
  at: string;
  roundId?: number | null;
  ticketCount?: number;
}

export type AppState = Omit<Awaited<ReturnType<typeof getState>>, "activity"> & {
  activity: ActivityItem[];
  demoTierRounds?: Record<string, RoundState>;
};
export type UserState = NonNullable<AppState["user"]>;
export type RoundState = NonNullable<AppState["round"]>;
export type TicketStub = RoundState["tickets"][number];
export type VaultState = AppState["vault"];
export type WinnerState = AppState["winners"][number];
export type LeaderRow = AppState["leaderboard"][number];

export interface DrawResult {
  winnerName: string;
  winningSerial: string;
  prize: number;
  fee: number;
  adminGrossRevenue: number;
  roundId: number;
  seedHash?: string;
  serverSeed?: string;
  drawnAt?: string;
  adminWallet?: string;
  winnerWalletAddress?: string | null;
  winnerAccount?: string | null;
  serials?: string[];
  youWon?: boolean;
  yourTickets?: number;
  demo?: boolean;
}
