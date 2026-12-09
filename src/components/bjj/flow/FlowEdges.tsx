import { useMemo } from "react";
import { useNodes, useViewport } from "@xyflow/react";
import { NODE_H, NODE_W, type EdgeKind } from "./flowLayout";

interface EdgeLite {
  id: string;
  source: string;
  target: string;
  data?: { kind?: EdgeKind };
}

// Семантические цвета связей (работают в светлой и тёмной OLED теме):
//   setup   — серый (откуда попадаешь)
//   chain   — primary (куда продолжить / сабмишн)
//   counter — warning-ink пунктир (контры соперника)
//   alt     — серый мелкий пунктир (альтернативы)
const EDGE_STYLE: Record<
  EdgeKind,
  { stroke: string; width: number; dash?: string; baseOpacity: number; arrow: boolean }
> = {
  setup: {
    stroke: "var(--color-muted-foreground)",
    width: 1.6,
    baseOpacity: 0.65,
    arrow: true,
  },
  chain: {
    stroke: "var(--color-primary)",
    width: 2.1,
    baseOpacity: 0.88,
    arrow: true,
  },
  counter: {
    stroke: "var(--warning-ink)",
    width: 2.0,
    dash: "6 4",
    baseOpacity: 0.85,
    arrow: true,
  },
  alt: {
    stroke: "var(--color-muted-foreground)",
    width: 1.4,
    dash: "2 4",
    baseOpacity: 0.5,
    arrow: false,
  },
};

// Свой слой SVG-рёбер поверх React Flow: берёт реальные ширины/высоты узлов,
// разносит точки выхода (fan-out) и гасит неактивные связи при инспекции узла.
export function FlowEdges({
  edges,
  inspectedId,
}: {
  edges: EdgeLite[];
  inspectedId?: string | null;
}) {
  const nodes = useNodes();
  const { x, y, zoom } = useViewport();

  const rendered = useMemo(() => {
    const boxes = new Map(
      nodes.map((n) => [
        n.id,
        {
          x: n.position.x,
          y: n.position.y,
          w: n.measured?.width ?? n.width ?? NODE_W,
          h: n.measured?.height ?? n.height ?? NODE_H,
        },
      ]),
    );

    // Группируем исходящие/входящие по source, чтобы разносить порты на грани (fan-out)
    const outGroups = new Map<string, EdgeLite[]>();
    for (const e of edges) {
      const list = outGroups.get(e.source) ?? [];
      list.push(e);
      outGroups.set(e.source, list);
    }

    const inactive: React.ReactNode[] = [];
    const active: React.ReactNode[] = [];

    for (const e of edges) {
      const s = boxes.get(e.source);
      const t = boxes.get(e.target);
      if (!s || !t) continue;

      const kind: EdgeKind = e.data?.kind ?? "chain";
      const cfg = EDGE_STYLE[kind];
      const isInspecting = inspectedId != null;
      const isHighlighted = !isInspecting || e.source === inspectedId || e.target === inspectedId;

      const siblings = outGroups.get(e.source) ?? [e];
      const idx = siblings.indexOf(e);
      const fanOffset =
        siblings.length > 1
          ? Math.max(-44, Math.min(44, (idx - (siblings.length - 1) / 2) * 12))
          : 0;

      const sx = s.x + s.w / 2 + fanOffset;
      const sy = s.y + s.h;
      const tx = t.x + t.w / 2;
      const ty = t.y;
      const my = (sy + ty) / 2;
      const d = `M ${sx} ${sy} C ${sx} ${my}, ${tx} ${my}, ${tx} ${ty}`;

      const strokeWidth = isInspecting && isHighlighted ? cfg.width + 0.6 : cfg.width;
      const strokeOpacity = isInspecting ? (isHighlighted ? 1 : 0.14) : cfg.baseOpacity;

      if (isInspecting && isHighlighted) {
        // Halo-подложка под активным ребром для чистых пересечений
        active.push(
          <path
            key={`${e.id}-halo`}
            d={d}
            fill="none"
            stroke="var(--map-bg)"
            strokeWidth={strokeWidth + 3}
            strokeLinecap="round"
          />,
        );
      }

      const pathEl = (
        <path
          key={e.id}
          d={d}
          fill="none"
          stroke={cfg.stroke}
          strokeWidth={strokeWidth}
          strokeOpacity={strokeOpacity}
          strokeDasharray={cfg.dash}
          strokeLinecap="round"
          markerEnd={cfg.arrow ? "url(#rf-arrow)" : undefined}
        />
      );

      if (isInspecting && isHighlighted) active.push(pathEl);
      else inactive.push(pathEl);
    }

    return [...inactive, ...active];
  }, [nodes, edges, inspectedId]);

  return (
    <svg
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        overflow: "visible",
        zIndex: 0,
      }}
    >
      <defs>
        <marker id="rf-arrow" markerWidth="7" markerHeight="7" refX="5.5" refY="3" orient="auto">
          <path d="M0 0 L6 3 L0 6 z" fill="context-stroke" />
        </marker>
      </defs>
      <g transform={`translate(${x} ${y}) scale(${zoom})`}>{rendered}</g>
    </svg>
  );
}
