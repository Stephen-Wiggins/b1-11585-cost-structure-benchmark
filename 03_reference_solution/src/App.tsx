import { useEffect, useMemo, useState } from "react";
import rawData from "./data/cost_ledger.json";
import { RecordRow, buildExportCsv, isRowAlert } from "./telemetry";

const RECORDS = rawData as RecordRow[];
const ENTITIES = ["Compute", "Storage", "Network", "Inference", "License"];
const TIERS = ["Reserved", "On-Demand", "Spot"];
const WEEKS = ["W01","W02","W03","W04","W05","W06","W07","W08","W09","W10","W11","W12"];

export default function App() {
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(90);
  const [selEntity, setSelEntity] = useState<string>("ALL");
  const [selTier, setSelTier] = useState<string>("ALL");
  const [threshold, setThreshold] = useState<number>(15);
  const [hoverInfo, setHoverInfo] = useState<string>("悬停周柱查看详细统计");
  const [tickCount, setTickCount] = useState<number>(0);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [statusMap, setStatusMap] = useState<Record<string, string>>({});
  const [activeRow, setActiveRow] = useState<RecordRow | null>(null);

  useEffect(() => {
    if (!autoPlay) return;
    const id = window.setInterval(() => setTickCount((n) => n + 1), 1500);
    return () => window.clearInterval(id);
  }, [autoPlay]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setActiveRow(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rowsWithOverrides = useMemo(
    () => RECORDS.map((r) => ({ ...r, reviewStatus: statusMap[r.id] || r.reviewStatus })),
    [statusMap]
  );

  const filtered = useMemo(() => {
    return rowsWithOverrides.filter((r) => {
      if (r.ageDays > rangeDays) return false;
      if (selEntity !== "ALL" && r.costCenter !== selEntity) return false;
      if (selTier !== "ALL" && r.commitment !== selTier) return false;
      return true;
    });
  }, [rowsWithOverrides, rangeDays, selEntity, selTier]);

  const totalCount = filtered.length;
  const alertCount = filtered.filter((r) => isRowAlert(r, threshold)).length;
  const alertPct = totalCount === 0 ? "0.0%" : `${((alertCount / totalCount) * 100).toFixed(1)}%`;
  const resolvedCount = filtered.filter((r) => r.reviewStatus === "Reconciled").length;

  const weeklyBars = useMemo(() => {
    return WEEKS.map((wk) => {
      const items = filtered.filter((r) => r.weekBucket === wk);
      const alert = items.filter((r) => isRowAlert(r, threshold)).length;
      return { week: wk, normal: items.length - alert, alert, total: items.length };
    }).filter((w) => w.total > 0);
  }, [filtered, threshold]);

  const maxWeekTotal = Math.max(1, ...weeklyBars.map((w) => w.total));

  const entityCounts = useMemo(() => {
    const base = rowsWithOverrides.filter((r) => r.ageDays <= rangeDays && (selTier === "ALL" || r.commitment === selTier));
    const m: Record<string, number> = {};
    for (const e of ENTITIES) m[e] = 0;
    for (const r of base) m[r.costCenter] = (m[r.costCenter] || 0) + 1;
    return m;
  }, [rowsWithOverrides, rangeDays, selTier]);

  const tierCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of TIERS) m[t] = 0;
    for (const r of filtered) m[r.commitment] = (m[r.commitment] || 0) + 1;
    return m;
  }, [filtered]);

  const treemapBoxes = useMemo(() => {
    const baseRows = rowsWithOverrides.filter((r) => r.ageDays <= rangeDays && (selTier === "ALL" || r.commitment === selTier));
    const sums = ENTITIES.map((ent, idx) => ({
      ent,
      cnt: entityCounts[ent] || 0,
      usd: baseRows.filter((r) => r.costCenter === ent).reduce((s, r) => s + r.monthlyUsd, 0),
      color: ["#9d174d", "#047857", "#6d28d9", "#b45309", "#0f766e"][idx]
    }));
    const totalUsd = sums.reduce((s, it) => s + it.usd, 0);
    if (totalUsd <= 0) return [];
    const sorted = [...sums].filter((s) => s.usd > 0).sort((a, b) => b.usd - a.usd);
    const W = 500;
    const H = 172;
    const topGroup = sorted.slice(0, 2);
    const botGroup = sorted.slice(2);
    const topUsd = topGroup.reduce((s, it) => s + it.usd, 0);
    const botUsd = botGroup.reduce((s, it) => s + it.usd, 0);
    const row1H = botGroup.length === 0 ? H : Math.max(24, Math.round((topUsd / totalUsd) * H));
    const row2H = H - row1H;
    const out: Array<{ ent: string; cnt: number; usd: number; pct: number; x: number; y: number; w: number; h: number; color: string }> = [];
    let curX = 10;
    topGroup.forEach((it, i) => {
      const w = i === topGroup.length - 1 ? 10 + W - curX : Math.max(20, Math.round((it.usd / topUsd) * W));
      out.push({ ...it, pct: Number(((it.usd / totalUsd) * 100).toFixed(1)), x: curX, y: 8, w, h: row1H });
      curX += w;
    });
    if (botGroup.length > 0) {
      let curX2 = 10;
      botGroup.forEach((it, i) => {
        const w = i === botGroup.length - 1 ? 10 + W - curX2 : Math.max(20, Math.round((it.usd / botUsd) * W));
        out.push({ ...it, pct: Number(((it.usd / totalUsd) * 100).toFixed(1)), x: curX2, y: 8 + row1H + 4, w, h: Math.max(24, row2H - 4) });
        curX2 += w;
      });
    }
    return out;
  }, [rowsWithOverrides, rangeDays, selTier, entityCounts]);

  const exportCsv = () => {
    const csv = buildExportCsv(filtered, threshold);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "b1-11585-cost-structure-export.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <header className="topbar" data-testid="topbar">
        <div>
          <h1>FinLedger Ops</h1>
          <div style={{ fontSize: 12, color: "#cbd5e1" }}>5 大成本中心按实际美元支出占比分配 Treemap 面积与 12 周预算偏差面板（100% 合成账本）</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="pill-badge" data-testid="pill-badge">12-Week Live Telemetry</span>
          <button className="btn" data-testid="tick-btn" onClick={() => setTickCount((n) => n + 1)}>
            {`巡检步进 Tick #${tickCount}`}
          </button>
          <button className="btn" data-testid="play-btn" onClick={() => setAutoPlay((v) => !v)}>
            {autoPlay ? "暂停自动回放" : "启动自动回放"}
          </button>
        </div>
      </header>

      <main className="wrap">
        <div className="controls">
          <span>时间窗:</span>
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              data-testid={`range-${d}D`}
              className={`btn ${rangeDays === d ? "active" : ""}`}
              onClick={() => setRangeDays(d)}
            >
              {`${d}D`}
            </button>
          ))}

          <span>计费模型:</span>
          {["ALL", ...TIERS].map((t) => (
            <button
              key={t}
              data-testid={`tier-${t}`}
              className={`btn ${selTier === t ? "active" : ""}`}
              onClick={() => setSelTier(t)}
            >
              {t}
            </button>
          ))}

          <span>超支偏差阈值 (%): <strong data-testid="thresh-val">{threshold}</strong></span>
          <input
            data-testid="thresh-slider"
            type="range"
            min={5}
            max={25}
            step={5}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
          />

          <button className="btn" data-testid="reset-btn" onClick={() => { setRangeDays(90); setSelEntity("ALL"); setSelTier("ALL"); setThreshold(15); }}>
            重置筛选
          </button>
          <button className="btn active" data-testid="export-csv-btn" onClick={exportCsv}>
            导出 BOM CSV
          </button>
        </div>

        <section className="kpi-strip">
          <div className="panel">
            <div style={{ fontSize: 13, color: "#475569" }}>样本记录总数</div>
            <div className="kpi-num" data-testid="kpi-total">{totalCount}</div>
          </div>
          <div className="panel">
            <div style={{ fontSize: 13, color: "#475569" }}>超阈预警占比</div>
            <div className="kpi-num" data-testid="kpi-alert-pct">{alertPct}</div>
          </div>
          <div className="panel">
            <div style={{ fontSize: 13, color: "#475569" }}>Reconciled 已闭环</div>
            <div className="kpi-num" data-testid="kpi-done">{resolvedCount}</div>
          </div>
        </section>

        <section className="charts-grid">
          <div className="panel">
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <strong>12 周正常 vs 超阈堆叠柱状图</strong>
              <span style={{ fontSize: 12, color: "#475569" }} data-testid="hover-info">{hoverInfo}</span>
            </div>
            <svg viewBox="0 0 540 190" width="540" height="190" data-testid="weekly-svg">
              {weeklyBars.map((wb, i) => {
                const x = 22 + i * 42;
                const hAlert = Math.round((wb.alert / maxWeekTotal) * 140);
                const hNorm = Math.round((wb.normal / maxWeekTotal) * 140);
                const yAlert = 160 - hAlert;
                const yNorm = yAlert - hNorm;
                return (
                  <g
                    key={wb.week}
                    className="week-bar"
                    data-week={wb.week}
                    data-normal={wb.normal}
                    data-alert={wb.alert}
                    onMouseEnter={() => setHoverInfo(`${wb.week}: 正常 ${wb.normal} / 预警 ${wb.alert}`)}
                  >
                    <rect x={x} y={yNorm} width="26" height={Math.max(1, hNorm)} fill="var(--normal-bar)" />
                    <rect x={x} y={yAlert} width="26" height={hAlert} fill="var(--alert-bar)" />
                    <text x={x + 13} y="178" textAnchor="middle" fontSize="10" fill="#334155">{wb.week}</text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="panel">
            <strong style={{ display: "block", marginBottom: 8 }}>5 大成本中心按支出金额占比面积分布 Treemap（支持筛选联动）</strong>
            <svg viewBox="0 0 520 190" width="520" height="190" data-testid="hero-domain-svg">
            {treemapBoxes.map((b) => {
              const isSelected = selEntity === "ALL" || selEntity === b.ent;
              return (
                <g
                  key={b.ent}
                  data-entity-item={b.ent}
                  data-count={b.cnt}
                  data-usd={b.usd}
                  data-share-pct={b.pct}
                  data-box-area={b.w * b.h}
                  style={{ opacity: isSelected ? 1 : 0.4, cursor: "pointer" }}
                  onClick={() => setSelEntity((cur) => (cur === b.ent ? "ALL" : b.ent))}
                >
                  <rect data-cost-block={b.ent} x={b.x} y={b.y} width={b.w} height={b.h} rx="6" fill={b.color} stroke="#ffffff" strokeWidth="2" />
                  {b.w >= 65 && b.h >= 34 && (
                    <>
                      <text x={b.x + 8} y={b.y + 20} fontSize="12" fontWeight="700" fill="#ffffff">{`${b.ent} (${b.pct}%)`}</text>
                      <text x={b.x + 8} y={b.y + 36} fontSize="11" fill="#f8fafc">{`$${b.usd}`}</text>
                    </>
                  )}
                </g>
              );
            })}
          </svg>
          </div>

          <div className="panel">
            <strong style={{ display: "block", marginBottom: 8 }}>计费模型分布环形图</strong>
            <svg viewBox="0 0 520 150" width="520" height="150" data-testid="donut-svg">
              {(() => {
                let acc = 0;
                const sum = Math.max(1, totalCount);
                const circ = 2 * Math.PI * 46;
                const colors = ["var(--normal-bar)", "var(--pill-bg)", "var(--alert-bar)"];
                return TIERS.map((t, idx) => {
                  const val = tierCounts[t] || 0;
                  const len = (val / sum) * circ;
                  const offset = -acc;
                  acc += len;
                  return (
                    <g key={t}>
                      <circle
                        className="donut-seg"
                        data-tier={t}
                        data-count={val}
                        cx="90"
                        cy="75"
                        r="46"
                        fill="none"
                        stroke={colors[idx]}
                        strokeWidth="22"
                        strokeDasharray={`${len} ${circ - len}`}
                        strokeDashoffset={offset}
                      />
                      <rect x="190" y={34 + idx * 32} width="14" height="14" rx="3" fill={colors[idx]} />
                      <text x="212" y={46 + idx * 32} fontSize="13" fill="#1e293b">{`${t}: ${val}`}</text>
                    </g>
                  );
                });
              })()}
            </svg>
          </div>

          <div className="panel">
            <strong style={{ display: "block", marginBottom: 8 }}>12 周高分位基线走势</strong>
            <svg viewBox="0 0 520 150" width="520" height="150" data-testid="trend-svg">
              {weeklyBars.map((wb, i) => {
                const x = 32 + i * 42;
                const y = Math.round(130 - (wb.total / maxWeekTotal) * 100);
                return <circle key={wb.week} className="trend-node" data-week={wb.week} cx={x} cy={y} r="4.5" fill="var(--pill-bg)" />;
              })}
              <polyline
                fill="none"
                stroke="var(--normal-bar)"
                strokeWidth="2.5"
                points={weeklyBars.map((wb, i) => `${32 + i * 42},${Math.round(130 - (wb.total / maxWeekTotal) * 100)}`).join(" ")}
              />
            </svg>
          </div>
        </section>

        <section className="table-wrap">
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <strong>明细记录表（共 <span data-testid="tbl-count">{totalCount}</span> 条，点击任意行查看 12 期微图）</strong>
          </div>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>成本中心</th>
                <th>计费模型</th>
                <th>预算偏差率</th>
                <th>月支出</th>
                <th>状态</th>
                <th>周次</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 15).map((r) => (
                <tr key={r.id} data-testid={`row-${r.id}`} onClick={() => setActiveRow(r)}>
                  <td>{r.id}</td>
                  <td>{r.costCenter}</td>
                  <td>{r.commitment}</td>
                  <td>{`${r.variancePct}%`}</td>
                  <td>{`${r.monthlyUsd}$`}</td>
                  <td>{r.reviewStatus}</td>
                  <td>{r.weekBucket}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>

      {activeRow && (
        <div
          className="modal-backdrop"
          data-testid="drawer-backdrop"
          onClick={(e) => { if (e.target === e.currentTarget) setActiveRow(null); }}
        >
          <div className="modal-box" role="dialog" aria-modal="true">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{`详情核查 · ${activeRow.id} (${activeRow.costCenter})`}</h3>
              <button className="btn" data-testid="drawer-close" onClick={() => setActiveRow(null)}>关闭</button>
            </div>
            <p style={{ fontSize: 13, color: "#475569" }}>
              {`当前审核状态: ${statusMap[activeRow.id] || activeRow.reviewStatus} · 预算偏差率: ${activeRow.variancePct}%`}
            </p>
            <svg viewBox="0 0 460 110" width="460" height="110" data-testid="drawer-curve">
              {activeRow.series.map((pt, i) => {
                const x = 22 + i * 38;
                const y = Math.max(12, Math.min(96, Math.round(96 - (pt.val / Math.max(1, activeRow.variancePct * 1.4)) * 76)));
                return <circle key={pt.t} className="curve-circle" cx={x} cy={y} r="4" fill="var(--pill-bg)" />;
              })}
            </svg>
            <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
              <button
                className="btn active"
                data-testid="mark-done-btn"
                onClick={() => setStatusMap((m) => ({ ...m, [activeRow.id]: "Reconciled" }))}
              >
                {`标记为 Reconciled`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
