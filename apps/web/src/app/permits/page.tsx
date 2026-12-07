"use client";
import { useEffect, useState } from "react";
import {
  KATHA_TO_SQM,
  LandUse,
  type DapZone,
  type EcpsStep,
  type FeeEstimate,
} from "@buildora/shared";
import { estimateFee, listDapZones, listEcpsSteps } from "@/lib/apiPermits";
import { Navbar } from "@/components/landing/Navbar";
import { formatBdt, landUseLabels } from "@/components/app/projectStatus";
import { useRegisterAiContext } from "@/lib/useRegisterAiContext";
import { surfaceClass } from "@/components/ui/surface";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { DistrictOptions } from "@/components/ui/DistrictOptions";
import { Band, BandHeading } from "@/components/ui/Band";
import { Reveal } from "@/components/landing/Reveal";

const inputClass =
  "block w-full rounded-xl border border-stone-300/80 bg-white/70 px-4 py-2.5 text-sm text-stone-900 placeholder-stone-400 backdrop-blur transition outline-none focus:border-amber-500 focus:bg-white/90 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-white/10";

const cardClass = `${surfaceClass} p-5 sm:p-6`;

/**
 * The public permit toolkit: DAP zone checker, RAJUK fee calculator, and the
 * ECPS process guide. All three read live, admin-maintained data from the API
 * — nothing here is hardcoded.
 */
export default function PermitsPage() {
  // Lets the floating assistant know the user is on the permit tools.
  useRegisterAiContext({ page: "permits", label: "Permit tools" });

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      {/* One question per band, in the order a permit actually happens: what
          the plot allows, what the permit costs, how the application runs. */}
      <main className="flex-1 pt-16">
        <Band tone="ground" className="pb-8 sm:pb-10 lg:pb-12">
          <BandHeading
            as="h1"
            eyebrow="Permit toolkit"
            title="Know the rules before you build."
            lead="Check what your plot allows, estimate the RAJUK permit fee, and see the ECPS process end to end. Buildora guides you through RAJUK's system; it does not replace it."
          />
        </Band>

        <Band tone="band" id="dap">
          <Reveal>
            <BandHeading
              eyebrow="Step one"
              title="What does your plot allow?"
              lead="Search your area or pick your district, anywhere in Bangladesh. See who approves buildings there, and the land use, floor-area ratio and height limit where they are on record."
            />
          </Reveal>
          <div className="mx-auto mt-12 max-w-3xl">
            <DapChecker />
          </div>
        </Band>

        <Band tone="ground" id="fees">
          <Reveal>
            <BandHeading
              eyebrow="Step two"
              title="What will the permit cost?"
              lead="RAJUK charges by land area, floors and building type. These are RAJUK rates for Dhaka, kept current by the platform administrators. Other authorities set their own fees."
            />
          </Reveal>
          <div className="mx-auto mt-12 max-w-3xl">
            <FeeCalculator />
          </div>
        </Band>

        <Band tone="band" id="ecps">
          <Reveal>
            <BandHeading
              eyebrow="Step three"
              title="How the application runs."
              lead="ECPS is RAJUK's online permit system. These are its steps, in order, with what each one needs from you. Outside RAJUK's area, ask your approving authority how to apply."
            />
          </Reveal>
          <div className="mx-auto mt-12 max-w-3xl">
            <EcpsGuide />
          </div>
        </Band>
      </main>
    </div>
  );
}

/** Search the admin-maintained zone records by area, zone code or district. */
function DapChecker() {
  const [search, setSearch] = useState("");
  const [district, setDistrict] = useState("");
  const [zones, setZones] = useState<DapZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [landKatha, setLandKatha] = useState("");

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        setZones(await listDapZones(search, district));
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't load zones");
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, district]);

  const katha = Number(landKatha) || 0;

  return (
    <div className={cardClass}>
      <div className="grid gap-3 sm:grid-cols-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your area, e.g. Sylhet"
          aria-label="Search your area"
          className={inputClass}
        />
        <select
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          aria-label="District"
          className={inputClass}
        >
          <option value="">All 64 districts</option>
          <DistrictOptions />
        </select>
        <input
          type="number"
          min="0"
          step="0.5"
          value={landKatha}
          onChange={(e) => setLandKatha(e.target.value)}
          placeholder="Plot size in katha (optional)"
          className={inputClass}
        />
      </div>

      {error && <p className="mt-4 alert alert-danger">{error}</p>}

      {loading ? (
        <ListSkeleton rows={3} className="mt-4" />
      ) : zones.length === 0 ? (
        <p className="mt-4 text-sm text-stone-600 dark:text-slate-400">
          No record matched. Try picking your district instead, or ask a supervisor to add your
          area.
        </p>
      ) : (
        // Scrolls inside the card, so 70+ records don't stretch the page.
        <ul className="mt-4 flex max-h-[34rem] flex-col gap-3 overflow-y-auto">
          {zones.map((z) => {
            // FAR × plot area = the total floor area the zone allows.
            const allowedFloorAreaSqm =
              katha > 0 && z.maxFar != null ? z.maxFar * katha * KATHA_TO_SQM : null;
            return (
              <li
                key={z.id}
                className="rounded-2xl border border-black/10 p-4 dark:border-white/10"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">
                    {z.areaName}{" "}
                    <span className="ml-1 rounded bg-black/10 px-1.5 py-0.5 text-[11px] font-bold dark:bg-white/10">
                      {z.zoneCode}
                    </span>
                  </p>
                  {z.landUse && (
                    <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                      {landUseLabels[z.landUse] ?? z.landUse}
                    </span>
                  )}
                </div>
                {z.authority && (
                  <p className="mt-1 text-sm text-stone-600 dark:text-slate-400">
                    Plans approved by <strong>{z.authority}</strong>
                  </p>
                )}
                {z.maxFar != null ? (
                  <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <dt className="text-xs text-stone-500 dark:text-slate-500">Max FAR</dt>
                      <dd className="mt-0.5 font-bold">{z.maxFar}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500 dark:text-slate-500">
                        Ground coverage
                      </dt>
                      <dd className="mt-0.5 font-bold">{z.maxGroundCoveragePct}%</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500 dark:text-slate-500">Max floors</dt>
                      <dd className="mt-0.5 font-bold">{z.maxFloors ?? "-"}</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-3 rounded-xl bg-stone-500/5 px-3 py-2 text-sm text-stone-600 dark:bg-white/5 dark:text-slate-400">
                    No FAR or ground coverage limit on record. Confirm both with the approving
                    authority before designing.
                  </p>
                )}
                {allowedFloorAreaSqm != null && (
                  <p className="mt-3 rounded-xl bg-emerald-400/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                    On {katha} katha you could build up to{" "}
                    <strong>{Math.round(allowedFloorAreaSqm).toLocaleString()} m²</strong> of total
                    floor area (FAR {z.maxFar}).
                  </p>
                )}
                {z.notes && (
                  <p className="mt-2 text-xs text-stone-500 dark:text-slate-500">{z.notes}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Estimates the RAJUK permit fee from the database rate table. */
function FeeCalculator() {
  const [category, setCategory] = useState<string>(LandUse.RESIDENTIAL);
  const [floorAreaSqm, setFloorAreaSqm] = useState("");
  const [estimate, setEstimate] = useState<FeeEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setEstimate(await estimateFee({ category, floorAreaSqm }));
    } catch (err) {
      setEstimate(null);
      setError(err instanceof Error ? err.message : "Couldn't calculate the fee");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cardClass}>
      <form onSubmit={calculate} className="grid gap-3 sm:grid-cols-3">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className={inputClass}
          aria-label="Land-use category"
        >
          {Object.values(LandUse).map((c) => (
            <option key={c} value={c}>
              {landUseLabels[c]}
            </option>
          ))}
        </select>
        <input
          type="number"
          min="1"
          value={floorAreaSqm}
          onChange={(e) => setFloorAreaSqm(e.target.value)}
          required
          placeholder="Proposed floor area (m²)"
          className={inputClass}
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl btn-primary px-5 py-2.5 text-sm disabled:opacity-60"
        >
          {busy ? "Calculating…" : "Estimate fee"}
        </button>
      </form>

      <p className="mt-3 text-xs text-stone-500 dark:text-slate-500">
        Tip: 1 katha ≈ {KATHA_TO_SQM} m² of plot; total floor area ≈ floors × footprint.
      </p>

      {error && <p className="mt-4 alert alert-danger">{error}</p>}

      {estimate && (
        <div className="mt-5 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-5">
          <p className="text-sm text-stone-600 dark:text-slate-400">
            {landUseLabels[estimate.category]} · {estimate.floorAreaSqm.toLocaleString()} m²
          </p>
          <dl className="mt-3 flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between">
              <dt>Base fee</dt>
              <dd className="font-semibold">{formatBdt(estimate.baseFeeBdt)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>
                Area fee ({formatBdt(estimate.ratePerSqmBdt)}/m² ×{" "}
                {estimate.floorAreaSqm.toLocaleString()} m²)
              </dt>
              <dd className="font-semibold">{formatBdt(estimate.areaFeeBdt)}</dd>
            </div>
            <div className="mt-2 flex justify-between border-t border-amber-400/40 pt-2 text-base font-extrabold">
              <dt>Estimated total</dt>
              <dd>{formatBdt(estimate.totalBdt)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-stone-500 dark:text-slate-500">
            Indicative only, the final assessment is made by RAJUK on your ECPS application.
          </p>
        </div>
      )}
    </div>
  );
}

/** The ECPS process, step by step, straight from the admin-maintained data. */
function EcpsGuide() {
  const [steps, setSteps] = useState<EcpsStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setSteps(await listEcpsSteps());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't load the guide");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <ListSkeleton rows={3} />;
  if (error) return <p className="alert alert-danger">{error}</p>;

  return (
    <ol className="flex flex-col gap-4">
      {steps.map((s) => (
        <li key={s.id} className={cardClass}>
          <div className="flex items-start gap-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-400 text-lg font-extrabold text-stone-950">
              {s.order}
            </span>
            <div>
              <h3 className="font-bold">{s.title}</h3>
              <p className="mt-1 text-sm text-stone-600 dark:text-slate-400">{s.description}</p>
              {s.requiredDocuments.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-bold tracking-wide text-stone-500 uppercase dark:text-slate-500">
                    You&apos;ll need
                  </p>
                  <ul className="mt-1 list-inside list-disc text-sm text-stone-700 dark:text-slate-300">
                    {s.requiredDocuments.map((doc) => (
                      <li key={doc}>{doc}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
