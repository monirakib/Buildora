import { BD_DISTRICTS, BD_DIVISIONS } from "@buildora/shared";

/** The 64 districts as `<option>`s, grouped by division, for any `<select>`. */
export function DistrictOptions() {
  return BD_DIVISIONS.map((division) => (
    <optgroup key={division} label={`${division} division`}>
      {BD_DISTRICTS[division].map((district) => (
        <option key={district} value={district}>
          {district}
        </option>
      ))}
    </optgroup>
  ));
}
