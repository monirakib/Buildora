"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Receipt, Trash2 } from "lucide-react";
import {
  ProductCategory,
  RFQ_RADIUS_OPTIONS_KM,
  UserRole,
  type Project,
  type Rfq,
  type RfqInput,
} from "@buildora/shared";
import { useSession } from "@/store/useSession";
import { Navbar } from "@/components/landing/Navbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { surfaceClass } from "@/components/ui/surface";
import { categoryLabels } from "@/components/market/market";
import { RfqStatusChip, deadlineLabel } from "@/components/market/rfq";
import { listMyProjects } from "@/lib/apiProjects";
import { getDesignMaterials } from "@/lib/apiFloorPlans";
import { createRfq, listRfqs } from "@/lib/apiRfq";

const cardClass = `${surfaceClass} p-5 sm:p-6`;
const inputClass =
  "block w-full rounded-xl border border-stone-300/80 bg-white/70 px-3 py-2 text-sm text-stone-900 transition outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5 dark:text-slate-100";

type ItemRow = RfqInput["items"][number];
const blankItem = (): ItemRow => ({
  category: ProductCategory.CEMENT,
  description: "",
  quantity: 1,
  unit: "bag",
});

/** "YYYY-MM-DDTHH:mm" in local time, as a datetime-local input wants it. */
function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Requests for quotes. A land owner sends a material list to the suppliers
 * near their plot; a supplier sees the requests sent to them.
 */
export default function RfqListPage() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.token);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [rfqs, setRfqs] = useState<Rfq[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const isBuyer = user?.role === UserRole.LAND_OWNER;

  useEffect(() => {
    if (!mounted) return;
    if (!user) {
      router.replace("/auth");
      return;
    }
    if (!token) return;
    listRfqs(token)
      .then(setRfqs)
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load requests"))
      .finally(() => setLoading(false));
  }, [mounted, user, token, router]);

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
        <div className="mx-auto w-full max-w-5xl">
          <PageHeader
            back={{ href: "/marketplace", label: "Marketplace" }}
            eyebrow="Marketplace"
            title="Requests for quotes"
            description={
              isBuyer
                ? "Send your material list to the suppliers near your plot. Their quotes stay sealed until your deadline, then you pick one and it becomes your orders."
                : "Buyers near your warehouse asking for prices. Your quote stays sealed from everyone until their deadline."
            }
            actions={
              isBuyer && !showForm ? (
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="btn-primary px-5 py-2.5 text-sm"
                >
                  <Plus className="h-4 w-4" /> New request
                </button>
              ) : undefined
            }
          />
          {error && <Alert className="mt-6">{error}</Alert>}
          {isBuyer && showForm && token && (
            <NewRfqForm
              token={token}
              defaultPhone={user?.phone ?? ""}
              onCancel={() => setShowForm(false)}
              onCreated={(rfq) => router.push(`/marketplace/rfq/${rfq.id}`)}
            />
          )}

          <section className="mt-6">
            {loading ? (
              <ListSkeleton rows={3} />
            ) : rfqs.length === 0 ? (
              <EmptyState
                icon={<Receipt className="h-7 w-7" />}
                title={isBuyer ? "No requests yet" : "Nothing sent to you yet"}
                description={
                  isBuyer
                    ? "Start one with your material list, or fill it from your design's materials."
                    : "Requests from buyers within their chosen radius of your warehouse land here. Pin your warehouse in your profile so they can find you."
                }
              />
            ) : (
              <ul className="space-y-3">
                {rfqs.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/marketplace/rfq/${r.id}`}
                      className={`block ${cardClass} transition hover:border-amber-400/60`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold">{r.title}</p>
                        <RfqStatusChip rfq={r} />
                      </div>
                      <p className="mt-1 text-sm text-stone-600 dark:text-slate-400">
                        {r.items.length} material{r.items.length === 1 ? "" : "s"} for{" "}
                        {r.project.title}
                        {r.project.areaName ? `, ${r.project.areaName}` : ""} ·{" "}
                        {deadlineLabel(r.deadlineAt)}
                        {isBuyer
                          ? ` · ${r.quoteCount} of ${r.invitedCount} suppliers quoted`
                          : r.myQuote
                            ? " · you quoted"
                            : ""}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

function NewRfqForm({
  token,
  defaultPhone,
  onCancel,
  onCreated,
}: {
  token: string;
  defaultPhone: string;
  onCancel: () => void;
  onCreated: (rfq: Rfq) => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [form, setForm] = useState({
    projectId: "",
    title: "",
    radiusKm: 10,
    deadline: localInputValue(new Date(Date.now() + 3 * 86_400_000)),
    deliveryAddress: "",
    phone: defaultPhone,
    note: "",
  });
  const [items, setItems] = useState<ItemRow[]>([blankItem()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filling, setFilling] = useState(false);

  useEffect(() => {
    listMyProjects(token, 1, 100)
      .then(({ projects: all }) => {
        // Suppliers are found by distance from the plot, so it needs a pin.
        const pinned = all.filter((p) => p.location?.lat && p.location?.lng);
        setProjects(pinned);
        const first = pinned[0];
        if (first) {
          setForm((f) => ({ ...f, projectId: first.id, deliveryAddress: first.address ?? "" }));
        }
      })
      .catch(() => setProjects([]));
  }, [token]);

  function pickProject(id: string) {
    const p = projects.find((x) => x.id === id);
    setForm((f) => ({ ...f, projectId: id, deliveryAddress: p?.address ?? f.deliveryAddress }));
  }

  /** Starts the list from what the drawn building needs, for the buyer to trim. */
  async function fillFromDesign() {
    setFilling(true);
    setError(null);
    try {
      const { lines } = await getDesignMaterials(token, form.projectId);
      const rows = lines
        .filter((l) => l.quantity && l.unit)
        .map((l) => ({
          category: l.category,
          description: categoryLabels[l.category],
          quantity: Math.ceil(l.quantity!),
          unit: l.unit!,
        }));
      if (rows.length === 0) setError("The design has no material quantities yet");
      else setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the design's materials");
    } finally {
      setFilling(false);
    }
  }

  const setItem = (i: number, patch: Partial<ItemRow>) =>
    setItems((list) => list.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(
        await createRfq(token, {
          projectId: form.projectId,
          title: form.title,
          items,
          radiusKm: form.radiusKm,
          deadlineAt: new Date(form.deadline).toISOString(),
          deliveryAddress: form.deliveryAddress,
          phone: form.phone,
          note: form.note.trim() || undefined,
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the request");
      setBusy(false);
    }
  }

  if (projects.length === 0) {
    return (
      <div className={`mt-6 ${cardClass}`}>
        <p className="text-sm">
          Suppliers are found by their distance from your plot, so add a map pin to one of your
          projects first.
        </p>
        <button type="button" onClick={onCancel} className="btn-ghost mt-3 px-4 py-2 text-sm">
          Close
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={`mt-6 space-y-4 ${cardClass}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold">
          For
          <select
            value={form.projectId}
            onChange={(e) => pickProject(e.target.value)}
            className={`${inputClass} mt-1`}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}, {p.areaName}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold">
          Title
          <input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Ground floor slab materials"
            required
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold">Materials</p>
          <button
            type="button"
            onClick={fillFromDesign}
            disabled={filling || !form.projectId}
            className="rounded-lg px-3 py-1 text-xs font-bold text-amber-800 hover:bg-amber-400/15 dark:text-amber-300"
          >
            {filling ? "Reading the design…" : "Fill from the design's materials"}
          </button>
        </div>
        {items.map((row, i) => (
          <div
            key={i}
            className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[10rem_1fr_6rem_6rem_auto]"
          >
            <select
              value={row.category}
              onChange={(e) => setItem(i, { category: e.target.value as ProductCategory })}
              className={inputClass}
              aria-label="Material"
            >
              {Object.values(ProductCategory).map((c) => (
                <option key={c} value={c}>
                  {categoryLabels[c]}
                </option>
              ))}
            </select>
            <input
              value={row.description}
              onChange={(e) => setItem(i, { description: e.target.value })}
              placeholder="What exactly, e.g. OPC 50kg"
              required
              className={inputClass}
              aria-label="Description"
            />
            <input
              type="number"
              min={0.01}
              step="any"
              value={row.quantity}
              onChange={(e) => setItem(i, { quantity: Number(e.target.value) })}
              className={inputClass}
              aria-label="Quantity"
            />
            <input
              value={row.unit}
              onChange={(e) => setItem(i, { unit: e.target.value })}
              className={inputClass}
              aria-label="Unit"
            />
            <button
              type="button"
              onClick={() => setItems((list) => list.filter((_, j) => j !== i))}
              disabled={items.length === 1}
              aria-label="Remove this material"
              className="rounded-lg p-2 text-stone-500 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setItems((list) => [...list, blankItem()])}
          className="mt-2 text-xs font-bold text-amber-800 dark:text-amber-300"
        >
          + Add a material
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-semibold">
          Suppliers within
          <select
            value={form.radiusKm}
            onChange={(e) => setForm({ ...form, radiusKm: Number(e.target.value) })}
            className={`${inputClass} mt-1`}
          >
            {RFQ_RADIUS_OPTIONS_KM.map((km) => (
              <option key={km} value={km}>
                {km} km of the plot
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold">
          Quotes close
          <input
            type="datetime-local"
            value={form.deadline}
            onChange={(e) => setForm({ ...form, deadline: e.target.value })}
            required
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="text-xs font-semibold">
          Phone for delivery
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            required
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>
      <label className="block text-xs font-semibold">
        Delivery address
        <input
          value={form.deliveryAddress}
          onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })}
          required
          className={`${inputClass} mt-1`}
        />
      </label>
      <label className="block text-xs font-semibold">
        Note for suppliers (optional)
        <textarea
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          rows={2}
          placeholder="e.g. Deliver before 8am, the lane is narrow"
          className={`${inputClass} mt-1`}
        />
      </label>

      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="btn-primary px-5 py-2.5 text-sm">
          {busy ? "Sending…" : "Send to nearby suppliers"}
        </button>
        <button type="button" onClick={onCancel} className="btn-ghost px-4 py-2.5 text-sm">
          Cancel
        </button>
      </div>
      <p className="text-xs text-stone-500 dark:text-slate-400">
        Suppliers quote prices delivered to your site. Nobody, you included, sees a quote until the
        deadline, or until you close the request early.
      </p>
    </form>
  );
}
