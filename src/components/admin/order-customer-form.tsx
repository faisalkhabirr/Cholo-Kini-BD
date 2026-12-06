"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type GeoOption = { id: string; name: string };

export type OrderCustomerDetails = {
  id: string;
  version: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  divisionId: string | null;
  districtId: string | null;
  upazilaId: string | null;
  divisionName: string;
  districtName: string;
  upazilaName: string;
  area: string | null;
  addressLine: string;
  landmark: string | null;
  postcode: string | null;
};

type FormState = {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  divisionId: string;
  districtId: string;
  upazilaId: string;
  area: string;
  addressLine: string;
  landmark: string;
  postcode: string;
  reason: string;
};

function initialState(order: OrderCustomerDetails): FormState {
  return {
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail ?? "",
    divisionId: order.divisionId ?? "",
    districtId: order.districtId ?? "",
    upazilaId: order.upazilaId ?? "",
    area: order.area ?? "",
    addressLine: order.addressLine,
    landmark: order.landmark ?? "",
    postcode: order.postcode ?? "",
    reason: "",
  };
}

export function OrderCustomerForm({ order }: { order: OrderCustomerDetails }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FormState>(() => initialState(order));
  const [divisions, setDivisions] = useState<GeoOption[]>([]);
  const [districts, setDistricts] = useState<GeoOption[]>([]);
  const [upazilas, setUpazilas] = useState<GeoOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/v1/geo/divisions")
      .then((response) => response.json())
      .then((body: { data?: GeoOption[] }) => {
        if (!cancelled) setDivisions(body.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the divisions. Reload the page.");
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !values.divisionId) {
      return;
    }
    let cancelled = false;
    fetch(`/api/v1/geo/districts?divisionId=${encodeURIComponent(values.divisionId)}`)
      .then((response) => response.json())
      .then((body: { data?: GeoOption[] }) => {
        if (!cancelled) setDistricts(body.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the districts. Reload the page.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, values.divisionId]);

  useEffect(() => {
    if (!open || !values.districtId) {
      return;
    }
    let cancelled = false;
    fetch(`/api/v1/geo/upazilas?districtId=${encodeURIComponent(values.districtId)}`)
      .then((response) => response.json())
      .then((body: { data?: GeoOption[] }) => {
        if (!cancelled) setUpazilas(body.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the thanas. Reload the page.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, values.districtId]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  function reset() {
    setValues(initialState(order));
    setError(null);
    setSaved(false);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);

    try {
      const response = await fetch(`/api/v1/admin/orders/${order.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          version: order.version,
          customerName: values.customerName,
          customerPhone: values.customerPhone,
          customerEmail: values.customerEmail,
          divisionId: values.divisionId,
          districtId: values.districtId,
          upazilaId: values.upazilaId,
          area: values.area,
          addressLine: values.addressLine,
          landmark: values.landmark,
          postcode: values.postcode,
          reason: values.reason,
        }),
      });
      const body = (await response.json()) as {
        detail?: string;
        data?: { changed?: string[] };
      };

      if (!response.ok) {
        setError(body.detail ?? "Could not save the changes.");
        return;
      }

      const changed = body.data?.changed ?? [];
      setSaved(true);
      if (changed.length === 0) {
        setOpen(false);
      }
      router.refresh();
    } catch {
      setError("Network error. The changes were not saved.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="mt-4 print:hidden">
        <button
          type="button"
          onClick={() => {
            reset();
            setOpen(true);
          }}
          className="flex h-11 items-center justify-center rounded-lg border border-line px-4 text-sm font-medium"
        >
          Edit customer details
        </button>
        {saved ? (
          <p role="status" className="mt-2 text-xs text-ink/60">
            Saved. The timeline records who changed what.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-xl border border-line bg-paper p-4 print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">Edit customer details</h3>
        <p className="text-xs text-ink/60">Only before shipping.</p>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="edit-name" className="text-xs font-medium text-ink/60">
            Name
          </label>
          <input
            id="edit-name"
            required
            value={values.customerName}
            onChange={(event) => set("customerName", event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div>
          <label htmlFor="edit-phone" className="text-xs font-medium text-ink/60">
            Phone
          </label>
          <input
            id="edit-phone"
            required
            inputMode="tel"
            value={values.customerPhone}
            onChange={(event) => set("customerPhone", event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="edit-email" className="text-xs font-medium text-ink/60">
            Email (optional)
          </label>
          <input
            id="edit-email"
            type="email"
            value={values.customerEmail}
            onChange={(event) => set("customerEmail", event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div>
          <label htmlFor="edit-division" className="text-xs font-medium text-ink/60">
            Division
          </label>
          <select
            id="edit-division"
            required
            value={values.divisionId}
            onChange={(event) => {
              set("divisionId", event.target.value);
              set("districtId", "");
              set("upazilaId", "");
              setDistricts([]);
              setUpazilas([]);
            }}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          >
            <option value="">Choose a division</option>
            {values.divisionId &&
            !divisions.some((division) => division.id === values.divisionId) ? (
              <option value={values.divisionId}>{order.divisionName}</option>
            ) : null}
            {divisions.map((division) => (
              <option key={division.id} value={division.id}>
                {division.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-district" className="text-xs font-medium text-ink/60">
            District
          </label>
          <select
            id="edit-district"
            required
            value={values.districtId}
            onChange={(event) => {
              set("districtId", event.target.value);
              set("upazilaId", "");
              setUpazilas([]);
            }}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          >
            <option value="">Choose a district</option>
            {values.districtId &&
            !districts.some((district) => district.id === values.districtId) ? (
              <option value={values.districtId}>{order.districtName}</option>
            ) : null}
            {districts.map((district) => (
              <option key={district.id} value={district.id}>
                {district.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-upazila" className="text-xs font-medium text-ink/60">
            Thana
          </label>
          <select
            id="edit-upazila"
            required
            value={values.upazilaId}
            onChange={(event) => set("upazilaId", event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          >
            <option value="">Choose a thana</option>
            {values.upazilaId &&
            !upazilas.some((upazila) => upazila.id === values.upazilaId) ? (
              <option value={values.upazilaId}>{order.upazilaName}</option>
            ) : null}
            {upazilas.map((upazila) => (
              <option key={upazila.id} value={upazila.id}>
                {upazila.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-area" className="text-xs font-medium text-ink/60">
            Area (optional)
          </label>
          <input
            id="edit-area"
            value={values.area}
            onChange={(event) => set("area", event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="edit-address" className="text-xs font-medium text-ink/60">
            Full address
          </label>
          <textarea
            id="edit-address"
            required
            rows={2}
            value={values.addressLine}
            onChange={(event) => set("addressLine", event.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base"
          />
        </div>
        <div>
          <label htmlFor="edit-landmark" className="text-xs font-medium text-ink/60">
            Landmark (optional)
          </label>
          <input
            id="edit-landmark"
            value={values.landmark}
            onChange={(event) => set("landmark", event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div>
          <label htmlFor="edit-postcode" className="text-xs font-medium text-ink/60">
            Postcode (optional)
          </label>
          <input
            id="edit-postcode"
            inputMode="numeric"
            maxLength={4}
            value={values.postcode}
            onChange={(event) => set("postcode", event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="edit-reason" className="text-xs font-medium text-ink/60">
            Why is this changing?
          </label>
          <input
            id="edit-reason"
            required
            value={values.reason}
            onChange={(event) => set("reason", event.target.value)}
            placeholder="Customer corrected the phone on the confirmation call"
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
      </div>

      <p className="mt-3 text-xs text-ink/60">
        The delivery fee is recalculated from the district. Every change is
        recorded in the timeline and the audit log.
      </p>

      {error ? (
        <p
          id="edit-customer-error"
          role="alert"
          aria-live="assertive"
          className="mt-2 text-xs text-danger"
        >
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="mt-2 text-xs text-ink/60">
          Saved.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          aria-describedby={error ? "edit-customer-error" : undefined}
          className="flex h-11 items-center justify-center rounded-lg bg-ink px-5 text-sm font-medium text-paper disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save details"}
        </button>
        <button
          type="button"
          onClick={() => {
            reset();
            setOpen(false);
          }}
          className="flex h-11 items-center justify-center rounded-lg border border-line px-4 text-sm font-medium"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
