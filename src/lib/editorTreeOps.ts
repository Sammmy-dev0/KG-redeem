import type { Breakpoint, EditorNode, NodeStyles, NodeType } from "./editor";

export function makeId(prefix = "node"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36).slice(-4)}`;
}

export function cloneNodeWithNewIds(node: EditorNode): EditorNode {
  return {
    ...node,
    id: makeId(node.type),
    name: `${node.name} Copy`,
    styles: { ...node.styles },
    tablet: node.tablet ? { ...node.tablet } : undefined,
    mobile: node.mobile ? { ...node.mobile } : undefined,
    children: node.children?.map(cloneNodeWithNewIds),
  };
}

export function createComponentNode(type: NodeType, extra?: { widgetKind?: EditorNode["widgetKind"] }): EditorNode {
  switch (type) {
    case "section":
      return {
        id: makeId("sec"),
        type: "section",
        name: "New Section",
        styles: {
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          padding: "36px 24px",
          maxWidth: "1024px",
          margin: "0 auto",
          borderRadius: "20px",
        },
        children: [
          {
            id: makeId("h2"),
            type: "heading",
            tag: "h2",
            name: "Section Title",
            text: "New Section Heading",
            styles: { fontSize: "28px", fontWeight: "700", color: "#F5F7F5" },
          },
          {
            id: makeId("txt"),
            type: "text",
            name: "Section Copy",
            text: "Click to edit this text block or drag new elements into this section.",
            styles: { fontSize: "15px", lineHeight: "1.6", color: "#A5B5A9" },
          },
        ],
      };
    case "container":
      return {
        id: makeId("box"),
        type: "container",
        name: "Container",
        styles: {
          display: "flex",
          flexDirection: "row",
          flexWrap: "wrap",
          gap: "12px",
          padding: "20px",
          borderRadius: "16px",
          backgroundColor: "rgba(21, 53, 34, 0.75)",
          borderWidth: "1px",
          borderColor: "rgba(255,255,255,0.12)",
        },
        children: [],
      };
    case "heading":
      return {
        id: makeId("hd"),
        type: "heading",
        tag: "h2",
        name: "Heading",
        text: "Custom Heading",
        styles: { fontSize: "32px", fontWeight: "700", color: "#F5F7F5" },
      };
    case "text":
      return {
        id: makeId("txt"),
        type: "text",
        name: "Text Block",
        text: "Edit this paragraph in the properties panel or double-click directly on the canvas.",
        styles: { fontSize: "15px", lineHeight: "1.6", color: "#A5B5A9" },
      };
    case "button":
      return {
        id: makeId("btn"),
        type: "button",
        name: "Button",
        text: "Get Started",
        href: "/login",
        iconName: "ArrowRight",
        styles: {
          backgroundColor: "#65D99A",
          color: "#071B10",
          padding: "12px 24px",
          borderRadius: "12px",
          fontSize: "14px",
          fontWeight: "600",
        },
      };
    case "image":
      return {
        id: makeId("img"),
        type: "image",
        name: "Image",
        src: "https://placehold.co/640x320/102719/65D99A?text=Kami+Games+Keys",
        alt: "Custom image",
        styles: {
          width: "100%",
          maxWidth: "480px",
          borderRadius: "16px",
          borderWidth: "1px",
          borderColor: "rgba(255,255,255,0.12)",
        },
      };
    case "icon":
      return {
        id: makeId("ico"),
        type: "icon",
        name: "Icon",
        iconName: "Sparkles",
        iconSize: 24,
        styles: {
          color: "#65D99A",
          backgroundColor: "rgba(101, 217, 154, 0.14)",
          padding: "12px",
          borderRadius: "14px",
        },
      };
    case "divider":
      return {
        id: makeId("div"),
        type: "divider",
        name: "Divider",
        styles: { width: "100%", margin: "8px 0" },
      };
    case "spacer":
      return {
        id: makeId("spc"),
        type: "spacer",
        name: "Spacer",
        styles: { width: "100%", minHeight: "32px" },
      };
    case "widget":
      return {
        id: makeId("wdg"),
        type: "widget",
        name: extra?.widgetKind === "redeem_card" ? "Redeem Card Widget" : "Marketplace Preview Widget",
        widgetKind: extra?.widgetKind ?? "marketplace_preview",
        styles: { width: "100%" },
      };
  }
}

export function findNode(tree: EditorNode[], id: string): EditorNode | null {
  for (const n of tree) {
    if (n.id === id) return n;
    if (n.children) {
      const found = findNode(n.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function updateNode(
  tree: EditorNode[],
  id: string,
  updater: (node: EditorNode) => EditorNode
): EditorNode[] {
  return tree.map((n) => {
    if (n.id === id) return updater(n);
    if (n.children) return { ...n, children: updateNode(n.children, id, updater) };
    return n;
  });
}

export function updateNodeStyle(
  tree: EditorNode[],
  id: string,
  bp: Breakpoint,
  patch: Partial<NodeStyles>
): EditorNode[] {
  return updateNode(tree, id, (n) => {
    if (bp === "desktop") return { ...n, styles: { ...n.styles, ...patch } };
    if (bp === "tablet") return { ...n, tablet: { ...(n.tablet ?? {}), ...patch } };
    return { ...n, mobile: { ...(n.mobile ?? {}), ...patch } };
  });
}

export function removeNode(tree: EditorNode[], id: string): { tree: EditorNode[]; removed: EditorNode | null } {
  let removed: EditorNode | null = null;
  function filterList(list: EditorNode[]): EditorNode[] {
    const out: EditorNode[] = [];
    for (const n of list) {
      if (n.id === id) {
        removed = n;
        continue;
      }
      out.push(n.children ? { ...n, children: filterList(n.children) } : n);
    }
    return out;
  }
  return { tree: filterList(tree), removed };
}

export function insertNode(
  tree: EditorNode[],
  newNode: EditorNode,
  targetContainerId?: string | null
): EditorNode[] {
  if (!targetContainerId) return [...tree, newNode];
  const target = findNode(tree, targetContainerId);
  if (target && (target.type === "section" || target.type === "container")) {
    return updateNode(tree, targetContainerId, (n) => ({
      ...n,
      children: [...(n.children ?? []), newNode],
    }));
  }
  // If selected node is not a container, insert right after it in its parent list
  let inserted = false;
  function insertAfter(list: EditorNode[]): EditorNode[] {
    const out: EditorNode[] = [];
    for (const n of list) {
      if (n.id === targetContainerId) {
        out.push(n, newNode);
        inserted = true;
      } else {
        out.push(n.children ? { ...n, children: insertAfter(n.children) } : n);
      }
    }
    return out;
  }
  const next = insertAfter(tree);
  return inserted ? next : [...tree, newNode];
}

export function duplicateNode(tree: EditorNode[], id: string): { tree: EditorNode[]; newId: string | null } {
  let newId: string | null = null;
  function walk(list: EditorNode[]): EditorNode[] {
    const out: EditorNode[] = [];
    for (const n of list) {
      out.push(n.children ? { ...n, children: walk(n.children) } : n);
      if (n.id === id) {
        const copy = cloneNodeWithNewIds(n);
        newId = copy.id;
        out.push(copy);
      }
    }
    return out;
  }
  return { tree: walk(tree), newId };
}

export function moveNodeOrder(tree: EditorNode[], id: string, dir: -1 | 1): EditorNode[] {
  function reorder(list: EditorNode[]): EditorNode[] {
    const idx = list.findIndex((n) => n.id === id);
    if (idx !== -1) {
      const target = idx + dir;
      if (target < 0 || target >= list.length) return list;
      const copy = [...list];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    }
    return list.map((n) => (n.children ? { ...n, children: reorder(n.children) } : n));
  }
  return reorder(tree);
}

export function moveNodeToTarget(
  tree: EditorNode[],
  sourceId: string,
  targetId: string,
  position: "before" | "after" | "inside"
): EditorNode[] {
  if (sourceId === targetId) return tree;
  const sourceNode = findNode(tree, sourceId);
  if (!sourceNode) return tree;
  // Prevent dropping a parent into its own descendant
  if (sourceNode.children && findNode(sourceNode.children, targetId)) return tree;

  const { tree: withoutSource, removed } = removeNode(tree, sourceId);
  if (!removed) return tree;

  if (position === "inside") {
    return updateNode(withoutSource, targetId, (t) => ({
      ...t,
      children: [...(t.children ?? []), removed],
    }));
  }

  let placed = false;
  function insertRelative(list: EditorNode[]): EditorNode[] {
    const out: EditorNode[] = [];
    for (const n of list) {
      if (n.id === targetId) {
        if (position === "before") out.push(removed!, n);
        else out.push(n, removed!);
        placed = true;
      } else {
        out.push(n.children ? { ...n, children: insertRelative(n.children) } : n);
      }
    }
    return out;
  }
  const result = insertRelative(withoutSource);
  return placed ? result : [...withoutSource, removed];
}
