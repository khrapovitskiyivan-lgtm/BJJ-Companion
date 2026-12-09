import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { Check, Circle, CircleDot, ChevronDown, ChevronUp, Crown } from "lucide-react";
import {
  FOCUS_H,
  FOCUS_W,
  NODE_H,
  NODE_W,
  type MoreNodeData,
  type OverviewNodeData,
  type TechNodeData,
} from "./flowLayout";
import type { Group, ProgressStatus } from "@/lib/bjj/types";
import { GROUP_LABEL } from "@/lib/bjj/constants";

// Контрастные OKLCH-токены групп из styles.css (WCAG AA в обеих темах)
export const GROUP_COLOR: Record<Group, string> = {
  fundamentals: "var(--group-fundamentals)",
  position: "var(--group-position)",
  submission: "var(--group-submission)",
  sweep: "var(--group-sweep)",
  guard_pass: "var(--group-guard_pass)",
  takedown: "var(--group-takedown)",
  transition: "var(--group-transition)",
  system: "var(--group-system)",
  escape: "var(--group-escape)",
  retention: "var(--group-retention)",
};

const STATUS_LABEL: Record<ProgressStatus, string> = {
  done: "Изучено",
  in_progress: "В процессе",
  not_started: "Не начато",
};

export type TechNode = Node<
  TechNodeData & {
    status?: ProgressStatus;
    dimmed?: boolean;
    crown?: boolean;
    recommended?: boolean;
    inspected?: boolean;
  },
  "tech"
>;

// Пилюля-заголовок зоны раскладки («Откуда попадаешь», «Контры соперника»...)
export function ZoneLabelNode({
  data,
}: NodeProps<Node<{ text: string; tone?: "default" | "primary" | "warn" }, "zone">>) {
  const tone = data.tone ?? "default";
  const style: React.CSSProperties =
    tone === "warn"
      ? {
          background: "var(--warning-soft)",
          borderColor: "var(--warning)",
          color: "var(--warning-ink)",
        }
      : tone === "primary"
        ? {
            background: "var(--color-card)",
            borderColor: "color-mix(in oklab, var(--color-primary) 45%, var(--color-border))",
            color: "var(--color-primary)",
          }
        : {
            background: "var(--color-card)",
            borderColor: "var(--color-border)",
            color: "var(--color-muted-foreground)",
          };

  return (
    <div style={{ width: 220, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
      <span
        style={{
          ...style,
          borderWidth: 1,
          borderStyle: "solid",
          borderRadius: 999,
          padding: "2px 10px",
          fontSize: 11,
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          whiteSpace: "nowrap",
        }}
      >
        {data.text}
      </span>
    </div>
  );
}

// Интерактивная кнопка «+ Ещё N» / «Свернуть» для длинных зон (> 4 узлов)
export function MoreZoneNode({ data }: NodeProps<Node<MoreNodeData, "more">>) {
  return (
    <div
      style={{
        width: 148,
        height: 34,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 5,
        borderRadius: 999,
        border: "1px solid var(--color-border)",
        background: "var(--color-card)",
        color: "var(--color-primary)",
        fontSize: 12,
        fontWeight: 600,
        cursor: "pointer",
        boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
      }}
    >
      {data.expanded ? (
        <>
          <ChevronUp style={{ width: 14, height: 14 }} />
          Свернуть
        </>
      ) : (
        <>
          <ChevronDown style={{ width: 14, height: 14 }} />
          + Ещё {data.hiddenCount}
        </>
      )}
    </div>
  );
}

// Узел позиции для режима «Обзор» (с прогрессом done/total)
export function OverviewPositionNode({
  data,
  selected,
}: NodeProps<Node<OverviewNodeData & { inspected?: boolean }, "overview">>) {
  const t = data.tech;
  const pct = data.total > 0 ? Math.round((data.done / data.total) * 100) : 0;
  const active = selected || data.inspected;

  return (
    <div
      style={{
        width: NODE_W,
        height: NODE_H,
        borderLeft: `5px solid var(--belt-${t.belt})`,
        borderTop: `1px solid ${active ? "var(--color-primary)" : "var(--color-border)"}`,
        borderRight: `1px solid ${active ? "var(--color-primary)" : "var(--color-border)"}`,
        borderBottom: `1px solid ${active ? "var(--color-primary)" : "var(--color-border)"}`,
        borderRadius: 14,
        background: "var(--color-card)",
        padding: "8px 10px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        cursor: "pointer",
        boxShadow: active
          ? "0 0 0 2px var(--color-primary), 0 0 0 5px color-mix(in oklab, var(--color-primary) 22%, transparent)"
          : "0 2px 6px rgba(0,0,0,0.08)",
      }}
    >
      <Handle type="target" position={Position.Top} style={{ opacity: 0, pointerEvents: "none" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            color: "var(--group-position)",
          }}
        >
          Позиция
        </span>
        {data.hasFav && (
          <Crown
            aria-label="Есть избранные"
            style={{ width: 12, height: 12, color: "var(--brand-gold-ink)", fill: "var(--brand-gold-ink)" }}
          />
        )}
      </div>
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          lineHeight: 1.2,
          color: "var(--color-foreground)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {data.title}
      </div>
      <div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 11,
            fontVariantNumeric: "tabular-nums",
            color: data.done > 0 ? "var(--status-done-ink)" : "var(--color-muted-foreground)",
          }}
        >
          <span>
            {data.done} / {data.total}
          </span>
          <span>{pct}%</span>
        </div>
        <div
          style={{
            marginTop: 3,
            height: 4,
            borderRadius: 999,
            background: "var(--color-muted)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${pct}%`,
              background: data.done > 0 ? "var(--status-done-ink)" : "var(--color-primary)",
              borderRadius: 999,
            }}
          />
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} style={{ opacity: 0, pointerEvents: "none" }} />
    </div>
  );
}

// Узел техники в режиме «Цепочка» (фиксированная высота, кнопка «Открыть» в Focus Dock)
export function TechniqueNode({ data, selected }: NodeProps<TechNode>) {
  const t = data.tech;
  const status = (data.status ?? "not_started") as ProgressStatus;
  const gc = GROUP_COLOR[t.group];
  const crown = !!data.crown;
  const recommended = !!data.recommended;
  const isFocus = !!data.isFocus;
  const isCounter = data.zone === "counters";
  const isAnchor = t.group === "position" || t.group === "system";
  const highlighted = isFocus || selected || !!data.inspected;

  const w = isFocus ? FOCUS_W : NODE_W;
  const h = isFocus ? FOCUS_H : NODE_H;

  // Фон узла: мягкие непрозрачные токены (идеально читаются в светлой и тёмной OLED теме)
  const bg = isCounter
    ? "var(--info-soft)"
    : status === "done"
      ? "var(--success-soft)"
      : status === "in_progress"
        ? "var(--primary-soft)"
        : "var(--color-card)";

  const borderStyle = status === "not_started" && !isFocus && !isCounter && !isAnchor ? "dashed" : "solid";
  const borderColor = isFocus
    ? "var(--color-primary)"
    : isCounter
      ? "var(--info)"
      : status === "done"
        ? "color-mix(in oklab, var(--status-done-ink) 38%, var(--color-border))"
        : status === "in_progress"
          ? "color-mix(in oklab, var(--status-progress) 42%, var(--color-border))"
          : "var(--color-border)";

  const statusColor =
    status === "done"
      ? "var(--status-done-ink)"
      : status === "in_progress"
        ? "var(--status-progress)"
        : "var(--color-muted-foreground)";

  const StatusIcon = status === "done" ? Check : status === "in_progress" ? CircleDot : Circle;

  return (
    <div
      style={{
        width: w,
        height: h,
        opacity: data.dimmed ? 0.28 : 1,
        filter: data.dimmed ? "saturate(0.55)" : undefined,
        transition: "opacity 150ms ease, filter 150ms ease, box-shadow 150ms ease",
        borderLeft: `${isFocus || isAnchor ? 5 : 4}px solid var(--belt-${t.belt})`,
        borderTop: `1px ${borderStyle} ${borderColor}`,
        borderRight: `1px ${borderStyle} ${borderColor}`,
        borderBottom: `1px ${borderStyle} ${borderColor}`,
        borderRadius: isFocus || isAnchor ? 14 : 12,
        background: bg,
        padding: isFocus ? "8px 11px" : "7px 9px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxShadow: highlighted
          ? "0 0 0 2px var(--color-primary), 0 0 0 5px color-mix(in oklab, var(--color-primary) 22%, transparent)"
          : "0 1px 4px rgba(0,0,0,0.08)",
        cursor: "pointer",
      }}
    >
      <Handle type="target" position={Position.Top} style={{ opacity: 0, pointerEvents: "none" }} />

      {/* Верхняя строка: группа + бейдж «Следующее» / корона */}
      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10, color: gc }}>
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: gc, flex: "none" }} />
        <span
          style={{
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.03em",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            minWidth: 0,
          }}
        >
          {GROUP_LABEL[t.group]}
        </span>
        {(recommended || crown) && (
          <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4, flex: "none" }}>
            {recommended && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--color-primary-foreground)",
                  background: "var(--color-primary)",
                  borderRadius: 6,
                  padding: "0 5px",
                  lineHeight: 1.4,
                }}
              >
                Дальше
              </span>
            )}
            {crown && (
              <Crown
                aria-label="Избранное"
                style={{
                  width: 13,
                  height: 13,
                  color: "var(--brand-gold-ink)",
                  fill: "var(--brand-gold-ink)",
                  flex: "none",
                }}
              />
            )}
          </span>
        )}
      </div>

      {/* Название (макс. 2 строки, высота не прыгает) */}
      <div
        style={{
          fontSize: isFocus ? 13 : 12.5,
          fontWeight: isFocus || isAnchor ? 700 : 600,
          lineHeight: 1.2,
          color: "var(--color-foreground)",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {t.nameRu}
      </div>

      {/* Нижняя строка: иконка статуса + сложность */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          fontSize: 11,
          fontWeight: status === "not_started" ? 400 : 500,
          fontVariantNumeric: "tabular-nums",
          color: statusColor,
        }}
      >
        <StatusIcon style={{ width: 12, height: 12, flex: "none" }} strokeWidth={2.5} />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {STATUS_LABEL[status]} · {t.difficulty}/5
        </span>
      </div>

      <Handle type="source" position={Position.Bottom} style={{ opacity: 0, pointerEvents: "none" }} />
    </div>
  );
}
