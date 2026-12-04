export interface TicketGridTheme {
  key: string;
  surface: string;
  metalOne: string;
  metalTwo: string;
  metalThree: string;
  accent: string;
  detail: string;
  selectedStart: string;
  selectedMiddle: string;
  selectedEnd: string;
  glow: string;
}

const themes: Readonly<Record<string, TicketGridTheme>> = {
  default: {
    key: "default",
    surface: "#0a1422",
    metalOne: "#e9c46a",
    metalTwo: "#fff0b2",
    metalThree: "#a8792b",
    accent: "#e9c46a",
    detail: "#fff0b2",
    selectedStart: "#fff0b2",
    selectedMiddle: "#e9c46a",
    selectedEnd: "#b7832d",
    glow: "rgba(233, 196, 106, 0.18)",
  },
  starter: {
    key: "starter",
    surface: "#091a18",
    metalOne: "#10a979",
    metalTwo: "#bcffe3",
    metalThree: "#0b6b48",
    accent: "#68e5b3",
    detail: "#d7fff0",
    selectedStart: "#d7fff0",
    selectedMiddle: "#6de3b4",
    selectedEnd: "#17a979",
    glow: "rgba(53, 255, 176, 0.14)",
  },
  bronze: {
    key: "bronze",
    surface: "#1a120f",
    metalOne: "#8e4f2c",
    metalTwo: "#f1c27d",
    metalThree: "#bd7445",
    accent: "#e7a56c",
    detail: "#ffd19d",
    selectedStart: "#f6d5aa",
    selectedMiddle: "#ca8050",
    selectedEnd: "#8e4f2c",
    glow: "rgba(202, 128, 80, 0.18)",
  },
  silver: {
    key: "silver",
    surface: "#111821",
    metalOne: "#748292",
    metalTwo: "#f4f7fb",
    metalThree: "#aeb8c2",
    accent: "#d2dbe4",
    detail: "#f8fbff",
    selectedStart: "#ffffff",
    selectedMiddle: "#cbd5df",
    selectedEnd: "#8794a2",
    glow: "rgba(205, 217, 229, 0.16)",
  },
  gold: {
    key: "gold",
    surface: "#111727",
    metalOne: "#bb872a",
    metalTwo: "#fff0b2",
    metalThree: "#e9c46a",
    accent: "#f0d484",
    detail: "#fff0b2",
    selectedStart: "#fff2be",
    selectedMiddle: "#e9c46a",
    selectedEnd: "#bc8427",
    glow: "rgba(233, 196, 106, 0.19)",
  },
  platinum: {
    key: "platinum",
    surface: "#0d1b27",
    metalOne: "#4b8baa",
    metalTwo: "#e8f8ff",
    metalThree: "#9ed8f4",
    accent: "#a7dcf8",
    detail: "#e5f7ff",
    selectedStart: "#effbff",
    selectedMiddle: "#a7dcf8",
    selectedEnd: "#4b8baa",
    glow: "rgba(126, 202, 240, 0.18)",
  },
  diamond: {
    key: "diamond",
    surface: "#081724",
    metalOne: "#168db6",
    metalTwo: "#e6fbff",
    metalThree: "#52d7ff",
    accent: "#8de9ff",
    detail: "#b5fff1",
    selectedStart: "#e6fbff",
    selectedMiddle: "#73ddfa",
    selectedEnd: "#168db6",
    glow: "rgba(82, 215, 255, 0.18)",
  },
  vip: {
    key: "vip",
    surface: "#161122",
    metalOne: "#7044b5",
    metalTwo: "#f7d8ff",
    metalThree: "#c4a4ff",
    accent: "#d8bcff",
    detail: "#f6d77e",
    selectedStart: "#f5e4ff",
    selectedMiddle: "#c59bff",
    selectedEnd: "#6e46b8",
    glow: "rgba(196, 164, 255, 0.17)",
  },
};

export function ticketGridThemeForTier(tierCode: string): TicketGridTheme {
  const prefix = tierCode.toLowerCase().split(/[_-]/, 1)[0] ?? "";
  return Object.prototype.hasOwnProperty.call(themes, prefix) ? themes[prefix] : themes.default;
}
