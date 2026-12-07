import type { HydratedDocument } from "mongoose";
import { BD_ALL_DISTRICTS } from "@buildora/shared";
import { DapZone, type DapZoneDoc } from "../models/DapZone";

/**
 * Finding the zone record that governs a locality.
 *
 * This lived inside the permits controller until the assistant needed the same
 * answer. It matches differently from the zone *search*: there the user types
 * part of a name and we widen ("Dhanm" → "Dhanmondi"). Here the name arrives
 * from a map or a brief, longer and more specific than the zone table
 * ("Gulshan 2", "Dhanmondi Residential Area"), so the zone name has to be found
 * *inside* the locality. The match therefore runs both ways, most specific
 * first.
 *
 * There are two kinds of record: a locality ("Dhanmondi") and a district-wide
 * one, whose name is the district itself ("Chattogram"). A locality always wins
 * over its district.
 */

/** Older spellings people still type, and the one the district list uses. */
const OLD_SPELLINGS: [RegExp, string][] = [
  [/\bChittagong\b/gi, "Chattogram"],
  [/\bComilla\b/gi, "Cumilla"],
  [/\bJessore\b/gi, "Jashore"],
  [/\bBogra\b/gi, "Bogura"],
  [/\bBarisal\b/gi, "Barishal"],
];

export function modernSpelling(text: string): string {
  return OLD_SPELLINGS.reduce((out, [old, now]) => out.replace(old, now), text);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word containment, so "Gulshan" matches "Gulshan 2" but not "Gulshanpur". */
function containsWord(haystack: string, needle: string): boolean {
  const safe = escapeRegex(needle.trim());
  if (!safe) return false;
  return new RegExp(`\\b${safe}\\b`, "i").test(haystack);
}

/**
 * The district a piece of text is in, if it names one. Addresses run from small
 * to large ("Sherpur, Bogura"), so the district written last is the real one.
 * "Khulna Division" is dropped first, or every district in that division would
 * be read as Khulna.
 */
function districtIn(text: string): string | undefined {
  const parts = text.split(",").filter((part) => !/\bdivision\b/i.test(part));
  const searchable = parts.join(",");

  let found: string | undefined;
  let foundAt = -1;
  for (const district of BD_ALL_DISTRICTS) {
    const pattern = new RegExp(`\\b${escapeRegex(district)}\\b`, "gi");
    for (const match of searchable.matchAll(pattern)) {
      if (match.index > foundAt) {
        found = district;
        foundAt = match.index;
      }
    }
  }
  return found;
}

const isDistrictWide = (zone: DapZoneDoc) => zone.areaName === zone.district;

/**
 * The one record governing an area name, or null when the table has none. Pass
 * the plot's full map address too when there is one: it settles which district
 * a name like "Mirpur" is in, and it is the fallback for a locality we have no
 * record of.
 *
 * Callers must say "no record" rather than guess — an invented FAR limit is
 * worse than no answer.
 */
export async function findZoneForArea(
  area: string,
  address = ""
): Promise<HydratedDocument<DapZoneDoc> | null> {
  const needle = modernSpelling(area.trim());
  if (needle.length < 2) return null;

  // The zone table is admin-maintained and small, so ranking the candidates in
  // code here is clearer than expressing two-way containment as a Mongo query.
  const zones = await DapZone.find().limit(1000);
  const district = districtIn(modernSpelling(address)) ?? districtIn(needle);

  const ranked = zones
    // A record in another district is never the answer.
    .filter((zone) => !district || !zone.district || zone.district === district)
    .map((zone) => {
      const name = zone.areaName;
      const wide = isDistrictWide(zone);
      let rank = 0;
      if (name.toLowerCase() === needle.toLowerCase()) {
        rank = wide ? 3 : 5;
      } else if (containsWord(needle, name)) {
        rank = wide ? 2 : 4; // "Gulshan 2" is in zone "Gulshan"
      } else if (!wide && containsWord(name, needle)) {
        // "Gulshan" typed, zone "Gulshan Model Town". Not for districts, or
        // "Nawabganj" in Dhaka would be answered with Chapai Nawabganj.
        rank = 1;
      }
      return { zone, rank };
    })
    .filter((c) => c.rank > 0)
    // Best rank first; ties go to the longer zone name, as the more specific one.
    .sort((a, b) => b.rank - a.rank || b.zone.areaName.length - a.zone.areaName.length);

  if (ranked[0]) return ranked[0].zone;

  // No record of the locality itself, so answer with its district's record.
  return zones.find((zone) => isDistrictWide(zone) && zone.district === district) ?? null;
}

/** One line of a record's rules, for the AI prompts. */
export function describeZoneRules(zone: {
  landUse?: string;
  authority?: string;
  maxFar?: number;
  maxGroundCoveragePct?: number;
  maxFloors?: number;
}): string {
  const parts: string[] = [];
  if (zone.landUse) parts.push(zone.landUse);
  if (zone.maxFar != null) {
    parts.push(`max FAR ${zone.maxFar}`, `max ground coverage ${zone.maxGroundCoveragePct}%`);
  } else {
    parts.push("no FAR or ground coverage limit on record (do not estimate one)");
  }
  if (zone.maxFloors) parts.push(`max ${zone.maxFloors} floors`);
  if (zone.authority) parts.push(`building plans approved by ${zone.authority}`);
  return parts.join(", ");
}
