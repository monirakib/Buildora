import { Check, Minus } from "lucide-react";
import { MilestoneStatus, type CertificateSnapshot } from "@buildora/shared";
import { formatBdt, formatDate } from "@/components/app/projectStatus";

/**
 * The text of a progress certificate, laid out for paper: white page, no
 * cards, no dark mode. The owner's printable page and the bank's check page
 * both render it, so what the officer reads online is exactly what was printed.
 */

const STAGE_STATUS: Record<MilestoneStatus, string> = {
  [MilestoneStatus.PENDING]: "Not funded",
  [MilestoneStatus.FUNDED]: "Funded",
  [MilestoneStatus.AWAITING_INSPECTION]: "Awaiting inspection",
  [MilestoneStatus.INSPECTION_PASSED]: "Passed, not paid",
  [MilestoneStatus.INSPECTION_FAILED]: "Failed inspection",
  [MilestoneStatus.RELEASED]: "Paid",
};

const PERMIT: Record<CertificateSnapshot["permit"], string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "Application in progress",
  ISSUED: "Issued",
};

function Tick({ done, label }: { done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${
          done ? "bg-emerald-600 text-white" : "border border-stone-300 text-stone-400"
        }`}
      >
        {done ? <Check className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
      </span>
      <span className={done ? "font-semibold" : "text-stone-500"}>{label}</span>
    </li>
  );
}

export function CertificateBody({
  snapshot,
  code,
  issuedAt,
  qr,
}: {
  snapshot: CertificateSnapshot;
  code: string;
  issuedAt: string;
  /** The QR code and the address it opens, printed in the corner. */
  qr?: { dataUrl: string; url: string };
}) {
  const paidStages = snapshot.stages.filter((s) => s.status === MilestoneStatus.RELEASED);
  const paidPct =
    snapshot.contractSumBdt > 0
      ? Math.round((snapshot.releasedBdt / snapshot.contractSumBdt) * 100)
      : 0;

  return (
    <article className="bg-white text-stone-900">
      <header className="flex items-start justify-between gap-6 border-b-2 border-stone-900 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.2em] uppercase">Buildora</p>
          <h1 className="mt-1 text-2xl font-extrabold">Construction progress certificate</h1>
          <p className="mt-2 text-sm">
            <strong>{snapshot.projectTitle}</strong>, {snapshot.areaName} · {snapshot.floors}-storey{" "}
            {snapshot.buildingType.replace(/_/g, " ").toLowerCase()} on {snapshot.landAreaKatha}{" "}
            katha
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-stone-500">Owner</dt>
              <dd className="font-semibold">{snapshot.ownerName}</dd>
            </div>
            <div>
              <dt className="text-stone-500">Issued</dt>
              <dd className="font-semibold">{formatDate(issuedAt)}</dd>
            </div>
            <div>
              <dt className="text-stone-500">Certificate code</dt>
              <dd className="font-mono font-semibold break-all">{code}</dd>
            </div>
          </dl>
        </div>
        {qr && (
          <div className="shrink-0 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing to optimise */}
            <img src={qr.dataUrl} alt="QR code to check this certificate" className="h-28 w-28" />
            <p className="mt-1 text-[10px] text-stone-500">Scan to check</p>
          </div>
        )}
      </header>

      <section className="mt-6">
        <h2 className="text-sm font-extrabold tracking-wider uppercase">Approvals</h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          <Tick done={snapshot.designApproved} label="Architectural design approved" />
          <Tick done={snapshot.structuralApproved} label="Structural drawings approved" />
          <Tick
            done={snapshot.permit === "ISSUED"}
            label={`RAJUK permit: ${PERMIT[snapshot.permit].toLowerCase()}`}
          />
          <Tick done={snapshot.handedOver} label="Building handed over" />
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-extrabold tracking-wider uppercase">Construction</h2>
        {snapshot.stages.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">
            No construction contract had been awarded when this certificate was issued.
          </p>
        ) : (
          <>
            <table className="mt-2 w-full border-collapse text-sm">
              <tbody>
                {snapshot.contractorName && (
                  <tr className="border-b border-stone-200">
                    <td className="py-1.5 text-stone-600">Contractor</td>
                    <td className="py-1.5 text-right font-semibold">{snapshot.contractorName}</td>
                  </tr>
                )}
                <tr className="border-b border-stone-200">
                  <td className="py-1.5 text-stone-600">Contract sum</td>
                  <td className="py-1.5 text-right font-semibold">
                    {formatBdt(snapshot.contractSumBdt)}
                  </td>
                </tr>
                <tr className="border-b border-stone-200">
                  <td className="py-1.5 text-stone-600">Stages signed off and paid</td>
                  <td className="py-1.5 text-right font-semibold">
                    {paidStages.length} of {snapshot.stages.length}
                  </td>
                </tr>
                <tr>
                  <td className="py-1.5 text-stone-600">Released from escrow</td>
                  <td className="py-1.5 text-right font-semibold">
                    {formatBdt(snapshot.releasedBdt)} ({paidPct}%)
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-stone-300 text-left text-stone-500">
                    <th className="py-1.5 pr-2">#</th>
                    <th className="py-1.5 pr-2">Stage</th>
                    <th className="py-1.5 pr-2 text-right">Value</th>
                    <th className="py-1.5 pr-2">Status</th>
                    <th className="py-1.5">Signed off by</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.stages.map((s) => (
                    <tr key={s.order} className="border-b border-stone-200 align-top">
                      <td className="py-1.5 pr-2">{s.order}</td>
                      <td className="py-1.5 pr-2 font-semibold">{s.title}</td>
                      <td className="py-1.5 pr-2 text-right">{formatBdt(s.amountBdt)}</td>
                      <td className="py-1.5 pr-2">
                        {STAGE_STATUS[s.status]}
                        {s.releasedAt && (
                          <span className="block text-stone-500">{formatDate(s.releasedAt)}</span>
                        )}
                      </td>
                      <td className="py-1.5">
                        {s.signedOffBy ?? "—"}
                        {s.signedOffAt && (
                          <span className="block text-stone-500">{formatDate(s.signedOffAt)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {snapshot.qualityHolds > 0 && (
              <p className="mt-3 text-xs font-semibold text-rose-700">
                {snapshot.qualityHolds} stage{snapshot.qualityHolds === 1 ? " was" : "s were"} on
                hold for a failed concrete or steel test when this was issued.
              </p>
            )}
          </>
        )}
      </section>

      <footer className="mt-8 border-t border-stone-300 pt-3 text-[11px] leading-relaxed text-stone-500">
        Every payment figure above comes from Buildora&apos;s escrow ledger, where each stage is
        paid only after an engineer signs off an on-site inspection. This certificate is sealed when
        issued.
        {qr ? (
          <>
            {" "}
            To check it against the ledger as it stands today, scan the code or open{" "}
            <span className="font-mono break-all text-stone-700">{qr.url}</span>.
          </>
        ) : null}
      </footer>
    </article>
  );
}
