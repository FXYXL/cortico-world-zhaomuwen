/**
 * 2D 力导向记忆脉络图（Memory Atlas）。
 * 使用 d3-force 预计算稳定聚簇布局，收敛即静止，零空转 GPU/CPU 消耗；
 * 支持按连线类型与记忆类别筛选、滚轮缩放平移、焦点邻域高亮及右侧原文联动跳转。
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { EDGE_TYPE_META, KIND_META, formatLocalDateTime } from '../../api/client';
import type {
  ConstellationData,
  ConstellationEdge,
  ConstellationEdgeType,
  ConstellationNode,
  MemoryKind,
} from '../../api/types';

interface AtlasProps {
  data: ConstellationData | null;
  loading: boolean;
  error: string;
  onReload: () => void;
}

interface LayoutNode extends SimulationNodeDatum {
  id: string;
  data: ConstellationNode;
  radius: number;
  x: number;
  y: number;
}

interface LayoutLink extends SimulationLinkDatum<LayoutNode> {
  source: LayoutNode;
  target: LayoutNode;
  type: ConstellationEdgeType;
}

const KIND_COLOR: Record<MemoryKind, string> = {
  person: 'var(--cw-sage)',
  self: 'var(--cw-plum)',
  rule: 'var(--cw-amber)',
  thread: 'var(--cw-rose)',
  fact: 'var(--cw-slate)',
  episode: 'var(--cw-accent)',
};

const EDGE_COLOR: Record<ConstellationEdgeType, string> = {
  subject: 'var(--cw-accent)',
  thread: 'var(--cw-rose)',
  person: 'var(--cw-sage)',
  evidence: 'var(--cw-plum)',
  tag: 'var(--cw-amber)',
  day: 'var(--cw-border-strong)',
};

const ALL_EDGE_TYPES: ConstellationEdgeType[] = [
  'subject', 'thread', 'person', 'evidence', 'tag', 'day',
];

function shortLabel(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 14 ? `${clean.slice(0, 14)}…` : clean;
}

export function MemoryAtlas({ data, loading, error, onReload }: AtlasProps) {
  const [kindFilter, setKindFilter] = useState<'all' | MemoryKind>('all');
  const [enabledEdges, setEnabledEdges] = useState<Record<ConstellationEdgeType, boolean>>({
    subject: true,
    thread: true,
    person: true,
    evidence: true,
    tag: true,
    day: true,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [expanded, setExpanded] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; panX: number; panY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
  });

  /** 合并后端边与前端从 evidence 字段补全的依据引用边。 */
  const enrichedEdges = useMemo<ConstellationEdge[]>(() => {
    if (!data) return [];
    const nodeIds = new Set(data.nodes.map((n) => n.id));
    const seen = new Set<string>();
    const list: ConstellationEdge[] = [];
    const add = (a: string, b: string, type: ConstellationEdgeType) => {
      if (a === b || !nodeIds.has(a) || !nodeIds.has(b)) return;
      const key = a < b ? `${a}|${b}|${type}` : `${b}|${a}|${type}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ a, b, type });
    };
    for (const edge of data.edges) {
      add(edge.a, edge.b, edge.type);
    }
    for (const node of data.nodes) {
      for (const refId of node.evidence || []) {
        add(node.id, refId, 'evidence');
      }
    }
    return list;
  }, [data]);

  /** 按当前筛选计算可见节点与边，并用 d3-force 同步收敛出稳定平面坐标。 */
  const layout = useMemo(() => {
    const nodesRaw = (data?.nodes ?? []).filter(
      (node) => kindFilter === 'all' || node.kind === kindFilter,
    );
    const idSet = new Set(nodesRaw.map((n) => n.id));
    const edgesRaw = enrichedEdges.filter(
      (edge) => enabledEdges[edge.type] && idSet.has(edge.a) && idSet.has(edge.b),
    );

    const simNodes: LayoutNode[] = nodesRaw.map((node, index) => {
      const angle = (index / Math.max(1, nodesRaw.length)) * Math.PI * 2;
      const spread = 120 + (index % 5) * 35;
      return {
        id: node.id,
        data: node,
        radius: 6 + (node.importance ?? 0.5) * 7 + (node.kind === 'person' || node.kind === 'rule' ? 2 : 0),
        x: Math.cos(angle) * spread,
        y: Math.sin(angle) * spread,
      };
    });

    const nodeMap = new Map(simNodes.map((n) => [n.id, n]));
    const simLinks: LayoutLink[] = [];
    for (const edge of edgesRaw) {
      const source = nodeMap.get(edge.a);
      const target = nodeMap.get(edge.b);
      if (source && target) {
        simLinks.push({ source, target, type: edge.type });
      }
    }

    if (simNodes.length > 0) {
      const sim = forceSimulation<LayoutNode>(simNodes)
        .force(
          'link',
          forceLink<LayoutNode, LayoutLink>(simLinks)
            .id((d) => d.id)
            .distance((link) => (link.type === 'day' ? 92 : 64))
            .strength((link) => (link.type === 'day' ? 0.18 : 0.55)),
        )
        .force('charge', forceManyBody<LayoutNode>().strength(-145).distanceMax(340))
        .force('center', forceCenter(0, 0))
        .force('collide', forceCollide<LayoutNode>((d) => d.radius + 10))
        .stop();

      const ticks = Math.min(240, Math.max(80, simNodes.length * 2));
      for (let i = 0; i < ticks; i += 1) {
        sim.tick();
      }
    }

    const degreeMap = new Map<string, number>();
    for (const link of simLinks) {
      degreeMap.set(link.source.id, (degreeMap.get(link.source.id) || 0) + 1);
      degreeMap.set(link.target.id, (degreeMap.get(link.target.id) || 0) + 1);
    }

    return { nodes: simNodes, links: simLinks, nodeMap, degreeMap };
  }, [data, kindFilter, enabledEdges, enrichedEdges]);

  useEffect(() => {
    if (selectedId && !layout.nodeMap.has(selectedId)) {
      setSelectedId(null);
    }
  }, [layout.nodeMap, selectedId]);

  const activeId = hoveredId || selectedId;

  const activeNeighbors = useMemo(() => {
    const set = new Set<string>();
    if (!activeId) return set;
    set.add(activeId);
    for (const link of layout.links) {
      if (link.source.id === activeId) set.add(link.target.id);
      else if (link.target.id === activeId) set.add(link.source.id);
    }
    return set;
  }, [activeId, layout.links]);

  const selectedNode = selectedId ? layout.nodeMap.get(selectedId) ?? null : null;

  const selectedRelations = useMemo(() => {
    if (!selectedId) return [];
    return layout.links
      .filter((link) => link.source.id === selectedId || link.target.id === selectedId)
      .map((link) => ({
        type: link.type,
        other: link.source.id === selectedId ? link.target : link.source,
      }));
  }, [selectedId, layout.links]);

  const edgeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const edge of enrichedEdges) {
      counts[edge.type] = (counts[edge.type] || 0) + 1;
    }
    return counts;
  }, [enrichedEdges]);

  const focusNode = (id: string) => {
    const target = layout.nodeMap.get(id);
    setSelectedId(id);
    if (target) {
      setPan({ x: -target.x * zoom, y: -target.y * zoom });
    }
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // 使用原生非 passive wheel 监听，彻底阻止滚轮缩放画布时穿透带动外层页面上下滚动
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const onNativeWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      setZoom((z) => Math.max(0.35, Math.min(3.5, Number((z * factor).toFixed(3)))));
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onNativeWheel);
    };
  }, [data?.nodes.length]);

  const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement)?.closest('[data-node-id]')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.panX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.panY + (e.clientY - dragRef.current.startY),
    });
  };

  const handleMouseUp = () => {
    dragRef.current.active = false;
  };

  if (error) {
    return (
      <div className="cw-card cw-stack-sm">
        <div className="cw-banner is-error">加载记忆脉络失败：{error}</div>
        <div>
          <button type="button" className="cw-btn is-sm" onClick={onReload}>重试</button>
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return <div className="cw-empty">正在梳理记忆脉络…</div>;
  }

  if (!data || data.nodes.length === 0) {
    return <div className="cw-empty">暂时还没有可供绘制的记忆节点。</div>;
  }

  return (
    <div className="cw-stack-sm">
      {/* 筛选工具栏 */}
      <div className="cw-card cw-stack-sm" style={{ padding: '14px 16px', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--cw-ink-3)', minWidth: 52 }}>节点类别</span>
          <div className="cw-chips">
            <button
              type="button"
              className={`cw-chip${kindFilter === 'all' ? ' is-active' : ''}`}
              onClick={() => setKindFilter('all')}
            >
              全部 <span className="cw-chip-count">{data.nodes.length}</span>
            </button>
            {(Object.keys(KIND_META) as MemoryKind[]).map((kind) => {
              const count = data.nodes.filter((n) => n.kind === kind).length;
              if (count === 0) return null;
              return (
                <button
                  key={kind}
                  type="button"
                  className={`cw-chip${kindFilter === kind ? ' is-active' : ''}`}
                  onClick={() => setKindFilter(kind)}
                >
                  <span
                    className="cw-atlas-dot"
                    style={{ background: KIND_COLOR[kind] }}
                  />
                  {KIND_META[kind].label}
                  <span className="cw-chip-count">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--cw-ink-3)', minWidth: 52 }}>关系连线</span>
          <div className="cw-chips">
            {ALL_EDGE_TYPES.map((type) => {
              const count = edgeCounts[type] || 0;
              const on = enabledEdges[type];
              return (
                <button
                  key={type}
                  type="button"
                  className={`cw-chip${on ? ' is-active' : ''}`}
                  title={EDGE_TYPE_META[type]?.desc}
                  onClick={() => setEnabledEdges((prev) => ({ ...prev, [type]: !prev[type] }))}
                >
                  {EDGE_TYPE_META[type]?.label || type}
                  <span className="cw-chip-count">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 图谱画布 + 右侧详情栏 */}
      <div
        className="cw-atlas-shell"
        style={expanded ? { gridTemplateColumns: 'minmax(0, 1fr) 360px' } : undefined}
      >
        <div
          ref={stageRef}
          className="cw-atlas-stage"
          style={expanded ? { height: '78vh', maxHeight: 920 } : undefined}
        >
          <div className="cw-atlas-controls">
            <button
              type="button"
              className="cw-icon-btn"
              title="放大"
              onClick={() => setZoom((z) => Math.min(3.5, Number((z * 1.2).toFixed(2))))}
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="cw-icon-btn"
              title="缩小"
              onClick={() => setZoom((z) => Math.max(0.35, Number((z * 0.82).toFixed(2))))}
            >
              <ZoomOut size={14} />
            </button>
            <button type="button" className="cw-icon-btn" title="重置视角" onClick={resetView}>
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className="cw-icon-btn"
              title={expanded ? '收起高度' : '放大画布'}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>

          <svg
            className="cw-atlas-svg"
            viewBox="-380 -280 760 560"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onClick={(e) => {
              if (!(e.target as HTMLElement)?.closest('[data-node-id]')) {
                setSelectedId(null);
              }
            }}
          >
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* 关系连线 */}
              {layout.links.map((link, idx) => {
                const isConnected = activeId
                  ? link.source.id === activeId || link.target.id === activeId
                  : false;
                const opacity = activeId ? (isConnected ? 0.92 : 0.08) : link.type === 'day' ? 0.32 : 0.55;
                return (
                  <line
                    key={`${link.source.id}-${link.target.id}-${link.type}-${idx}`}
                    x1={link.source.x}
                    y1={link.source.y}
                    x2={link.target.x}
                    y2={link.target.y}
                    stroke={EDGE_COLOR[link.type] || 'var(--cw-border-strong)'}
                    strokeWidth={isConnected ? 1.8 / zoom : 1 / zoom}
                    strokeDasharray={link.type === 'day' || link.type === 'evidence' ? '4 4' : undefined}
                    strokeOpacity={opacity}
                  />
                );
              })}

              {/* 记忆节点 */}
              {layout.nodes.map((node) => {
                const isSelected = node.id === selectedId;
                const isHovered = node.id === hoveredId;
                const isRelated = !activeId || activeNeighbors.has(node.id);
                const degree = layout.degreeMap.get(node.id) || 0;
                const showLabel =
                  isSelected
                  || isHovered
                  || (activeId && activeNeighbors.has(node.id))
                  || (zoom >= 1.35 && (node.data.importance >= 0.7 || degree >= 2))
                  || layout.nodes.length <= 24;

                return (
                  <g
                    key={node.id}
                    data-node-id={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    style={{
                      cursor: 'pointer',
                      opacity: isRelated ? 1 : 0.18,
                      transition: 'opacity 0.16s ease',
                    }}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(node.id);
                    }}
                  >
                    {(isSelected || isHovered) && (
                      <circle
                        r={node.radius + 5}
                        fill="none"
                        stroke={KIND_COLOR[node.data.kind] || 'var(--cw-accent)'}
                        strokeWidth={1.6 / zoom}
                        strokeOpacity={0.5}
                      />
                    )}
                    <circle
                      r={node.radius}
                      fill={KIND_COLOR[node.data.kind] || 'var(--cw-accent)'}
                      stroke="var(--cw-surface)"
                      strokeWidth={1.5 / zoom}
                    />
                    {showLabel && (
                      <text
                        x={node.radius + 5}
                        y={4 / zoom}
                        fontSize={11.5 / Math.sqrt(zoom)}
                        fill="var(--cw-ink)"
                        style={{ pointerEvents: 'none', fontWeight: isSelected ? 600 : 400 }}
                      >
                        {shortLabel(node.data.text)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>

          <div className="cw-atlas-legend">
            <span>节点 {layout.nodes.length} · 连线 {layout.links.length}</span>
            <span>· 滚轮缩放 / 拖拽画布 / 点击节点查看关联</span>
          </div>
        </div>

        {/* 右侧详情与邻居跳转 */}
        <aside className="cw-atlas-inspector">
          {!selectedNode ? (
            <div className="cw-empty" style={{ padding: '36px 14px', marginBlock: 'auto' }}>
              <div style={{ fontWeight: 600, color: 'var(--cw-ink-2)', marginBottom: 6 }}>
                点击左侧任意记忆节点
              </div>
              <div>
                相关记忆会按真实关联聚拢成团，点选后即可高亮它的关联脉络并阅读完整正文。
              </div>
            </div>
          ) : (
            <>
              <div className="cw-card-meta" style={{ marginBottom: 0 }}>
                <span className={`cw-pill tone-${KIND_META[selectedNode.data.kind]?.tone || 'fact'}`}>
                  {KIND_META[selectedNode.data.kind]?.label || selectedNode.data.kind}
                </span>
                <span className="cw-time">{formatLocalDateTime(selectedNode.data.ts)}</span>
                <span className="cw-time" style={{ marginLeft: 'auto' }}>
                  重要度 {Math.round((selectedNode.data.importance ?? 0) * 100)}%
                </span>
              </div>

              <p className="cw-prose" style={{ fontSize: 14 }}>{selectedNode.data.text}</p>

              {selectedNode.data.subjectKey && (
                <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
                  主题键：{selectedNode.data.subjectKey}
                </div>
              )}

              {selectedNode.data.tags.length > 0 && (
                <div className="cw-tag-row" style={{ marginTop: 0 }}>
                  {selectedNode.data.tags.map((tag) => (
                    <span key={tag} className="cw-tag">#{tag}</span>
                  ))}
                </div>
              )}

              <div style={{ borderTop: '1px solid var(--cw-border)', paddingTop: 12 }}>
                <div className="cw-section-title" style={{ marginBottom: 8 }}>
                  关联记忆（{selectedRelations.length}）
                </div>
                {selectedRelations.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
                    在当前连线筛选条件下，这条记忆还没有直接关联的其他节点。
                  </div>
                ) : (
                  <div className="cw-stack-sm" style={{ gap: 7 }}>
                    {selectedRelations.map((rel, idx) => (
                      <button
                        key={`${rel.other.id}-${rel.type}-${idx}`}
                        type="button"
                        className="cw-neighbor-btn"
                        onClick={() => focusNode(rel.other.id)}
                      >
                        <div className="cw-card-meta" style={{ marginBottom: 4 }}>
                          <span className="cw-pill tone-accent">
                            {EDGE_TYPE_META[rel.type]?.label || rel.type}
                          </span>
                          <span className={`cw-pill tone-${KIND_META[rel.other.data.kind]?.tone || 'fact'}`}>
                            {KIND_META[rel.other.data.kind]?.label || rel.other.data.kind}
                          </span>
                          <span className="cw-time">{rel.other.data.date}</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', lineHeight: 1.55 }}>
                          {rel.other.data.text.length > 72
                            ? `${rel.other.data.text.slice(0, 72)}…`
                            : rel.other.data.text}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
