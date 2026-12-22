export interface SeriesPoint {
  t: string;
  val: number;
}

export interface RecordRow {
  id: string;
  costCenter: string;
  commitment: string;
  variancePct: number;
  monthlyUsd: number;
  unitCostIndex: number;
  ageDays: number;
  weekBucket: string;
  reviewStatus: string;
  series: SeriesPoint[];
}

export function isRowAlert(r: RecordRow, threshold: number): boolean {
  return r.variancePct > threshold;
}

export function buildExportCsv(rows: RecordRow[], threshold: number): string {
  const header = [
    "record_id",
    "costCenter",
    "commitment",
    "variancePct",
    "monthlyUsd",
    "unitCostIndex",
    "is_alert",
    "age_days",
    "week_bucket",
    "review_status"
  ].join(",");

  const sorted = [...rows].sort((a, b) => a.id.localeCompare(b.id));
  const body = sorted.map((r) => [
    r.id,
    r.costCenter,
    r.commitment,
    r.variancePct,
    r.monthlyUsd,
    r.unitCostIndex,
    isRowAlert(r, threshold) ? "OVERRUN" : "WITHIN_CAP",
    r.ageDays,
    r.weekBucket,
    r.reviewStatus
  ].join(","));

  return `\uFEFF${[header, ...body].join("\n")}\n`;
}
