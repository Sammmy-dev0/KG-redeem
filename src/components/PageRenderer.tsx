"use client";
import Link from "next/link";
import type { CSSProperties } from "react";
import type { EditorNode, NodeStyles } from "@/lib/editor";
import { RenderIcon } from "./IconMap";
import RedeemCard from "./RedeemCard";
import MarketplacePreviewWidget from "./MarketplacePreviewWidget";

function toCssProps(s: NodeStyles): CSSProperties {
  const css: CSSProperties = {};
  if (s.hidden) {
    css.display = "none";
    return css;
  }
  if (s.display) css.display = s.display;
  if (s.flexDirection) css.flexDirection = s.flexDirection;
  if (s.flexWrap) css.flexWrap = s.flexWrap;
  if (s.justifyContent) css.justifyContent = s.justifyContent;
  if (s.alignItems) css.alignItems = s.alignItems;
  if (s.display === "grid" && s.gridCols) {
    css.gridTemplateColumns = `repeat(${s.gridCols}, minmax(0, 1fr))`;
  }
  if (s.gap) css.gap = s.gap;
  if (s.width) css.width = s.width;
  if (s.maxWidth) css.maxWidth = s.maxWidth;
  if (s.minHeight) css.minHeight = s.minHeight;
  if (s.padding) css.padding = s.padding;
  if (s.margin) css.margin = s.margin;
  if (s.backgroundGradient) css.background = s.backgroundGradient;
  else if (s.backgroundColor) css.backgroundColor = s.backgroundColor;
  if (s.color) css.color = s.color;
  if (s.fontFamily) css.fontFamily = s.fontFamily;
  if (s.fontSize) css.fontSize = s.fontSize;
  if (s.fontWeight) css.fontWeight = s.fontWeight;
  if (s.textAlign) css.textAlign = s.textAlign;
  if (s.lineHeight) css.lineHeight = s.lineHeight;
  if (s.borderRadius) css.borderRadius = s.borderRadius;
  if (s.borderWidth) {
    css.borderWidth = s.borderWidth;
    css.borderStyle = "solid";
  }
  if (s.borderColor) css.borderColor = s.borderColor;
  if (s.boxShadow) css.boxShadow = s.boxShadow;
  return css;
}

function cssRuleString(s?: Partial<NodeStyles>): string {
  if (!s) return "";
  const parts: string[] = [];
  if (s.hidden !== undefined) parts.push(`display: ${s.hidden ? "none" : s.display ?? "block"} !important;`);
  else if (s.display) parts.push(`display: ${s.display} !important;`);
  if (s.flexDirection) parts.push(`flex-direction: ${s.flexDirection} !important;`);
  if (s.flexWrap) parts.push(`flex-wrap: ${s.flexWrap} !important;`);
  if (s.justifyContent) parts.push(`justify-content: ${s.justifyContent} !important;`);
  if (s.alignItems) parts.push(`align-items: ${s.alignItems} !important;`);
  if (s.gridCols) parts.push(`grid-template-columns: repeat(${s.gridCols}, minmax(0, 1fr)) !important;`);
  if (s.gap) parts.push(`gap: ${s.gap} !important;`);
  if (s.width) parts.push(`width: ${s.width} !important;`);
  if (s.maxWidth) parts.push(`max-width: ${s.maxWidth} !important;`);
  if (s.minHeight) parts.push(`min-height: ${s.minHeight} !important;`);
  if (s.padding) parts.push(`padding: ${s.padding} !important;`);
  if (s.margin) parts.push(`margin: ${s.margin} !important;`);
  if (s.backgroundGradient) parts.push(`background: ${s.backgroundGradient} !important;`);
  else if (s.backgroundColor) parts.push(`background-color: ${s.backgroundColor} !important;`);
  if (s.color) parts.push(`color: ${s.color} !important;`);
  if (s.fontFamily) parts.push(`font-family: ${s.fontFamily} !important;`);
  if (s.fontSize) parts.push(`font-size: ${s.fontSize} !important;`);
  if (s.fontWeight) parts.push(`font-weight: ${s.fontWeight} !important;`);
  if (s.textAlign) parts.push(`text-align: ${s.textAlign} !important;`);
  if (s.lineHeight) parts.push(`line-height: ${s.lineHeight} !important;`);
  if (s.borderRadius) parts.push(`border-radius: ${s.borderRadius} !important;`);
  if (s.borderWidth) parts.push(`border-width: ${s.borderWidth} !important; border-style: solid !important;`);
  if (s.borderColor) parts.push(`border-color: ${s.borderColor} !important;`);
  if (s.boxShadow) parts.push(`box-shadow: ${s.boxShadow} !important;`);
  return parts.join(" ");
}

function collectResponsiveCss(nodes: EditorNode[]): string {
  const tabletRules: string[] = [];
  const mobileRules: string[] = [];

  function walk(list: EditorNode[]) {
    for (const n of list) {
      const safeId = n.id.replace(/[^a-zA-Z0-9_-]/g, "");
      const tCss = cssRuleString(n.tablet);
      if (tCss) tabletRules.push(`[data-ve-id="${safeId}"] { ${tCss} }`);
      const mCss = cssRuleString(n.mobile);
      if (mCss) mobileRules.push(`[data-ve-id="${safeId}"] { ${mCss} }`);
      if (n.children?.length) walk(n.children);
    }
  }
  walk(nodes);

  let out = "";
  if (tabletRules.length) out += `@media (max-width: 1024px) { ${tabletRules.join(" ")} }\n`;
  if (mobileRules.length) out += `@media (max-width: 640px) { ${mobileRules.join(" ")} }\n`;
  return out;
}

function renderNode(node: EditorNode, onRedeemed?: () => void, enhanceLandingBoxes = false) {
  const safeId = node.id.replace(/[^a-zA-Z0-9_-]/g, "");
  const style = toCssProps(node.styles);

  switch (node.type) {
    case "section":
      return (
        <section key={node.id} data-ve-id={safeId} style={style}>
          {(node.children ?? []).map((c) => renderNode(c, onRedeemed, enhanceLandingBoxes))}
        </section>
      );

    case "container": {
      const isCardBox = Boolean(
        enhanceLandingBoxes &&
          (node.styles?.backgroundGradient || node.styles?.backgroundColor || node.styles?.borderWidth)
      );
      return (
        <div
          key={node.id}
          data-ve-id={safeId}
          style={style}
          className={isCardBox ? "frutiger-box" : undefined}
        >
          {isCardBox && <div aria-hidden="true" className="frutiger-layer frutiger-top-glow" />}
          {isCardBox && <div aria-hidden="true" className="frutiger-layer frutiger-bottom-glow" />}
          {(node.children ?? []).map((c) => renderNode(c, onRedeemed, enhanceLandingBoxes))}
        </div>
      );
    }

    case "heading": {
      const Tag = node.tag ?? "h2";
      return (
        <Tag key={node.id} data-ve-id={safeId} style={style}>
          {node.text}
        </Tag>
      );
    }

    case "text":
      return (
        <p key={node.id} data-ve-id={safeId} style={{ whiteSpace: "pre-wrap", ...style }}>
          {node.text}
        </p>
      );

    case "button": {
      const href = node.href || "#";
      const content = (
        <span className="inline-flex items-center justify-center gap-2">
          <span>{node.text || "Button"}</span>
          {node.iconName && <RenderIcon name={node.iconName} size={16} />}
        </span>
      );
      const cls = "inline-flex items-center justify-center transition hover:brightness-110 active:scale-[.98]";
      if (href.startsWith("/")) {
        return (
          <Link key={node.id} href={href} data-ve-id={safeId} style={style} className={cls}>
            {content}
          </Link>
        );
      }
      return (
        <a key={node.id} href={href} data-ve-id={safeId} style={style} className={cls}>
          {content}
        </a>
      );
    }

    case "image":
      return node.src ? (
        <img
          key={node.id}
          data-ve-id={safeId}
          src={node.src}
          alt={node.alt || node.name}
          style={{ objectFit: "cover", ...style }}
        />
      ) : null;

    case "icon":
      return (
        <div
          key={node.id}
          data-ve-id={safeId}
          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", ...style }}
        >
          <RenderIcon name={node.iconName} size={node.iconSize ?? 22} />
        </div>
      );

    case "divider":
      return (
        <hr
          key={node.id}
          data-ve-id={safeId}
          style={{
            border: "none",
            height: "1px",
            backgroundColor: "rgba(255,255,255,0.12)",
            width: "100%",
            ...style,
          }}
        />
      );

    case "spacer":
      return <div key={node.id} data-ve-id={safeId} style={{ minHeight: "24px", width: "100%", ...style }} />;

    case "widget":
      return (
        <div key={node.id} data-ve-id={safeId} style={style}>
          {node.widgetKind === "redeem_card" && <RedeemCard onRedeemed={onRedeemed} />}
          {node.widgetKind === "marketplace_preview" && <MarketplacePreviewWidget />}
        </div>
      );
  }
}

export default function PageRenderer({
  tree,
  onRedeemed,
  enhanceLandingBoxes = false,
}: {
  tree: EditorNode[];
  onRedeemed?: () => void;
  enhanceLandingBoxes?: boolean;
}) {
  const responsiveCss = collectResponsiveCss(tree);

  return (
    <>
      {responsiveCss && <style dangerouslySetInnerHTML={{ __html: responsiveCss }} />}
      {tree.map((node) => renderNode(node, onRedeemed, enhanceLandingBoxes))}
    </>
  );
}
