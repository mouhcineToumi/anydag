import { useCallback, useMemo } from "react";

import { TASKS_PINS, readPref, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

import type { Project } from "@/note/project";

/**
 * What a person pinned under Tasks (#724, decision T4.1): today a project, later a kept view (#731).
 *
 * **A project is pinned by its note's id, not its name**, so a rename or a move keeps the row: the
 * listing still resolves the id to whatever the project is called now. A kind is stored beside the
 * id so a kept view can join the same list without a second preference. It is the person's, in
 * every vault, in `PREF_KEYS`; a snapshot reads none of it.
 */
export interface TaskPin {
  kind: "project";
  id: string;
}

/** The pins a stored value names: a JSON list, read leniently. A value a later version wrote is dropped, not guessed at. */
export function pinsOf(raw: string | null): TaskPin[] {
  if (!raw) return [];
  try {
    const saved: unknown = JSON.parse(raw);
    if (!Array.isArray(saved)) return [];
    const out: TaskPin[] = [];
    for (const value of saved) {
      if (!value || typeof value !== "object") continue;
      const pin = value as { kind?: unknown; id?: unknown };
      if (pin.kind === "project" && typeof pin.id === "string" && pin.id) out.push({ kind: "project", id: pin.id });
    }
    return out;
  } catch {
    return [];
  }
}

/** What to store for a list of pins: the JSON list, or `null` when nothing is pinned. */
export const pinValue = (pins: readonly TaskPin[]): string | null => (pins.length ? JSON.stringify(pins) : null);

/** Whether `pin` is in `pins`. */
export const isPinned = (pins: readonly TaskPin[], pin: TaskPin): boolean =>
  pins.some((p) => p.kind === pin.kind && p.id === pin.id);

/** `pins` with `pin` added or taken out, in the order they were pinned. */
export function withPin(pins: readonly TaskPin[], pin: TaskPin, pinned: boolean): TaskPin[] {
  const rest = pins.filter((p) => p.kind !== pin.kind || p.id !== pin.id);
  return pinned ? [...rest, pin] : rest;
}

/** The projects a list of pins names, in pin order: the listing's names for their ids, and none that names nothing. */
export function pinnedProjects(
  pins: readonly TaskPin[],
  ids: Readonly<Record<string, string>>,
  projects: Readonly<Record<string, Project>>,
): string[] {
  const byId = new Map<string, string>();
  for (const name of Object.keys(projects)) {
    const id = ids[name];
    if (id) byId.set(id, name);
  }
  return pins
    .filter((pin) => pin.kind === "project")
    .map((pin) => byId.get(pin.id))
    .filter((name): name is string => !!name);
}

/**
 * The pins, and a switch that adds or takes one out — for a project's row menu and for the row
 * under Tasks, so the two cannot disagree. The list is read again at the press rather than from the
 * render that made the callback, as `useAwayPlaces` does.
 */
export function useTaskPins(): [readonly TaskPin[], (pin: TaskPin, pinned: boolean) => void] {
  const raw = usePref(TASKS_PINS, "");
  const pins = useMemo(() => pinsOf(raw), [raw]);
  const set = useCallback((pin: TaskPin, pinned: boolean) => {
    writePref(TASKS_PINS, pinValue(withPin(pinsOf(readPref(TASKS_PINS)), pin, pinned)));
  }, []);
  return [pins, set];
}
