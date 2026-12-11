import { daysBetween } from "./land";
import type { WarrantyEntry } from "./resolution";

/**
 * Aftercare: what happens once the building is handed over. Warranties get a
 * reminder before they run out and a claim button; the building gets a
 * maintenance checklist that comes round again each year.
 */

/** Days before a warranty runs out that the owner is reminded. */
export const WARRANTY_WARNING_DAYS = 30;

/** Days before a maintenance task falls due that it is flagged. */
export const MAINTENANCE_WARNING_DAYS = 7;

/** Most photos attached to one warranty claim. */
export const MAX_CLAIM_PHOTOS = 4;

/** One job on the default checklist. */
export interface MaintenanceTemplate {
  key: string;
  title: string;
  note: string;
  intervalMonths: number;
  /** Only added for buildings that have one. */
  needs?: "lift";
}

/**
 * The checklist every handed-over building starts with. The owner can add
 * their own jobs and remove these. Intervals follow common practice in
 * Bangladesh: tanks twice a year, everything weather-related once a year.
 */
export const DEFAULT_MAINTENANCE_TASKS: MaintenanceTemplate[] = [
  {
    key: "water_tank",
    title: "Water tank cleaning",
    note: "Overhead and underground tanks drained, scrubbed and disinfected.",
    intervalMonths: 6,
  },
  {
    key: "roof_waterproofing",
    title: "Roof and bathroom waterproofing check",
    note: "Before the monsoon: look for cracks, lifted joints and damp patches on top-floor ceilings.",
    intervalMonths: 12,
  },
  {
    key: "drains",
    title: "Roof drains and gutters cleared",
    note: "Clear leaves and silt before the rains so water doesn't stand on the roof.",
    intervalMonths: 12,
  },
  {
    key: "septic",
    title: "Septic tank and soak well inspection",
    note: "Check the level and have it emptied before it is full.",
    intervalMonths: 12,
  },
  {
    key: "electrical",
    title: "Electrical earthing and wiring check",
    note: "A licensed electrician tests the earthing, breakers and main board.",
    intervalMonths: 12,
  },
  {
    key: "fire",
    title: "Fire extinguishers checked and refilled",
    note: "Check the pressure gauges and refill dates; replace expired units.",
    intervalMonths: 12,
  },
  {
    key: "facade",
    title: "Exterior cracks and paint inspection",
    note: "After the monsoon: hairline cracks let water into the walls.",
    intervalMonths: 12,
  },
  {
    key: "termite",
    title: "Termite and pest treatment",
    note: "Ground-floor door frames and any wooden fittings first.",
    intervalMonths: 12,
  },
  {
    key: "lift",
    title: "Lift servicing",
    note: "By the lift company, under the maintenance contract.",
    intervalMonths: 3,
    needs: "lift",
  },
];

export type WarrantyState = "ACTIVE" | "EXPIRING" | "EXPIRED";

export function warrantyState(expiresAt: string, today: string): WarrantyState {
  const daysLeft = daysBetween(today, expiresAt);
  if (daysLeft < 0) return "EXPIRED";
  if (daysLeft <= WARRANTY_WARNING_DAYS) return "EXPIRING";
  return "ACTIVE";
}

export type MaintenanceState = "OK" | "DUE_SOON" | "OVERDUE";

export function maintenanceState(nextDueAt: string, today: string): MaintenanceState {
  const daysLeft = daysBetween(today, nextDueAt);
  if (daysLeft < 0) return "OVERDUE";
  if (daysLeft <= MAINTENANCE_WARNING_DAYS) return "DUE_SOON";
  return "OK";
}

/** A warranty as the aftercare page shows it. */
export interface AftercareWarranty extends WarrantyEntry {
  /** Its position in the handover's list, which is fixed once accepted. */
  index: number;
  state: WarrantyState;
  daysLeft: number;
}

export interface MaintenanceTask {
  id: string;
  title: string;
  note?: string;
  intervalMonths: number;
  lastDoneAt?: string;
  nextDueAt: string;
  state: MaintenanceState;
}

export interface WarrantyClaim {
  id: string;
  warrantyIndex: number;
  item: string;
  provider: string;
  description: string;
  photoUrls: string[];
  /** The address the claim was emailed to, if it was. */
  sentToEmail?: string;
  /** Whether the project's contractor was told on the platform. */
  notifiedContractor: boolean;
  status: "OPEN" | "RESOLVED";
  resolutionNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface Aftercare {
  handedOverAt?: string;
  warranties: AftercareWarranty[];
  claims: WarrantyClaim[];
  tasks: MaintenanceTask[];
  /** Whether a contractor on the platform can be sent a claim. */
  hasContractor: boolean;
}
