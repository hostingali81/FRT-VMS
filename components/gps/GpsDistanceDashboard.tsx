"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Database, Download, Filter, Radio, Route, Search, X } from "lucide-react";
import { GpsDistanceCalculator, type GpsCalculatorVehicleOption } from "@/components/gps/GpsDistanceCalculator";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { VEHICLE_STATUSES, type VehicleStatus } from "@/lib/types";
import { cn } from "@/lib/utils/cn";
import { exportRows } from "@/lib/utils/export";
import { formatDateTime, titleCase } from "@/lib/utils/format";

export type GpsDistanceRow = {
  vehicleId: string;
  registrationNo: string;
  frtNo: string | null;
  status: VehicleStatus;
  vendorName: string | null;
  circleId: string | null;
  circle: string | null;
  divisionId: string | null;
  division: string | null;
  substationId: string | null;
  substation: string | null;
  gpsCompany: string | null;
  gpsDeviceId: string | null;
  hasGps: boolean;
  distanceKm: number | null;
  syncedAt: string | null;
};

type CalcAction = (input: {
  vehicleId: string;
  fromISO: string;
  toISO: string;
}) => Promise<{ ok: true; km: number; registration: string } | { ok: false; error: string }>;

type TabKey = "monthly" | "custom";
type GpsFilter = "" | "mapped" | "synced" | "unsynced";

const formatKm = (km: number | null) =>
  km != null ? `${km.toLocaleString("en-IN", { maximumFractionDigits: 2 })} km` : "—";

/**
 * Dual-mode /gps-distance workspace:
 *  - Monthly (Database): reads pre-synced month-wise km from vehicle_gps_distance
 *    for ALL visible vehicles (active, maintenance, breakdown, standby, accident, removed).
 *  - Custom Range (Live API): keeps the on-demand provider calculator for exact
 *    sub-month date-time windows.
 */
export function GpsDistanceDashboard({
  rows,
  yearMonth,
  monthNavigator,
  syncSlot,
  calculatorVehicles,
  calcAction,
}: {
  rows: GpsDistanceRow[];
  yearMonth: string;
  monthNavigator: ReactNode;
  syncSlot?: ReactNode;
  calculatorVehicles: GpsCalculatorVehicleOption[];
  calcAction: CalcAction;
}) {
  const [tab, setTab] = useState<TabKey>("monthly");
  const [search, setSearch] = useState("");
  const [circleId, setCircleId] = useState("");
  const [divisionId, setDivisionId] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | VehicleStatus>("");
  const [gpsFilter, setGpsFilter] = useState<GpsFilter>("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFilterCount = [circleId, divisionId, statusFilter, gpsFilter].filter(Boolean).length;

  const circles = useMemo(() => uniqueOptions(rows, (r) => [r.circleId, r.circle]), [rows]);
  const divisions = useMemo(
    () => uniqueOptions(rows.filter((r) => !circleId || r.circleId === circleId), (r) => [r.divisionId, r.division]),
    [rows, circleId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchesSearch =
        !q ||
        r.registrationNo.toLowerCase().includes(q) ||
        r.frtNo?.toLowerCase().includes(q) ||
        r.vendorName?.toLowerCase().includes(q) ||
        r.circle?.toLowerCase().includes(q) ||
        r.division?.toLowerCase().includes(q) ||
        r.substation?.toLowerCase().includes(q) ||
        r.gpsCompany?.toLowerCase().includes(q);

      const matchesGps =
        !gpsFilter ||
        (gpsFilter === "mapped" && r.hasGps) ||
        (gpsFilter === "synced" && r.distanceKm != null) ||
        (gpsFilter === "unsynced" && r.distanceKm == null);

      return (
        matchesSearch &&
        (!circleId || r.circleId === circleId) &&
        (!divisionId || r.divisionId === divisionId) &&
        (!statusFilter || r.status === statusFilter) &&
        matchesGps
      );
    });
  }, [rows, search, circleId, divisionId, statusFilter, gpsFilter]);

  const summary = useMemo(() => {
    let totalKm = 0;
    let syncedCount = 0;
    let latestSync: string | null = null;

    for (const r of filtered) {
      if (r.distanceKm != null) {
        totalKm += r.distanceKm;
        syncedCount += 1;
      }
      if (r.syncedAt && (!latestSync || r.syncedAt > latestSync)) {
        latestSync = r.syncedAt;
      }
    }

    return {
      totalKm: +totalKm.toFixed(2),
      vehicles: filtered.length,
      syncedCount,
      latestSync,
    };
  }, [filtered]);

  const resetFilters = () => {
    setSearch("");
    setCircleId("");
    setDivisionId("");
    setStatusFilter("");
    setGpsFilter("");
  };

  const handleExport = () => {
    exportRows(
      `gps-distance-${yearMonth}`,
      filtered.map((r) => ({
        "FRT No": r.frtNo ?? "",
        "Reg No": r.registrationNo,
        Status: titleCase(r.status),
        Circle: r.circle ?? "",
        Division: r.division ?? "",
        Substation: r.substation ?? "",
        Vendor: r.vendorName ?? "",
        "GPS Company": r.gpsCompany ?? "",
        "GPS Device ID": r.gpsDeviceId ?? "",
        Month: yearMonth,
        "Distance (km)": r.distanceKm ?? "",
        "Last Synced (IST)": r.syncedAt ? formatDateTime(r.syncedAt) : "",
      })),
    );
  };

  const filterSelects = (
    <>
      <Select
        value={circleId}
        onChange={(e) => {
          setCircleId(e.target.value);
          setDivisionId("");
        }}
        aria-label="Circle"
      >
        <option value="">All circles</option>
        {circles.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <Select value={divisionId} onChange={(e) => setDivisionId(e.target.value)} aria-label="Division">
        <option value="">All divisions</option>
        {divisions.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </Select>
      <Select
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value as "" | VehicleStatus)}
        aria-label="Vehicle status"
      >
        <option value="">All statuses</option>
        {VEHICLE_STATUSES.map((s) => (
          <option key={s} value={s}>
            {titleCase(s)}
          </option>
        ))}
      </Select>
      <Select value={gpsFilter} onChange={(e) => setGpsFilter(e.target.value as GpsFilter)} aria-label="GPS status">
        <option value="">All vehicles</option>
        <option value="mapped">GPS mapped</option>
        <option value="synced">Synced this month</option>
        <option value="unsynced">Not synced / No GPS</option>
      </Select>
    </>
  );

  return (
    <div>
      {/* ── Mode switch bar ── */}
      <div className="border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
        <div className="flex gap-2 py-2.5 md:gap-4 md:py-0">
          <button
            type="button"
            onClick={() => setTab("monthly")}
            aria-pressed={tab === "monthly"}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors md:rounded-none md:border-0 md:border-b-2 md:px-2 md:py-3 md:text-sm",
              tab === "monthly"
                ? "border-slate-900 bg-slate-900 text-white md:bg-transparent md:text-slate-900"
                : "border-slate-200 bg-white text-slate-600 hover:text-slate-900 md:border-transparent",
            )}
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            Monthly (Database)
          </button>
          <button
            type="button"
            onClick={() => setTab("custom")}
            aria-pressed={tab === "custom"}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors md:rounded-none md:border-0 md:border-b-2 md:px-2 md:py-3 md:text-sm",
              tab === "custom"
                ? "border-slate-900 bg-slate-900 text-white md:bg-transparent md:text-slate-900"
                : "border-slate-200 bg-white text-slate-600 hover:text-slate-900 md:border-transparent",
            )}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            Custom Range (Live API)
          </button>
        </div>
      </div>

      {tab === "monthly" ? (
        <>
          {monthNavigator}

          {/* Summary strip */}
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 lg:px-8">
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-x-8 sm:gap-y-1.5">
              <Stat
                value={`${summary.totalKm.toLocaleString("en-IN", { maximumFractionDigits: 2 })} km`}
                label="total distance"
              />
              <Stat value={`${summary.syncedCount} / ${summary.vehicles}`} label="vehicles synced" />
              <Stat
                value={summary.latestSync ? formatDateTime(summary.latestSync) : "Not synced"}
                label="last DB update"
              />
              {syncSlot}
            </div>
            {(activeFilterCount > 0 || search) && (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 sm:text-xs">
                <Badge tone="indigo">Filtered</Badge>
                <span>
                  {summary.vehicles} of {rows.length} vehicles
                </span>
                <button type="button" onClick={resetFilters} className="font-medium text-slate-700 hover:underline">
                  Clear filters
                </button>
              </p>
            )}
          </div>

          <div className="px-4 py-5 sm:px-6 lg:px-8">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              {/* Desktop filter bar */}
              <div className="hidden border-b border-slate-200 bg-white p-4 md:block">
                <div className="mb-3 flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search
                      className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      placeholder="Search by FRT no, reg no, circle, division, substation, GPS provider…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="p-1 text-slate-400 hover:text-slate-600"
                      aria-label="Clear search"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <Button variant="outline" onClick={handleExport} className="h-10 shrink-0">
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Export
                  </Button>
                </div>
                <div className="grid grid-cols-4 gap-3">{filterSelects}</div>
              </div>

              {/* Mobile filter bar */}
              <div className="border-b border-slate-200 bg-white p-3 md:hidden">
                <div className="relative mb-2">
                  <Search
                    className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    placeholder="Search vehicles…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setFiltersOpen((o) => !o)}
                  className="flex w-full items-center justify-between rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
                >
                  <span className="flex items-center gap-2">
                    <Filter className="h-4 w-4" aria-hidden="true" />
                    Filters &amp; export
                    {activeFilterCount > 0 && <Badge tone="indigo">{activeFilterCount}</Badge>}
                  </span>
                  {filtersOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                {filtersOpen && (
                  <div className="mt-2 grid gap-2">
                    {filterSelects}
                    <Button variant="outline" onClick={handleExport}>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Export Excel
                    </Button>
                  </div>
                )}
              </div>

              {filtered.length === 0 ? (
                <div className="py-16 text-center">
                  <Route className="mx-auto mb-3 h-8 w-8 text-slate-300" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-600">
                    {rows.length === 0
                      ? "Aapke scope me koi vehicle nahi hai"
                      : "In filters se koi vehicle match nahi hua"}
                  </p>
                  {rows.length > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-2 text-xs font-medium text-slate-700 hover:underline"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] divide-y divide-slate-200 text-xs sm:text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5 sm:px-5 sm:py-3">Vehicle</th>
                        <th className="px-3 py-2.5 sm:px-5 sm:py-3">Status</th>
                        <th className="px-3 py-2.5 sm:px-5 sm:py-3">Location</th>
                        <th className="px-3 py-2.5 sm:px-5 sm:py-3">GPS Device</th>
                        <th className="px-3 py-2.5 text-right sm:px-5 sm:py-3">Distance</th>
                        <th className="px-3 py-2.5 text-right sm:px-5 sm:py-3">Last Synced</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filtered.map((row) => (
                        <tr key={row.vehicleId} className="hover:bg-slate-50">
                          <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                            <Link
                              href={`/vehicles/${row.vehicleId}?tab=GPS+Distance`}
                              className="font-semibold text-slate-900 hover:underline"
                            >
                              {row.registrationNo}
                            </Link>
                            <p className="text-xs text-slate-400">
                              {row.frtNo ? `${row.frtNo}` : "No FRT"}
                              {row.vendorName ? ` · ${row.vendorName}` : ""}
                            </p>
                          </td>
                          <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                            <StatusBadge status={row.status} />
                          </td>
                          <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                            <span className="block font-medium text-slate-700">{row.substation ?? "—"}</span>
                            <span className="text-xs text-slate-400">
                              {row.division ?? "Unassigned"}
                              {row.circle ? ` · ${row.circle}` : ""}
                            </span>
                          </td>
                          <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                            {row.hasGps ? (
                              <>
                                <span className="block font-medium text-slate-700">{row.gpsCompany ?? "GPS"}</span>
                                <span className="text-xs text-slate-400">{row.gpsDeviceId}</span>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">Not mapped</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 sm:px-5 sm:py-3.5">
                            {row.distanceKm != null ? (
                              formatKm(row.distanceKm)
                            ) : (
                              <span className="font-normal text-slate-400">
                                {row.hasGps ? "Not synced" : "—"}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right text-xs text-slate-500 sm:px-5 sm:py-3.5">
                            {row.syncedAt ? formatDateTime(row.syncedAt) : "—"}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                        <td colSpan={4} className="px-3 py-3 sm:px-5">
                          Total ({summary.vehicles} vehicles · {summary.syncedCount} synced)
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums sm:px-5">
                          {summary.totalKm.toLocaleString("en-IN", { maximumFractionDigits: 2 })} km
                        </td>
                        <td className="px-3 py-3 sm:px-5" />
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="mx-auto w-full max-w-xl px-4 py-5 sm:px-6 lg:px-8">
          <p className="mb-4 text-sm text-slate-500">
            Kisi exact date-time window (ghante ya custom dates) ka distance nikalne ke liye vehicle aur range chuno —
            ye live GPS provider API se fetch hota hai.
          </p>
          <GpsDistanceCalculator vehicles={calculatorVehicles} action={calcAction} />
        </div>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <span className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-1.5">
      <span className="text-sm font-bold tabular-nums text-slate-900 sm:text-base">{value}</span>
      <span className="text-[11px] text-slate-500 sm:text-sm">{label}</span>
    </span>
  );
}

function uniqueOptions(rows: GpsDistanceRow[], pick: (row: GpsDistanceRow) => [string | null, string | null]) {
  const map = new Map<string, string>();
  for (const row of rows) {
    const [id, name] = pick(row);
    if (id && name && !map.has(id)) map.set(id, name);
  }
  return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
