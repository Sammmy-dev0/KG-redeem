export type SiteTheme = "classic" | "aura" | "onyx" | "sellearn" | "halftone" | "prime";

export const SITE_THEME_IDS: readonly SiteTheme[] = [
  "classic",
  "aura",
  "onyx",
  "sellearn",
  "halftone",
  "prime",
] as const;

export const THEME_PRESETS: Record<
  SiteTheme,
  {
    id: SiteTheme;
    label: string;
    hexLabel: string;
    swatch: string;
    description: string;
    colors?: {
      bg_color: string;
      secondary_color: string;
      card_color: string;
      accent_color: string;
      link_color: string;
    };
  }
> = {
  classic: {
    id: "classic",
    label: "Classic",
    hexLabel: "#65d99a",
    swatch: "#65D99A",
    description: "Signature dark vault with high-contrast white admin cards.",
  },
  aura: {
    id: "aura",
    label: "Aura",
    hexLabel: "#f472b6",
    swatch: "#f472b6",
    description: "Deep black with a slow #f472b6 glow and frosted glass panels.",
    colors: {
      bg_color: "#050407",
      secondary_color: "#100a14",
      card_color: "#191021",
      accent_color: "#f472b6",
      link_color: "#f472b6",
    },
  },
  onyx: {
    id: "onyx",
    label: "Onyx",
    hexLabel: "#ededed",
    swatch: "#ededed",
    description: "Dark and precise: crisp type, 1px hairlines, and a faint dot grid.",
    colors: {
      bg_color: "#070709",
      secondary_color: "#0c0c10",
      card_color: "#131318",
      accent_color: "#ededed",
      link_color: "#60a5fa",
    },
  },
  sellearn: {
    id: "sellearn",
    label: "Sellearn",
    hexLabel: "#8b5cf6",
    swatch: "#8b5cf6",
    description: "Violet dot fibres, elegant editorial serif headings, and sleek pill buttons.",
    colors: {
      bg_color: "#07050c",
      secondary_color: "#110c1e",
      card_color: "#18112b",
      accent_color: "#a78bfa",
      link_color: "#c4b5fd",
    },
  },
  halftone: {
    id: "halftone",
    label: "Halftone",
    hexLabel: "#f59e0b",
    swatch: "#f59e0b",
    description: "Living print: cursor-reactive halftone dot sphere, LED dot ticker & developing photos.",
    colors: {
      bg_color: "#09090b",
      secondary_color: "#121215",
      card_color: "#18181c",
      accent_color: "#fbbf24",
      link_color: "#fcd34d",
    },
  },
  prime: {
    id: "prime",
    label: "Prime",
    hexLabel: "#38bdf8",
    swatch: "#38bdf8",
    description: "Premium night blue: crisp type, best-seller hero showcase & illustrated sections.",
    colors: {
      bg_color: "#050b1a",
      secondary_color: "#0a1530",
      card_color: "#0f2045",
      accent_color: "#38bdf8",
      link_color: "#7dd3fc",
    },
  },
};

export function normalizeSiteTheme(raw: unknown): SiteTheme {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    val === "aura" ||
    val === "onyx" ||
    val === "sellearn" ||
    val === "halftone" ||
    val === "prime" ||
    val === "classic"
  ) {
    return val;
  }
  return "classic";
}

export function resolveThemeColors(settings: {
  theme?: unknown;
  bg_color?: string;
  secondary_color?: string;
  card_color?: string;
  accent_color?: string;
}) {
  const theme = normalizeSiteTheme(settings.theme);
  const preset = THEME_PRESETS[theme].colors;
  if (preset) return preset;
  const accent = settings.accent_color || "#65D99A";
  return {
    bg_color: settings.bg_color || "#071B10",
    secondary_color: settings.secondary_color || "#102719",
    card_color: settings.card_color || "#153522",
    accent_color: accent,
    link_color: accent,
  };
}
