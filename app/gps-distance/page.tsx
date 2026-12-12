import { RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { MonthNavigator } from "@/components/fuel/MonthNavigator";
import { GpsDistanceDashboard, type GpsDistanceRow } from "@/components/gps/GpsDistanceDashboard";
import type { GpsCalculatorVehicleOption } from "@/components/gps/GpsDistanceCalculator";
import { PageHeader } from "@/components/shared/PageHeader";
import { DismissibleBanner } from "@/components/ui/dismissible-banner";
import { SubmitButton } from "@/components/ui/submit-button";
import { getVehicleGpsDistanceAction, syncGpsMonthlyDistanceAction } from "@/lib/actions/gps-actions";
import { requireProfile } from "@/lib/auth";
import { getGpsDistanceForMonth, getVehicles, preloadFleetData } from "@/lib/data";
import { canCreateVehicle } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils/format";
import { currentYearMonth, isValidYearMonth } from "@/lib/utils/month";

export const dynamic = "force-dynamic";
// Allow up to 60s when the optional Sync GPS Data button is triggered.
export const maxDuration = 60;

const GPS_PROVIDERS = ["VehicleStep", "WheelsEye"];

export default async function GpsDistancePage({
  searchParams,
}: {
  searchParams: {
    m?: string;
    msync?: string;
    vehicles?: string;
    months?: string;
    failed?: string;
    reason?: string;
    from?: string;
    to?: string;
  };
}) {
  const yearMonth = isValidYearMonth(searchParams.m) ? searchParams.m : currentYearMonth();

  // Kick off fleet and monthly GPS distance queries while auth runs.
  preloadFleetData();
  getGpsDistanceForMonth(yearMonth).catch(() => {});

  const profile = await requireProfile();
  const [vehicles, gpsDistance] = await Promise.all([getVehicles(profile), getGpsDistanceForMonth(yearMonth)]);

  const gpsByVehicle = new Map(gpsDistance.map((row) => [row.vehicle_id, row]));

  // Sort by FRT No (natural/numeric so FRT-2 comes before FRT-10); vehicles
  // without an FRT No fall to the end, then ordered by registration.
  const sortedVehicles = [...vehicles].sort((a, b) => {
    if (!a.frt_no && !b.frt_no) return a.registration_no.localeCompare(b.registration_no);
    if (!a.frt_no) return 1;
    if (!b.frt_no) return -1;
    return a.frt_no.localeCompare(b.frt_no, undefined, { numeric: true, sensitivity: "base" });
  });

  // Include ALL visible vehicles (active, maintenance, breakdown, standby, accident, removed)
  // so month-wise history from the database is visible across the entire fleet.
  const rows: GpsDistanceRow[] = sortedVehicles.map((v) => {
    const gpsRow = gpsByVehicle.get(v.vehicle_id);
    return {
      vehicleId: v.vehicle_id,
      registrationNo: v.registration_no,
      frtNo: v.frt_no,
      status: v.status,
      vendorName: v.vendor_name,
      circleId: v.current_circle_id ?? v.home_circle_id,
      circle: v.current_circle ?? v.home_circle,
      divisionId: v.division_id,
      division: v.division,
      substationId: v.substation_id,
      substation: v.substation,
      gpsCompany: v.gps_company,
      gpsDeviceId: v.gps_device_id,
      hasGps: Boolean(v.gps_device_id && v.gps_company && GPS_PROVIDERS.includes(v.gps_company)),
      distanceKm: gpsRow ? gpsRow.distance_km : null,
      syncedAt: gpsRow ? gpsRow.synced_at : null,
    };
  });

  // Custom Range (Live API) tab still requires a mapped GPS provider device.
  const calculatorVehicles: GpsCalculatorVehicleOption[] = sortedVehicles
    .filter((v) => v.gps_device_id && v.gps_company && GPS_PROVIDERS.includes(v.gps_company))
    .map((v) => ({
      vehicle_id: v.vehicle_id,
      registration_no: v.registration_no,
      frt_no: v.frt_no,
      substation: v.substation,
      gps_company: v.gps_company,
      status: v.status,
    }));

  const canSyncGps = canCreateVehicle(profile);

  const syncBanner = (() => {
    if (searchParams.msync === "ok") {
      const vehiclesCount = Number(searchParams.vehicles) || 0;
      const failedCount = Number(searchParams.failed) || 0;
      const range =
        searchParams.from && searchParams.to
          ? ` · data from ${formatDateTime(searchParams.from)} to ${formatDateTime(searchParams.to)} (IST)`
          : "";
      const failedPart = failedCount > 0 ? `, ${failedCount} failed` : "";
      if (failedCount > 0 && vehiclesCount === 0) {
        return {
          tone: "error" as const,
          message: `GPS sync failed — 0 vehicles updated, ${failedCount} failed.`,
        };
      }
      return {
        tone: "success" as const,
        message: `GPS data synced — ${vehiclesCount} vehicles updated${range}${failedPart}.`,
      };
    }
    if (searchParams.msync === "error") {
      return { tone: "error" as const, message: `Monthly distance sync failed: ${searchParams.reason ?? "unknown error"}` };
    }
    return null;
  })();

  return (
    <AppShell profile={profile}>
      <PageHeader title="GPS Distance" eyebrow="Month-wise database history — all vehicles" backHref="/dashboard">
        {canSyncGps && (
          <form action={syncGpsMonthlyDistanceAction} className="hidden sm:block">
            <input type="hidden" name="returnTo" value="/gps-distance" />
            <SubmitButton variant="outline">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Sync GPS Data
            </SubmitButton>
          </form>
        )}
      </PageHeader>

      {syncBanner && <DismissibleBanner tone={syncBanner.tone} message={syncBanner.message} />}

      <GpsDistanceDashboard
        rows={rows}
        yearMonth={yearMonth}
        monthNavigator={<MonthNavigator basePath="/gps-distance" yearMonth={yearMonth} />}
        syncSlot={
          canSyncGps ? (
            <form action={syncGpsMonthlyDistanceAction} className="col-span-2 flex items-center sm:hidden">
              <input type="hidden" name="returnTo" value="/gps-distance" />
              <SubmitButton variant="outline" className="h-9 w-full gap-1.5 px-2 text-xs">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Sync GPS
              </SubmitButton>
            </form>
          ) : null
        }
        calculatorVehicles={calculatorVehicles}
        calcAction={getVehicleGpsDistanceAction}
      />
    </AppShell>
  );
}
