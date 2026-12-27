import { z } from "zod";
import { pool } from "./db";
import { cachedQuery, invalidateCacheTags, requestMemo } from "./cache";
import type { SiteSettings } from "./settings";

export type Breakpoint = "desktop" | "tablet" | "mobile";

export type NodeStyles = {
  display?: "block" | "flex" | "grid" | "inline-flex";
  flexDirection?: "row" | "column";
  flexWrap?: "nowrap" | "wrap";
  justifyContent?: "flex-start" | "center" | "flex-end" | "space-between";
  alignItems?: "stretch" | "flex-start" | "center" | "flex-end";
  gridCols?: number;
  gap?: string;
  width?: string;
  maxWidth?: string;
  minHeight?: string;
  padding?: string;
  margin?: string;
  backgroundColor?: string;
  backgroundGradient?: string;
  color?: string;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  textAlign?: "left" | "center" | "right";
  lineHeight?: string;
  borderRadius?: string;
  borderWidth?: string;
  borderColor?: string;
  boxShadow?: string;
  hidden?: boolean;
};

export type NodeType =
  | "section"
  | "container"
  | "heading"
  | "text"
  | "button"
  | "image"
  | "icon"
  | "divider"
  | "spacer"
  | "widget";

export type EditorNode = {
  id: string;
  type: NodeType;
  name: string;
  text?: string;
  tag?: "h1" | "h2" | "h3";
  href?: string;
  src?: string;
  alt?: string;
  iconName?: string;
  iconSize?: number;
  widgetKind?: "redeem_card" | "marketplace_preview" | "features_grid";
  styles: NodeStyles;
  tablet?: Partial<NodeStyles>;
  mobile?: Partial<NodeStyles>;
  children?: EditorNode[];
};

export type SitePage = {
  page_key: string;
  title: string;
  slug: string | null;
  is_system: boolean;
  draft_tree: EditorNode[];
  published_tree: EditorNode[];
  updated_at: string;
};

const styleSchema: z.ZodType<NodeStyles> = z
  .object({
    display: z.enum(["block", "flex", "grid", "inline-flex"]).optional(),
    flexDirection: z.enum(["row", "column"]).optional(),
    flexWrap: z.enum(["nowrap", "wrap"]).optional(),
    justifyContent: z.enum(["flex-start", "center", "flex-end", "space-between"]).optional(),
    alignItems: z.enum(["stretch", "flex-start", "center", "flex-end"]).optional(),
    gridCols: z.number().int().min(1).max(6).optional(),
    gap: z.string().max(40).optional(),
    width: z.string().max(40).optional(),
    maxWidth: z.string().max(40).optional(),
    minHeight: z.string().max(40).optional(),
    padding: z.string().max(60).optional(),
    margin: z.string().max(60).optional(),
    backgroundColor: z.string().max(60).optional(),
    backgroundGradient: z.string().max(240).optional(),
    color: z.string().max(60).optional(),
    fontFamily: z.string().max(120).optional(),
    fontSize: z.string().max(30).optional(),
    fontWeight: z.string().max(20).optional(),
    textAlign: z.enum(["left", "center", "right"]).optional(),
    lineHeight: z.string().max(20).optional(),
    borderRadius: z.string().max(40).optional(),
    borderWidth: z.string().max(20).optional(),
    borderColor: z.string().max(60).optional(),
    boxShadow: z.string().max(120).optional(),
    hidden: z.boolean().optional(),
  })
  .strict();

export const editorNodeSchema: z.ZodType<EditorNode> = z.lazy(() =>
  z.object({
    id: z.string().min(1).max(64),
    type: z.enum([
      "section",
      "container",
      "heading",
      "text",
      "button",
      "image",
      "icon",
      "divider",
      "spacer",
      "widget",
    ]),
    name: z.string().min(1).max(80),
    text: z.string().max(10000).optional(),
    tag: z.enum(["h1", "h2", "h3"]).optional(),
    href: z
      .string()
      .max(500)
      .refine((v) => v === "" || v.startsWith("/") || /^https?:\/\//i.test(v) || v.startsWith("#") || v.startsWith("mailto:"), {
        message: "Links must start with /, #, https://, http://, or mailto:",
      })
      .optional(),
    src: z
      .string()
      .max(500)
      .refine((v) => v === "" || v.startsWith("/api/assets/") || /^https?:\/\//i.test(v), {
        message: "Images must use uploaded /api/assets/ or https:// URLs",
      })
      .optional(),
    alt: z.string().max(200).optional(),
    iconName: z.string().max(40).optional(),
    iconSize: z.number().int().min(12).max(128).optional(),
    widgetKind: z.enum(["redeem_card", "marketplace_preview", "features_grid"]).optional(),
    styles: styleSchema,
    tablet: styleSchema.optional(),
    mobile: styleSchema.optional(),
    children: z.array(editorNodeSchema).max(200).optional(),
  })
);

export const editorTreeSchema = z.array(editorNodeSchema).max(100);

export function getDefaultHomeTree(siteName = "Kami Games Keys", description = "Authorized digital product key redemption and instant delivery."): EditorNode[] {
  return [
    {
      id: "home-hero-section",
      type: "section",
      name: "Hero Section",
      styles: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "72px 24px 48px",
        maxWidth: "1024px",
        margin: "0 auto",
        gap: "20px",
      },
      mobile: {
        padding: "44px 16px 32px",
      },
      children: [
        {
          id: "home-badge",
          type: "text",
          name: "Status Badge",
          text: "Authorized Instant Digital Delivery",
          styles: {
            display: "inline-flex",
            padding: "6px 16px",
            borderRadius: "9999px",
            backgroundColor: "rgba(101, 217, 154, 0.12)",
            borderWidth: "1px",
            borderColor: "rgba(101, 217, 154, 0.35)",
            color: "#65D99A",
            fontSize: "12px",
            fontWeight: "600",
            textAlign: "center",
          },
        },
        {
          id: "home-h1",
          type: "heading",
          tag: "h1",
          name: "Main Heading",
          text: "Your Key. Your Access.",
          styles: {
            fontSize: "56px",
            fontWeight: "700",
            lineHeight: "1.1",
            color: "#F5F7F5",
            textAlign: "center",
            maxWidth: "820px",
          },
          tablet: { fontSize: "44px" },
          mobile: { fontSize: "34px" },
        },
        {
          id: "home-subtitle",
          type: "text",
          name: "Hero Subtitle",
          text: `Redeem your activation key and access your digital products in seconds. ${description}`,
          styles: {
            fontSize: "18px",
            lineHeight: "1.6",
            color: "#A5B5A9",
            textAlign: "center",
            maxWidth: "660px",
          },
          mobile: { fontSize: "15px" },
        },
        {
          id: "home-cta-row",
          type: "container",
          name: "Hero Buttons",
          styles: {
            display: "flex",
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "center",
            gap: "14px",
            margin: "12px 0 0",
          },
          children: [
            {
              id: "home-cta-primary",
              type: "button",
              name: "Redeem a Key Button",
              text: "Redeem a Key",
              href: "/login",
              iconName: "ArrowRight",
              styles: {
                backgroundColor: "#65D99A",
                color: "#071B10",
                padding: "14px 28px",
                borderRadius: "16px",
                fontSize: "15px",
                fontWeight: "600",
              },
            },
            {
              id: "home-cta-secondary",
              type: "button",
              name: "Create Account Button",
              text: "Create Customer Account",
              href: "/signup",
              styles: {
                backgroundColor: "rgba(21, 53, 34, 0.7)",
                color: "#F5F7F5",
                padding: "14px 28px",
                borderRadius: "16px",
                borderWidth: "1px",
                borderColor: "rgba(255,255,255,0.16)",
                fontSize: "15px",
                fontWeight: "500",
              },
            },
          ],
        },
      ],
    },
    {
      id: "home-features-section",
      type: "section",
      name: "Feature Cards Grid",
      styles: {
        display: "grid",
        gridCols: 3,
        gap: "20px",
        padding: "16px 24px 64px",
        maxWidth: "1024px",
        margin: "0 auto",
      },
      tablet: { gridCols: 2 },
      mobile: { gridCols: 1, padding: "12px 16px 48px" },
      children: [
        {
          id: "feat-1",
          type: "container",
          name: "Feature 1 Card",
          styles: {
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            padding: "24px",
            borderRadius: "24px",
            backgroundGradient: "linear-gradient(135deg, #153522, #102719)",
            borderWidth: "1px",
            borderColor: "rgba(255,255,255,0.1)",
          },
          children: [
            {
              id: "feat-1-icon",
              type: "icon",
              name: "Zap Icon",
              iconName: "Zap",
              iconSize: 22,
              styles: {
                color: "#65D99A",
                backgroundColor: "rgba(101, 217, 154, 0.14)",
                padding: "11px",
                borderRadius: "14px",
                width: "44px",
              },
            },
            {
              id: "feat-1-title",
              type: "heading",
              tag: "h2",
              name: "Feature 1 Title",
              text: "1-2 Second Delivery",
              styles: { fontSize: "18px", fontWeight: "600", color: "#F5F7F5" },
            },
            {
              id: "feat-1-desc",
              type: "text",
              name: "Feature 1 Copy",
              text: "Atomic database transactions verify your 16-character key and deliver your product immediately.",
              styles: { fontSize: "14px", lineHeight: "1.55", color: "#A5B5A9" },
            },
          ],
        },
        {
          id: "feat-2",
          type: "container",
          name: "Feature 2 Card",
          styles: {
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            padding: "24px",
            borderRadius: "24px",
            backgroundGradient: "linear-gradient(135deg, #153522, #102719)",
            borderWidth: "1px",
            borderColor: "rgba(255,255,255,0.1)",
          },
          children: [
            {
              id: "feat-2-icon",
              type: "icon",
              name: "Shield Icon",
              iconName: "ShieldCheck",
              iconSize: 22,
              styles: {
                color: "#65D99A",
                backgroundColor: "rgba(101, 217, 154, 0.14)",
                padding: "11px",
                borderRadius: "14px",
                width: "44px",
              },
            },
            {
              id: "feat-2-title",
              type: "heading",
              tag: "h2",
              name: "Feature 2 Title",
              text: "Encrypted Credentials",
              styles: { fontSize: "18px", fontWeight: "600", color: "#F5F7F5" },
            },
            {
              id: "feat-2-desc",
              type: "text",
              name: "Feature 2 Copy",
              text: "All account credentials and license keys are encrypted at rest with AES-256-GCM.",
              styles: { fontSize: "14px", lineHeight: "1.55", color: "#A5B5A9" },
            },
          ],
        },
        {
          id: "feat-3",
          type: "container",
          name: "Feature 3 Card",
          styles: {
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            padding: "24px",
            borderRadius: "24px",
            backgroundGradient: "linear-gradient(135deg, #153522, #102719)",
            borderWidth: "1px",
            borderColor: "rgba(255,255,255,0.1)",
          },
          children: [
            {
              id: "feat-3-icon",
              type: "icon",
              name: "Key Icon",
              iconName: "KeyRound",
              iconSize: 22,
              styles: {
                color: "#65D99A",
                backgroundColor: "rgba(101, 217, 154, 0.14)",
                padding: "11px",
                borderRadius: "14px",
                width: "44px",
              },
            },
            {
              id: "feat-3-title",
              type: "heading",
              tag: "h2",
              name: "Feature 3 Title",
              text: "Self-Service Replacements",
              styles: { fontSize: "18px", fontWeight: "600", color: "#F5F7F5" },
            },
            {
              id: "feat-3-desc",
              type: "text",
              name: "Feature 3 Copy",
              text: `Manage your ${siteName} inventory, request replacements when needed, and track every order.`,
              styles: { fontSize: "14px", lineHeight: "1.55", color: "#A5B5A9" },
            },
          ],
        },
      ],
    },
    {
      id: "home-marketplace-section",
      type: "section",
      name: "Live Catalog Preview",
      styles: {
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        padding: "0 24px 72px",
        maxWidth: "1024px",
        margin: "0 auto",
      },
      children: [
        {
          id: "home-catalog-heading",
          type: "heading",
          tag: "h2",
          name: "Catalog Heading",
          text: "Available Digital Products",
          styles: { fontSize: "26px", fontWeight: "700", color: "#F5F7F5", textAlign: "center" },
        },
        {
          id: "home-catalog-widget",
          type: "widget",
          name: "Marketplace Preview Widget",
          widgetKind: "marketplace_preview",
          styles: { width: "100%" },
        },
      ],
    },
  ];
}

export function getDefaultDashboardHeroTree(siteName = "Kami Games Keys"): EditorNode[] {
  return [
    {
      id: "dash-hero",
      type: "section",
      name: "Dashboard Hero",
      styles: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "12px",
        padding: "16px 0 0",
        maxWidth: "720px",
        margin: "0 auto",
      },
      children: [
        {
          id: "dash-brand",
          type: "text",
          name: "Brand Eyebrow",
          text: siteName.toUpperCase(),
          styles: {
            fontSize: "13px",
            fontWeight: "700",
            color: "#65D99A",
            textAlign: "center",
          },
        },
        {
          id: "dash-h1",
          type: "heading",
          tag: "h1",
          name: "Dashboard Heading",
          text: "Your Key. Your Access.",
          styles: {
            fontSize: "52px",
            fontWeight: "700",
            lineHeight: "1.1",
            color: "#F5F7F5",
            textAlign: "center",
          },
          mobile: { fontSize: "34px" },
        },
        {
          id: "dash-desc",
          type: "text",
          name: "Dashboard Description",
          text: "Redeem your activation key and access your digital products in seconds.",
          styles: {
            fontSize: "16px",
            color: "#A5B5A9",
            textAlign: "center",
            maxWidth: "560px",
          },
        },
        {
          id: "dash-redeem-widget",
          type: "widget",
          name: "Redeem Key Card",
          widgetKind: "redeem_card",
          styles: { width: "100%", margin: "16px 0 0" },
        },
        {
          id: "dash-cta-row",
          type: "container",
          name: "Quick Action Buttons",
          styles: {
            display: "flex",
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "12px",
            margin: "12px 0 0",
          },
          children: [
            {
              id: "dash-btn-inv",
              type: "button",
              name: "View Inventory CTA",
              text: "View My Inventory",
              href: "#inventory",
              iconName: "Package",
              styles: {
                backgroundColor: "rgba(21, 53, 34, 0.7)",
                color: "#F5F7F5",
                padding: "10px 20px",
                borderRadius: "12px",
                borderWidth: "1px",
                borderColor: "rgba(255,255,255,0.16)",
                fontSize: "14px",
                fontWeight: "500",
              },
            },
            {
              id: "dash-btn-mkt",
              type: "button",
              name: "Explore Products CTA",
              text: "Explore Products",
              href: "/dashboard/marketplace",
              iconName: "ShoppingBag",
              styles: {
                backgroundColor: "rgba(21, 53, 34, 0.7)",
                color: "#F5F7F5",
                padding: "10px 20px",
                borderRadius: "12px",
                borderWidth: "1px",
                borderColor: "rgba(255,255,255,0.16)",
                fontSize: "14px",
                fontWeight: "500",
              },
            },
          ],
        },
      ],
    },
  ];
}

export function getDefaultLegalTree(title: string, body: string): EditorNode[] {
  return [
    {
      id: `legal-section-${title.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      type: "section",
      name: `${title} Card`,
      styles: {
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        padding: "32px",
        borderRadius: "24px",
        backgroundGradient: "linear-gradient(135deg, #153522, #102719)",
        borderWidth: "1px",
        borderColor: "rgba(255,255,255,0.1)",
        maxWidth: "768px",
        margin: "24px auto",
      },
      children: [
        {
          id: "legal-title",
          type: "heading",
          tag: "h1",
          name: "Page Heading",
          text: title,
          styles: { fontSize: "30px", fontWeight: "700", color: "#F5F7F5" },
        },
        {
          id: "legal-body",
          type: "text",
          name: "Page Content",
          text: body,
          styles: { fontSize: "14px", lineHeight: "1.7", color: "#A5B5A9" },
        },
      ],
    },
  ];
}

export async function ensureSystemPages(settings: SiteSettings) {
  const defaults: Array<{ key: string; title: string; slug: string | null; tree: EditorNode[] }> = [
    { key: "home", title: "Landing Page (/)", slug: "/", tree: getDefaultHomeTree(settings.site_name, settings.description) },
    { key: "dashboard_hero", title: "Dashboard Hero (/dashboard)", slug: "/dashboard", tree: getDefaultDashboardHeroTree(settings.site_name) },
    { key: "terms", title: "Terms & Conditions (/terms)", slug: "/terms", tree: getDefaultLegalTree("Terms & Conditions", settings.terms_text) },
    { key: "privacy", title: "Privacy Policy (/privacy)", slug: "/privacy", tree: getDefaultLegalTree("Privacy Policy", settings.privacy_text) },
  ];

  for (const d of defaults) {
    const json = JSON.stringify(d.tree);
    await pool.query(
      `INSERT INTO site_pages (page_key, title, slug, is_system, draft_tree, published_tree)
       VALUES ($1, $2, $3, true, $4::jsonb, $4::jsonb)
       ON CONFLICT (page_key) DO NOTHING`,
      [d.key, d.title, d.slug, json]
    );
  }
}

export async function invalidateSitePagesCache(): Promise<void> {
  await invalidateCacheTags("site-pages");
}

export const getPageTree = requestMemo(
  async (pageKey: string, useDraft: boolean, settings: SiteSettings): Promise<EditorNode[] | null> => {
    const loadFromDb = async (): Promise<EditorNode[] | null> => {
      try {
        const { rows } = await pool.query(
          `SELECT draft_tree, published_tree FROM site_pages WHERE page_key = $1`,
          [pageKey]
        );
        if (rows[0]) {
          return (useDraft ? rows[0].draft_tree : rows[0].published_tree) as EditorNode[];
        }
      } catch {
        // Fallback below if table hasn't been migrated yet
      }
      return null;
    };

    const rowTree = useDraft
      ? await loadFromDb()
      : await cachedQuery(`site-page-pub:${pageKey}`, ["site-pages"], 60, loadFromDb);

    if (rowTree) return rowTree;

    if (pageKey === "home") return getDefaultHomeTree(settings.site_name, settings.description);
    if (pageKey === "dashboard_hero") return getDefaultDashboardHeroTree(settings.site_name);
    if (pageKey === "terms") return getDefaultLegalTree("Terms & Conditions", settings.terms_text);
    if (pageKey === "privacy") return getDefaultLegalTree("Privacy Policy", settings.privacy_text);
    return null;
  }
);

export const listCustomNavLinks = requestMemo(
  async (): Promise<Array<{ page_key: string; title: string; slug: string }>> => {
    return cachedQuery("site-custom-nav-links-v1", ["site-pages"], 60, async () => {
      try {
        const { rows } = await pool.query(
          `SELECT page_key, title, slug FROM site_pages WHERE is_system = false AND slug IS NOT NULL ORDER BY title ASC`
        );
        return rows;
      } catch {
        return [];
      }
    });
  }
);
