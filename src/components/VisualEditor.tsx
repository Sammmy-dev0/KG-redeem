"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Undo2,
  Redo2,
  Save,
  Eye,
  Rocket,
  Monitor,
  Tablet,
  Smartphone,
  Plus,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  EyeOff,
  RotateCcw,
  Layers,
  Box,
  Type,
  MousePointerClick,
  Image as ImageIcon,
  Sparkles,
  Minus,
  MoveVertical,
  LayoutGrid,
  GripVertical,
  Upload,
} from "lucide-react";
import type { Breakpoint, EditorNode, NodeStyles, NodeType, SitePage } from "@/lib/editor";
import {
  createComponentNode,
  duplicateNode,
  findNode,
  insertNode,
  moveNodeOrder,
  moveNodeToTarget,
  removeNode,
  updateNode,
  updateNodeStyle,
} from "@/lib/editorTreeOps";
import { EDITOR_ICON_NAMES, RenderIcon } from "./IconMap";

const PALETTE: Array<{
  type: NodeType;
  label: string;
  icon: typeof Box;
  widgetKind?: EditorNode["widgetKind"];
}> = [
  { type: "section", label: "Section", icon: LayoutGrid },
  { type: "container", label: "Container", icon: Box },
  { type: "heading", label: "Heading", icon: Type },
  { type: "text", label: "Text", icon: Type },
  { type: "button", label: "Button", icon: MousePointerClick },
  { type: "image", label: "Image", icon: ImageIcon },
  { type: "icon", label: "Icon", icon: Sparkles },
  { type: "divider", label: "Divider", icon: Minus },
  { type: "spacer", label: "Spacer", icon: MoveVertical },
  { type: "widget", label: "Redeem Card", icon: Sparkles, widgetKind: "redeem_card" },
  { type: "widget", label: "Catalog Grid", icon: LayoutGrid, widgetKind: "marketplace_preview" },
];

const FONTS = [
  { label: "System UI", value: "" },
  { label: "Modern Sans (Segoe / Inter)", value: "'Inter', system-ui, -apple-system, sans-serif" },
  { label: "Editorial Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Monospace", value: "ui-monospace, SFMono-Regular, Menlo, monospace" },
];

function effectiveStyles(node: EditorNode, bp: Breakpoint): NodeStyles {
  if (bp === "desktop") return node.styles;
  if (bp === "tablet") return { ...node.styles, ...(node.tablet ?? {}) };
  return { ...node.styles, ...(node.tablet ?? {}), ...(node.mobile ?? {}) };
}

function toPreviewCss(s: NodeStyles): CSSProperties {
  const css: CSSProperties = {};
  if (s.display) css.display = s.display;
  if (s.flexDirection) css.flexDirection = s.flexDirection;
  if (s.flexWrap) css.flexWrap = s.flexWrap;
  if (s.justifyContent) css.justifyContent = s.justifyContent;
  if (s.alignItems) css.alignItems = s.alignItems;
  if (s.display === "grid" && s.gridCols) css.gridTemplateColumns = `repeat(${s.gridCols}, minmax(0, 1fr))`;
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
  if (s.hidden) css.opacity = 0.35;
  return css;
}

const smInp =
  "w-full rounded-[8px] border border-[#ecedec] bg-white px-2.5 py-1.5 text-xs text-[#151717] outline-none focus:border-[#2d79f3]";

export default function VisualEditor({
  api,
  uploadImage,
}: {
  api: (path: string, body?: unknown) => Promise<any>;
  uploadImage: (file: File) => Promise<string>;
}) {
  const [pages, setPages] = useState<SitePage[]>([]);
  const [pageKey, setPageKey] = useState("home");
  const [tree, setTree] = useState<EditorNode[]>([]);
  const [past, setPast] = useState<EditorNode[][]>([]);
  const [future, setFuture] = useState<EditorNode[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [bp, setBp] = useState<Breakpoint>("desktop");
  const [leftTab, setLeftTab] = useState<"components" | "layers">("components");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [dragData, setDragData] = useState<{ kind: "existing"; id: string } | { kind: "new"; type: NodeType; widgetKind?: EditorNode["widgetKind"] } | null>(null);
  const resizeRef = useRef<{ id: string; startX: number; startY: number; startW: number; startH: number } | null>(null);

  const loadPages = useCallback(
    async (keepKey?: string) => {
      const d = await api("editor/pages");
      const list = (d.pages ?? []) as SitePage[];
      setPages(list);
      const targetKey = keepKey || pageKey;
      const picked = list.find((p) => p.page_key === targetKey) ?? list[0];
      if (picked) {
        setPageKey(picked.page_key);
        setTree(picked.draft_tree);
        setPast([]);
        setFuture([]);
        setSelectedId(picked.draft_tree[0]?.id ?? null);
      }
    },
    [api, pageKey]
  );

  useEffect(() => {
    loadPages().catch((e) => setStatus({ ok: false, msg: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentPage = pages.find((p) => p.page_key === pageKey) ?? null;
  const selectedNode = selectedId ? findNode(tree, selectedId) : null;

  const commitTree = useCallback(
    (next: EditorNode[]) => {
      setPast((p) => [...p.slice(-39), tree]);
      setFuture([]);
      setTree(next);
    },
    [tree]
  );

  const undo = useCallback(() => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [tree, ...f]);
    setTree(prev);
  }, [past, tree]);

  const redo = useCallback(() => {
    if (!future.length) return;
    const [next, ...rest] = future;
    setFuture(rest);
    setPast((p) => [...p, tree]);
    setTree(next);
  }, [future, tree]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (editingTextId) return;
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        if (editingTextId) return;
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, editingTextId]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      const nw = Math.max(80, Math.round(r.startW + (e.clientX - r.startX)));
      const nh = Math.max(24, Math.round(r.startH + (e.clientY - r.startY)));
      setTree((curr) => updateNodeStyle(curr, r.id, bp, { width: `${nw}px`, minHeight: `${nh}px` }));
    };
    const onUp = () => {
      if (resizeRef.current) {
        resizeRef.current = null;
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [bp]);

  function selectPage(key: string) {
    const picked = pages.find((p) => p.page_key === key);
    if (!picked) return;
    setPageKey(picked.page_key);
    setTree(picked.draft_tree);
    setPast([]);
    setFuture([]);
    setSelectedId(picked.draft_tree[0]?.id ?? null);
    setEditingTextId(null);
    setStatus(null);
  }

  async function saveDraft() {
    setBusy(true);
    setStatus(null);
    try {
      await api("editor/save", { pageKey, tree });
      setPages((ps) => ps.map((p) => (p.page_key === pageKey ? { ...p, draft_tree: tree } : p)));
      setStatus({ ok: true, msg: "Draft saved." });
    } catch (e: unknown) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function previewPage() {
    await saveDraft();
    const target = currentPage?.slug || "/";
    window.open(`${target}?preview=1`, "_blank", "noopener,noreferrer");
  }

  async function publishPage() {
    setBusy(true);
    setStatus(null);
    try {
      await api("editor/publish", { pageKey, tree });
      setPages((ps) =>
        ps.map((p) => (p.page_key === pageKey ? { ...p, draft_tree: tree, published_tree: tree } : p))
      );
      setStatus({ ok: true, msg: "Published live!" });
    } catch (e: unknown) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function resetPage() {
    if (!confirm("Reset draft to default template?")) return;
    setBusy(true);
    try {
      await api("editor/reset", { pageKey });
      await loadPages(pageKey);
      setStatus({ ok: true, msg: "Reset to default template." });
    } catch (e: unknown) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function createCustomPage(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const slug = newSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
      const res = await api("editor/create", { title: newTitle.trim(), slug });
      setNewPageOpen(false);
      setNewTitle("");
      setNewSlug("");
      await loadPages(res.pageKey);
      setStatus({ ok: true, msg: `Created /p/${slug}` });
    } catch (e: unknown) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function deleteCustomPage() {
    if (!currentPage || currentPage.is_system) return;
    if (!confirm(`Delete page "${currentPage.title}"?`)) return;
    setBusy(true);
    try {
      await api("editor/delete", { pageKey });
      await loadPages("home");
      setStatus({ ok: true, msg: "Page deleted." });
    } catch (e: unknown) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function addComponent(type: NodeType, widgetKind?: EditorNode["widgetKind"], targetId?: string | null) {
    const node = createComponentNode(type, { widgetKind });
    const next = insertNode(tree, node, targetId ?? selectedId);
    commitTree(next);
    setSelectedId(node.id);
  }

  function handleDropOnTarget(e: React.DragEvent, targetId: string | null, pos: "before" | "after" | "inside") {
    e.preventDefault();
    e.stopPropagation();
    if (!dragData) return;
    if (dragData.kind === "new") {
      const node = createComponentNode(dragData.type, { widgetKind: dragData.widgetKind });
      const next = insertNode(tree, node, targetId);
      commitTree(next);
      setSelectedId(node.id);
    } else if (targetId) {
      commitTree(moveNodeToTarget(tree, dragData.id, targetId, pos));
    }
    setDragData(null);
  }

  function renderLayerItem(node: EditorNode, depth = 0) {
    const isSel = selectedId === node.id;
    const eff = effectiveStyles(node, bp);
    return (
      <div key={node.id}>
        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            setDragData({ kind: "existing", id: node.id });
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) =>
            handleDropOnTarget(
              e,
              node.id,
              node.type === "section" || node.type === "container" ? "inside" : "after"
            )
          }
          onClick={() => setSelectedId(node.id)}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`group flex cursor-pointer items-center gap-1.5 rounded-[8px] py-1.5 pr-2 text-xs transition ${
            isSel ? "bg-[#2d79f3] text-white" : "text-[#151717] hover:bg-[#f4f5f7]"
          }`}
        >
          <GripVertical className="h-3 w-3 shrink-0 opacity-50" />
          <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
          <button
            type="button"
            title="Toggle visibility"
            onClick={(e) => {
              e.stopPropagation();
              commitTree(updateNodeStyle(tree, node.id, bp, { hidden: !eff.hidden }));
            }}
            className="opacity-70 hover:opacity-100"
          >
            {eff.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          </button>
          <button
            type="button"
            title="Delete"
            onClick={(e) => {
              e.stopPropagation();
              commitTree(removeNode(tree, node.id).tree);
              if (isSel) setSelectedId(null);
            }}
            className="opacity-70 hover:opacity-100"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
        {(node.children ?? []).map((c) => renderLayerItem(c, depth + 1))}
      </div>
    );
  }

  function renderCanvasNode(node: EditorNode) {
    const isSel = selectedId === node.id;
    const isContainer = node.type === "section" || node.type === "container";
    const eff = effectiveStyles(node, bp);
    const css = toPreviewCss(eff);
    const isEditing = editingTextId === node.id;

    const handleStartResize = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const parentEl = (e.currentTarget as HTMLElement).parentElement;
      if (!parentEl) return;
      const rect = parentEl.getBoundingClientRect();
      resizeRef.current = {
        id: node.id,
        startX: e.clientX,
        startY: e.clientY,
        startW: rect.width,
        startH: rect.height,
      };
    };

    const inner = () => {
      if (isEditing && (node.type === "heading" || node.type === "text" || node.type === "button")) {
        return (
          <textarea
            autoFocus
            rows={node.type === "text" ? 3 : 1}
            value={node.text ?? ""}
            onChange={(e) => setTree((curr) => updateNode(curr, node.id, (n) => ({ ...n, text: e.target.value })))}
            onBlur={() => setEditingTextId(null)}
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded border border-[#2d79f3] bg-black/40 px-2 py-1 text-inherit outline-none"
          />
        );
      }
      switch (node.type) {
        case "section":
        case "container":
          return (
            <>
              {(node.children ?? []).map((c) => renderCanvasNode(c))}
              {(node.children ?? []).length === 0 && (
                <div className="rounded-xl border border-dashed border-white/25 p-4 text-center text-xs text-white/60">
                  Drop components here or click &ldquo;+&rdquo; in Components
                </div>
              )}
            </>
          );
        case "heading": {
          const Tag = node.tag ?? "h2";
          return <Tag>{node.text}</Tag>;
        }
        case "text":
          return <span style={{ whiteSpace: "pre-wrap" }}>{node.text}</span>;
        case "button":
          return (
            <span className="inline-flex items-center gap-2">
              <span>{node.text || "Button"}</span>
              {node.iconName && <RenderIcon name={node.iconName} size={16} />}
            </span>
          );
        case "image":
          return node.src ? (
            <img src={node.src} alt={node.alt || node.name} className="max-w-full rounded-inherit" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: css.borderRadius }} />
          ) : (
            <span className="text-xs text-white/60">No image source</span>
          );
        case "icon":
          return <RenderIcon name={node.iconName} size={node.iconSize ?? 22} />;
        case "divider":
          return <div className="h-[1px] w-full bg-white/20" />;
        case "spacer":
          return <div className="flex h-full min-h-[20px] items-center justify-center text-[10px] text-white/30">Spacer</div>;
        case "widget":
          return (
            <div className="rounded-2xl border border-dashed border-[#65D99A]/50 bg-[#153522]/80 p-5 text-center text-xs text-[#65D99A]">
              Live App Widget: <strong>{node.widgetKind === "redeem_card" ? "Redeem Key Card" : "Marketplace Catalog Grid"}</strong>
              <p className="mt-1 text-[11px] text-[#A5B5A9]">Protected interactive component (renders live on site)</p>
            </div>
          );
      }
    };

    return (
      <div
        key={node.id}
        draggable={!isEditing}
        onDragStart={(e) => {
          e.stopPropagation();
          setDragData({ kind: "existing", id: node.id });
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => handleDropOnTarget(e, node.id, isContainer ? "inside" : "after")}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedId(node.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (node.type === "heading" || node.type === "text" || node.type === "button") {
            setEditingTextId(node.id);
          }
        }}
        style={css}
        className={`relative transition-shadow ${
          isSel ? "ring-2 ring-[#2d79f3] ring-offset-2 ring-offset-[#071B10]" : "hover:outline hover:outline-1 hover:outline-[#2d79f3]/60"
        }`}
      >
        {isSel && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute -top-7 left-0 z-20 flex items-center gap-1 rounded-t-md bg-[#2d79f3] px-2 py-0.5 text-[11px] font-medium text-white shadow"
          >
            <span className="max-w-[120px] truncate">{node.name}</span>
            <button type="button" onClick={() => commitTree(moveNodeOrder(tree, node.id, -1))} title="Move up">
              <ArrowUp className="h-3 w-3" />
            </button>
            <button type="button" onClick={() => commitTree(moveNodeOrder(tree, node.id, 1))} title="Move down">
              <ArrowDown className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                const res = duplicateNode(tree, node.id);
                commitTree(res.tree);
                if (res.newId) setSelectedId(res.newId);
              }}
              title="Duplicate"
            >
              <Copy className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                commitTree(removeNode(tree, node.id).tree);
                setSelectedId(null);
              }}
              title="Delete"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}

        {inner()}

        {isSel && (
          <div
            onMouseDown={handleStartResize}
            title="Drag to resize width & height"
            className="absolute -bottom-1.5 -right-1.5 z-20 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#2d79f3] shadow"
          />
        )}
      </div>
    );
  }

  const selStyles = selectedNode ? effectiveStyles(selectedNode, bp) : null;
  const setSelStyle = (patch: Partial<NodeStyles>) => {
    if (!selectedNode) return;
    commitTree(updateNodeStyle(tree, selectedNode.id, bp, patch));
  };

  return (
    <div className="space-y-4">
      {/* Top Editor Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-white p-4 text-[#151717] shadow-xl shadow-black/25">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={pageKey}
            onChange={(e) => selectPage(e.target.value)}
            className="rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 py-2 text-sm font-medium outline-none focus:border-[#2d79f3]"
            aria-label="Select Page"
          >
            {pages.map((p) => (
              <option key={p.page_key} value={p.page_key}>
                {p.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setNewPageOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-[10px] border border-[#ecedec] px-3 py-2 text-xs font-medium hover:border-[#2d79f3]"
          >
            <Plus className="h-3.5 w-3.5" /> New Page
          </button>
          {currentPage && !currentPage.is_system && (
            <button
              type="button"
              onClick={deleteCustomPage}
              className="inline-flex items-center gap-1 rounded-[10px] border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Page
            </button>
          )}
        </div>

        {/* Viewport Switcher */}
        <div className="flex items-center gap-1 rounded-[10px] border border-[#ecedec] bg-[#f4f5f7] p-1">
          {(
            [
              ["desktop", Monitor, "Desktop"],
              ["tablet", Tablet, "Tablet"],
              ["mobile", Smartphone, "Mobile"],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setBp(id)}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-xs font-medium transition ${
                bp === id ? "bg-white text-[#151717] shadow-sm" : "text-[#6b7280] hover:text-[#151717]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!past.length}
            onClick={undo}
            title="Undo (Ctrl+Z)"
            className="rounded-[10px] border border-[#ecedec] p-2 hover:border-[#2d79f3] disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!future.length}
            onClick={redo}
            title="Redo (Ctrl+Y)"
            className="rounded-[10px] border border-[#ecedec] p-2 hover:border-[#2d79f3] disabled:opacity-40"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={resetPage}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#ecedec] px-3 py-2 text-xs font-medium hover:border-[#2d79f3] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={saveDraft}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#ecedec] px-3 py-2 text-xs font-medium hover:border-[#2d79f3] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={previewPage}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#2d79f3] px-3 py-2 text-xs font-medium text-[#2d79f3] hover:bg-[#2d79f3]/5 disabled:opacity-50"
          >
            <Eye className="h-3.5 w-3.5" /> Preview
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={publishPage}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#151717] px-4 py-2 text-xs font-semibold text-white hover:bg-[#252727] disabled:opacity-50"
          >
            <Rocket className="h-3.5 w-3.5" /> Publish
          </button>
        </div>
      </div>

      {newPageOpen && (
        <form
          onSubmit={createCustomPage}
          className="flex flex-wrap items-center gap-3 rounded-[16px] bg-white p-4 text-[#151717] shadow-lg"
        >
          <input
            required
            placeholder="Page title (e.g. FAQ)"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded-[10px] border border-[#ecedec] px-3 py-2 text-sm outline-none focus:border-[#2d79f3]"
          />
          <input
            required
            placeholder="URL slug (e.g. faq -> /p/faq)"
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value)}
            className="rounded-[10px] border border-[#ecedec] px-3 py-2 text-sm outline-none focus:border-[#2d79f3]"
          />
          <button className="rounded-[10px] bg-[#151717] px-4 py-2 text-xs font-semibold text-white">Create</button>
          <button type="button" onClick={() => setNewPageOpen(false)} className="text-xs text-[#6b7280]">
            Cancel
          </button>
        </form>
      )}

      {status && (
        <p
          role="status"
          className={`rounded-[12px] px-4 py-2.5 text-sm font-medium ${
            status.ok ? "border border-emerald-200 bg-emerald-50 text-emerald-700" : "border border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {status.msg}
        </p>
      )}

      {/* 3-Panel Studio */}
      <div className="grid gap-4 lg:grid-cols-[250px_1fr_300px]">
        {/* Left: Components + Layers */}
        <div className="flex flex-col rounded-[20px] bg-white p-4 text-[#151717] shadow-xl shadow-black/25">
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-[10px] border border-[#ecedec] bg-[#f4f5f7] p-1 text-xs">
            <button
              type="button"
              onClick={() => setLeftTab("components")}
              className={`rounded-[8px] py-1.5 font-medium ${
                leftTab === "components" ? "bg-white text-[#151717] shadow-sm" : "text-[#6b7280]"
              }`}
            >
              Components
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("layers")}
              className={`inline-flex items-center justify-center gap-1 rounded-[8px] py-1.5 font-medium ${
                leftTab === "layers" ? "bg-white text-[#151717] shadow-sm" : "text-[#6b7280]"
              }`}
            >
              <Layers className="h-3 w-3" /> Layers
            </button>
          </div>

          {leftTab === "components" ? (
            <div className="grid grid-cols-2 gap-2">
              {PALETTE.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    draggable
                    onDragStart={() => setDragData({ kind: "new", type: item.type, widgetKind: item.widgetKind })}
                    onClick={() => addComponent(item.type, item.widgetKind)}
                    className="flex flex-col items-center gap-1.5 rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-3 text-xs font-medium text-[#151717] transition hover:border-[#2d79f3] hover:bg-white"
                  >
                    <Icon className="h-4 w-4 text-[#2d79f3]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="max-h-[600px] space-y-0.5 overflow-y-auto">
              {tree.length === 0 ? (
                <p className="text-xs text-[#6b7280]">No layers yet. Add a Section from Components.</p>
              ) : (
                tree.map((n) => renderLayerItem(n))
              )}
            </div>
          )}
        </div>

        {/* Center: Live Responsive Canvas */}
        <div
          className="flex min-h-[640px] justify-center overflow-auto rounded-[20px] border border-white/10 bg-[#141414] p-4 shadow-inner"
          onClick={() => setSelectedId(null)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleDropOnTarget(e, null, "after")}
        >
          <div
            style={{
              width: bp === "desktop" ? "100%" : bp === "tablet" ? "768px" : "390px",
              transition: "width 200ms ease",
            }}
            className="min-h-[580px] rounded-2xl border border-white/10 bg-gradient-to-b from-[#071B10] via-[#102719] to-[#071B10] p-4 text-[#F5F7F5] shadow-2xl"
          >
            {tree.length === 0 ? (
              <div className="flex h-full min-h-[300px] items-center justify-center rounded-xl border border-dashed border-white/20 text-sm text-[#A5B5A9]">
                Drag or click a Section from the left panel to start building.
              </div>
            ) : (
              tree.map((n) => renderCanvasNode(n))
            )}
          </div>
        </div>

        {/* Right: Properties Inspector */}
        <div className="max-h-[720px] space-y-4 overflow-y-auto rounded-[20px] bg-white p-4 text-[#151717] shadow-xl shadow-black/25">
          <div className="flex items-center justify-between border-b border-[#ecedec] pb-2">
            <h2 className="text-sm font-semibold">Properties</h2>
            <span className="rounded-full bg-[#2d79f3]/10 px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#2d79f3]">
              {bp}
            </span>
          </div>

          {!selectedNode || !selStyles ? (
            <p className="text-xs text-[#6b7280]">Click any element or section on the canvas to edit its properties.</p>
          ) : (
            <div className="space-y-3 text-xs">
              <label className="block">
                <span className="mb-1 block font-medium text-[#6b7280]">Element Name</span>
                <input
                  className={smInp}
                  value={selectedNode.name}
                  onChange={(e) =>
                    commitTree(updateNode(tree, selectedNode.id, (n) => ({ ...n, name: e.target.value })))
                  }
                />
              </label>

              {(selectedNode.type === "heading" || selectedNode.type === "text" || selectedNode.type === "button") && (
                <label className="block">
                  <span className="mb-1 block font-medium text-[#6b7280]">Text Content</span>
                  <textarea
                    rows={selectedNode.type === "text" ? 3 : 2}
                    className={smInp}
                    value={selectedNode.text ?? ""}
                    onChange={(e) =>
                      commitTree(updateNode(tree, selectedNode.id, (n) => ({ ...n, text: e.target.value })))
                    }
                  />
                </label>
              )}

              {selectedNode.type === "heading" && (
                <label className="block">
                  <span className="mb-1 block font-medium text-[#6b7280]">Heading Tag</span>
                  <select
                    className={smInp}
                    value={selectedNode.tag ?? "h2"}
                    onChange={(e) =>
                      commitTree(
                        updateNode(tree, selectedNode.id, (n) => ({
                          ...n,
                          tag: e.target.value as "h1" | "h2" | "h3",
                        }))
                      )
                    }
                  >
                    <option value="h1">H1</option>
                    <option value="h2">H2</option>
                    <option value="h3">H3</option>
                  </select>
                </label>
              )}

              {selectedNode.type === "button" && (
                <label className="block">
                  <span className="mb-1 block font-medium text-[#6b7280]">Link URL</span>
                  <input
                    className={smInp}
                    placeholder="/login or https://..."
                    value={selectedNode.href ?? ""}
                    onChange={(e) =>
                      commitTree(updateNode(tree, selectedNode.id, (n) => ({ ...n, href: e.target.value })))
                    }
                  />
                </label>
              )}

              {selectedNode.type === "image" && (
                <div className="space-y-2">
                  <label className="block">
                    <span className="mb-1 block font-medium text-[#6b7280]">Image URL</span>
                    <input
                      className={smInp}
                      value={selectedNode.src ?? ""}
                      onChange={(e) =>
                        commitTree(updateNode(tree, selectedNode.id, (n) => ({ ...n, src: e.target.value })))
                      }
                    />
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#ecedec] px-2.5 py-1.5 text-xs font-medium hover:border-[#2d79f3]">
                    <Upload className="h-3.5 w-3.5 text-[#2d79f3]" /> Upload Image
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const url = await uploadImage(f);
                          commitTree(updateNode(tree, selectedNode.id, (n) => ({ ...n, src: url })));
                          setStatus({ ok: true, msg: "Image uploaded." });
                        } catch (err: unknown) {
                          setStatus({ ok: false, msg: (err as Error).message });
                        }
                      }}
                    />
                  </label>
                </div>
              )}

              {(selectedNode.type === "icon" || selectedNode.type === "button") && (
                <div className="space-y-1.5">
                  <span className="block font-medium text-[#6b7280]">Icon</span>
                  <div className="grid grid-cols-6 gap-1 rounded-[10px] border border-[#ecedec] p-1.5">
                    {EDITOR_ICON_NAMES.map((iconName) => (
                      <button
                        key={iconName}
                        type="button"
                        onClick={() =>
                          commitTree(updateNode(tree, selectedNode.id, (n) => ({ ...n, iconName })))
                        }
                        title={iconName}
                        className={`flex items-center justify-center rounded p-1.5 ${
                          selectedNode.iconName === iconName ? "bg-[#2d79f3] text-white" : "hover:bg-[#f4f5f7]"
                        }`}
                      >
                        <RenderIcon name={iconName} size={14} />
                      </button>
                    ))}
                  </div>
                  {selectedNode.type === "icon" && (
                    <label className="block">
                      <span className="mb-1 block font-medium text-[#6b7280]">Icon Size (px)</span>
                      <input
                        type="number"
                        min={12}
                        max={96}
                        className={smInp}
                        value={selectedNode.iconSize ?? 22}
                        onChange={(e) =>
                          commitTree(
                            updateNode(tree, selectedNode.id, (n) => ({
                              ...n,
                              iconSize: Number(e.target.value),
                            }))
                          )
                        }
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Layout Controls */}
              {(selectedNode.type === "section" || selectedNode.type === "container") && (
                <div className="space-y-2 border-t border-[#ecedec] pt-3">
                  <p className="font-semibold text-[#151717]">Layout</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label>
                      <span className="text-[11px] text-[#6b7280]">Display</span>
                      <select
                        className={smInp}
                        value={selStyles.display ?? "flex"}
                        onChange={(e) => setSelStyle({ display: e.target.value as NodeStyles["display"] })}
                      >
                        <option value="flex">Flex</option>
                        <option value="grid">Grid</option>
                        <option value="block">Block</option>
                      </select>
                    </label>
                    {selStyles.display === "grid" ? (
                      <label>
                        <span className="text-[11px] text-[#6b7280]">Columns</span>
                        <input
                          type="number"
                          min={1}
                          max={4}
                          className={smInp}
                          value={selStyles.gridCols ?? 3}
                          onChange={(e) => setSelStyle({ gridCols: Number(e.target.value) })}
                        />
                      </label>
                    ) : (
                      <label>
                        <span className="text-[11px] text-[#6b7280]">Direction</span>
                        <select
                          className={smInp}
                          value={selStyles.flexDirection ?? "column"}
                          onChange={(e) =>
                            setSelStyle({ flexDirection: e.target.value as NodeStyles["flexDirection"] })
                          }
                        >
                          <option value="column">Vertical</option>
                          <option value="row">Horizontal</option>
                        </select>
                      </label>
                    )}
                    <label>
                      <span className="text-[11px] text-[#6b7280]">Justify</span>
                      <select
                        className={smInp}
                        value={selStyles.justifyContent ?? "flex-start"}
                        onChange={(e) =>
                          setSelStyle({ justifyContent: e.target.value as NodeStyles["justifyContent"] })
                        }
                      >
                        <option value="flex-start">Start</option>
                        <option value="center">Center</option>
                        <option value="flex-end">End</option>
                        <option value="space-between">Space Between</option>
                      </select>
                    </label>
                    <label>
                      <span className="text-[11px] text-[#6b7280]">Align</span>
                      <select
                        className={smInp}
                        value={selStyles.alignItems ?? "stretch"}
                        onChange={(e) => setSelStyle({ alignItems: e.target.value as NodeStyles["alignItems"] })}
                      >
                        <option value="stretch">Stretch</option>
                        <option value="flex-start">Start</option>
                        <option value="center">Center</option>
                        <option value="flex-end">End</option>
                      </select>
                    </label>
                    <label className="col-span-2">
                      <span className="text-[11px] text-[#6b7280]">Gap</span>
                      <input
                        className={smInp}
                        placeholder="e.g. 16px"
                        value={selStyles.gap ?? ""}
                        onChange={(e) => setSelStyle({ gap: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Typography */}
              <div className="space-y-2 border-t border-[#ecedec] pt-3">
                <p className="font-semibold text-[#151717]">Typography</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="col-span-2">
                    <span className="text-[11px] text-[#6b7280]">Font Family</span>
                    <select
                      className={smInp}
                      value={selStyles.fontFamily ?? ""}
                      onChange={(e) => setSelStyle({ fontFamily: e.target.value })}
                    >
                      {FONTS.map((f) => (
                        <option key={f.label} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Font Size</span>
                    <input
                      className={smInp}
                      placeholder="16px"
                      value={selStyles.fontSize ?? ""}
                      onChange={(e) => setSelStyle({ fontSize: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Weight</span>
                    <select
                      className={smInp}
                      value={selStyles.fontWeight ?? "400"}
                      onChange={(e) => setSelStyle({ fontWeight: e.target.value })}
                    >
                      <option value="400">Regular</option>
                      <option value="500">Medium</option>
                      <option value="600">Semibold</option>
                      <option value="700">Bold</option>
                    </select>
                  </label>
                  <label className="col-span-2">
                    <span className="text-[11px] text-[#6b7280]">Text Align</span>
                    <select
                      className={smInp}
                      value={selStyles.textAlign ?? "left"}
                      onChange={(e) => setSelStyle({ textAlign: e.target.value as NodeStyles["textAlign"] })}
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Colors, Spacing & Borders */}
              <div className="space-y-2 border-t border-[#ecedec] pt-3">
                <p className="font-semibold text-[#151717]">Colors, Spacing &amp; Borders</p>
                <div className="grid grid-cols-2 gap-2">
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Text Color</span>
                    <input
                      className={smInp}
                      placeholder="#F5F7F5"
                      value={selStyles.color ?? ""}
                      onChange={(e) => setSelStyle({ color: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Background</span>
                    <input
                      className={smInp}
                      placeholder="#153522"
                      value={selStyles.backgroundColor ?? ""}
                      onChange={(e) => setSelStyle({ backgroundColor: e.target.value, backgroundGradient: "" })}
                    />
                  </label>
                  <label className="col-span-2">
                    <span className="text-[11px] text-[#6b7280]">Gradient (optional)</span>
                    <input
                      className={smInp}
                      placeholder="linear-gradient(135deg, #153522, #102719)"
                      value={selStyles.backgroundGradient ?? ""}
                      onChange={(e) => setSelStyle({ backgroundGradient: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Width</span>
                    <input
                      className={smInp}
                      placeholder="100% or 320px"
                      value={selStyles.width ?? ""}
                      onChange={(e) => setSelStyle({ width: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Max Width</span>
                    <input
                      className={smInp}
                      placeholder="1024px"
                      value={selStyles.maxWidth ?? ""}
                      onChange={(e) => setSelStyle({ maxWidth: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Padding</span>
                    <input
                      className={smInp}
                      placeholder="24px"
                      value={selStyles.padding ?? ""}
                      onChange={(e) => setSelStyle({ padding: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Margin</span>
                    <input
                      className={smInp}
                      placeholder="0 auto"
                      value={selStyles.margin ?? ""}
                      onChange={(e) => setSelStyle({ margin: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Border Width</span>
                    <input
                      className={smInp}
                      placeholder="1px"
                      value={selStyles.borderWidth ?? ""}
                      onChange={(e) => setSelStyle({ borderWidth: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-[11px] text-[#6b7280]">Border Color</span>
                    <input
                      className={smInp}
                      placeholder="rgba(255,255,255,0.12)"
                      value={selStyles.borderColor ?? ""}
                      onChange={(e) => setSelStyle({ borderColor: e.target.value })}
                    />
                  </label>
                  <label className="col-span-2">
                    <span className="text-[11px] text-[#6b7280]">Border Radius</span>
                    <input
                      className={smInp}
                      placeholder="16px"
                      value={selStyles.borderRadius ?? ""}
                      onChange={(e) => setSelStyle({ borderRadius: e.target.value })}
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 pt-1 text-xs">
                  <input
                    type="checkbox"
                    className="accent-[#2d79f3]"
                    checked={Boolean(selStyles.hidden)}
                    onChange={(e) => setSelStyle({ hidden: e.target.checked })}
                  />
                  Hide on {bp}
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
