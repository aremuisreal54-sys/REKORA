"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateBusinessNameAction } from "@/app/actions";

export function BusinessNamePrompt({
  currentName,
  compact = false,
}: {
  currentName: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(currentName ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const res = await updateBusinessNameAction(name);
      if (!res.ok) {
        setError(res.error);
      } else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setError("Could not save business name. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-2xl border border-border bg-white p-4 shadow-xs"
    >
      <div>
        <p className="font-heading text-sm font-bold text-charcoal">
          {compact ? "Business name" : "What is your business called?"}
        </p>
        {!compact && (
          <p className="mt-0.5 text-xs text-muted">
            Optional — helps personalize your workspace.
          </p>
        )}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          placeholder="e.g. Adaeze Closet"
          className="flex-1 rounded-xl border border-border px-3 py-2 text-sm text-charcoal outline-none focus:border-forest"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-forest px-4 py-2 text-xs font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>

      {saved && (
        <p className="text-xs font-semibold text-forest">
          Business name saved.
        </p>
      )}
      {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
    </form>
  );
}
