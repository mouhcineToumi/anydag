import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { CalendarClock, ExternalLink, MapPin, Repeat } from "lucide-react";

import { fieldsOf, repeatWords, whenWords, withAllDay, withEnd, withStart } from "@/calendar/model";
import { useZone } from "@/calendar/usePrefs";
import { isDay, momentOf, whereLink, type EventChange, type NoteEvent } from "@/note/event";
import { currentZone, zoneName } from "@/note/zone";

import { Switch } from "./controls";
import { LineCard, LineFact, LineItem, LineWord, useLineCard } from "./FileLine";
import { PropLine, PropSection } from "./PropLine";

/**
 * How an event's time is drawn on its own page: words on the property line under the title and lines
 * in its Details to change it, and a line above the text where nothing may.
 *
 * **Every time is shown, and written, in the viewer's zone** — a time
 * carries its offset and is shown in the viewer's, which is the person's choice in
 * Settings → Calendar, or this machine's when there is none (`src/note/zone.ts`). So the bar reads
 * the file's instant into fields in that zone, and a change writes them back with the offset it keeps
 * on that date (`eventFrom`, through `timeOf`): an event written in Paris and moved in New York is
 * written in New York's offset, which names the same moment the person saw.
 *
 * No colour and no length: the property line's and Details' classes. It imports nothing from the
 * editor, because the read-only line is drawn by `src/view/` too.
 */

/** The viewer's zone at a moment, as a person reads it — `GMT+2`, `PDT` — or its offset when it has no name. */
const zoneAt = (at: Date): string => zoneName(at);

/**
 * The controls an event's properties are changed with, drawn by the cards on its property line and by
 * its Details (#670) alike, so a fix lands in both: all day or not, the start's day and time, the end's,
 * the zone those are in, and where it is. Moving the start keeps how long it is. The visible label is
 * the control's name as well as its pointer: `htmlFor` on the date, and `aria-labelledby` on the time
 * a label cannot carry itself — `ids` are those labels'.
 */
function useEventControls(event: NoteEvent, onChange: (change: EventChange) => void, editable: boolean) {
  useZone();
  const f = fieldsOf(event);
  const zone = f.allDay ? "" : zoneAt(momentOf(event.start));
  const id = useId();
  const ids = {
    allDay: `${id}all-day`,
    start: `${id}start`,
    startDay: `${id}start-day`,
    end: `${id}end`,
    endDay: `${id}end-day`,
    where: `${id}where`,
  };
  /* A field reads as text until it is pressed, as every field in a property line does. */
  const fieldClass = "dag-propline__field";
  const timeClass = "dag-propline__field dag-propline__field--time";
  const allDay = (
    <Switch
      id={ids.allDay}
      checked={f.allDay}
      disabled={!editable}
      data-dag-eventbar-allday=""
      onChange={(e) => onChange(withAllDay(event, e.target.checked))}
    />
  );
  const start = (
    <>
      <input
        id={ids.startDay}
        type="date"
        className={fieldClass}
        value={f.startDay}
        disabled={!editable}
        data-dag-eventbar-start-day=""
        onChange={(e) => e.target.value && onChange(withStart(event, e.target.value))}
      />
      {f.allDay ? null : (
        <input
          type="time"
          step={900}
          className={timeClass}
          value={f.startTime}
          disabled={!editable}
          aria-labelledby={ids.start}
          data-dag-eventbar-start-time=""
          onChange={(e) => e.target.value && onChange(withStart(event, f.startDay, e.target.value))}
        />
      )}
    </>
  );
  const end = (
    <>
      <input
        id={ids.endDay}
        type="date"
        className={fieldClass}
        value={f.endDay}
        min={f.startDay}
        disabled={!editable}
        data-dag-eventbar-end-day=""
        onChange={(e) => e.target.value && onChange(withEnd(event, e.target.value))}
      />
      {f.allDay ? null : (
        <input
          type="time"
          step={900}
          className={timeClass}
          value={f.endTime}
          disabled={!editable}
          aria-labelledby={ids.end}
          data-dag-eventbar-end-time=""
          onChange={(e) => e.target.value && onChange(withEnd(event, f.endDay, e.target.value))}
        />
      )}
    </>
  );
  const zoneTitle = `Shown in ${currentZone().replace(/_/g, " ")}, and written with its offset. Settings → Calendar changes the time zone.`;
  const where = (
    <WhereField id={ids.where} where={event.where} editable={editable} onChange={(next) => onChange({ where: next })} />
  );
  return { f, zone, zoneTitle, ids, allDay, start, end, where };
}

/** All day or not, when it starts and when it ends, with the zone those are in: Details' lines, and the card under *when*. */
function WhenLines({ c }: { c: ReturnType<typeof useEventControls> }) {
  return (
    <>
      <PropLine name="All day" hook="all-day" htmlFor={c.ids.allDay}>
        {c.allDay}
      </PropLine>
      <PropLine name="Starts" hook="start" htmlFor={c.ids.startDay} nameId={c.ids.start}>
        {c.start}
      </PropLine>
      <PropLine
        name="Ends"
        hook="end"
        htmlFor={c.ids.endDay}
        nameId={c.ids.end}
        said={
          c.zone ? (
            <span data-dag-eventbar-zone="" title={c.zoneTitle}>
              Times in {c.zone}
            </span>
          ) : undefined
        }
      >
        {c.end}
      </PropLine>
    </>
  );
}

/**
 * An event's words on the property line under its title (#679, decision C4.0): when it is, where,
 * and how it repeats. *When* and *where* are typed rather than picked from a list, so each opens a
 * card under it holding the controls Details draws for them — the same `useEventControls`, writing
 * through the same `onChange`. How it repeats is words: nothing on the page writes `repeat:` yet.
 * Items of a `FileLine`.
 */
export function EventWords({
  event,
  onChange,
  editable,
}: {
  event: NoteEvent;
  onChange(change: EventChange): void;
  editable: boolean;
}) {
  const c = useEventControls(event, onChange, editable);
  const card = useLineCard<"when" | "where">();
  const when = whenWords(event);
  return (
    <>
      <LineItem hook="when">
        <LineWord
          popup="dialog"
          data-dag-fileline-when={c.f.allDay ? "all-day" : "timed"}
          aria-label={`When: ${when}${c.zone ? `, ${c.zone}` : ""}`}
          aria-expanded={card.open?.key === "when"}
          disabled={!editable}
          onClick={card.toggle("when")}
        >
          {when}
        </LineWord>
        {card.open?.key === "when" ? (
          <LineCard label="When" anchor={card.open.anchor} hook={{ "data-dag-fileline-card": "when" }} onClose={card.close}>
            <WhenLines c={c} />
          </LineCard>
        ) : null}
      </LineItem>
      <LineItem hook="where">
        <LineWord
          popup="dialog"
          data-dag-fileline-where={event.where ?? ""}
          aria-label={`Where: ${event.where ?? "nowhere set"}`}
          aria-expanded={card.open?.key === "where"}
          disabled={!editable}
          unset={!event.where}
          onClick={card.toggle("where")}
        >
          {event.where ?? "Where"}
        </LineWord>
        {card.open?.key === "where" ? (
          <LineCard label="Where" anchor={card.open.anchor} hook={{ "data-dag-fileline-card": "where" }} onClose={card.close}>
            <PropLine name="Where" hook="where" htmlFor={c.ids.where}>
              {c.where}
            </PropLine>
          </LineCard>
        ) : null}
      </LineItem>
      {event.repeat ? (
        <LineItem hook="repeat">
          <LineFact data-dag-fileline-repeat={event.repeat}>{repeatWords(event)}</LineFact>
        </LineItem>
      ) : null}
    </>
  );
}

/**
 * An event's properties in Details (#670): one property line each — all day or not, when it starts,
 * when it ends (with the zone those are in), where, and how it repeats. Written through `onChange`:
 * the note's one save, with its `base`, as the words on the property line are.
 */
export function EventDetails({
  event,
  onChange,
  editable,
}: {
  event: NoteEvent;
  onChange(change: EventChange): void;
  editable: boolean;
}) {
  const c = useEventControls(event, onChange, editable);
  return (
    <PropSection label="Event" hook="event" data={{ "data-dag-eventbar": c.f.allDay ? "all-day" : "timed" }}>
      <WhenLines c={c} />
      <PropLine name="Where" hook="where" htmlFor={c.ids.where}>
        {c.where}
      </PropLine>
      {event.repeat ? (
        <PropLine name="Repeats" hook="repeat">
          <span data-dag-eventbar-repeat={event.repeat}>{repeatWords(event)}</span>
        </PropLine>
      ) : null}
    </PropSection>
  );
}

/**
 * The place, as a field that reads as text until it is pressed — the property list's way — and is
 * written when it is left or Enter is pressed, never a keystroke at a time; Escape puts it back. A
 * link has a button beside it that opens it, in a tab of its own (the desktop's browser in the app).
 */
function WhereField({
  id,
  where,
  editable,
  onChange,
}: {
  id: string;
  where: string | undefined;
  editable: boolean;
  onChange(where: string | null): void;
}) {
  const [draft, setDraft] = useState(where ?? "");
  const [editing, setEditing] = useState(false);
  /* Escape leaves by blurring, and the blur must not then write what Escape took back. */
  const cancelled = useRef(false);
  /* The file moved under it — another tab, an agent — while it was not being typed in. */
  useEffect(() => {
    if (!editing) setDraft(where ?? "");
  }, [where, editing]);
  const commit = () => {
    setEditing(false);
    const next = cancelled.current ? (where ?? "") : draft.trim();
    cancelled.current = false;
    if (next === (where ?? "")) return setDraft(next);
    onChange(next ? next : null);
  };
  /* Enter keeps what was typed and Escape puts it back; either way the field is left. */
  const leave = (e: KeyboardEvent<HTMLInputElement>, keep: boolean) => {
    e.preventDefault();
    cancelled.current = !keep;
    e.currentTarget.blur();
  };
  const link = where ? whereLink(where) : undefined;
  return (
    <>
      <input
        id={id}
        type="text"
        className="dag-propline__field dag-propline__field--wide"
        value={draft}
        placeholder="Empty"
        disabled={!editable}
        autoComplete="off"
        spellCheck={false}
        data-dag-eventbar-where=""
        onFocus={() => setEditing(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape" ? leave(e, e.key === "Enter") : undefined)}
      />
      {link ? <WhereOpen link={link} /> : null}
    </>
  );
}

/** The button that opens a place that is a link: a real link, so a modifier and the desktop's own rule apply. */
function WhereOpen({ link }: { link: string }) {
  return (
    <a
      className="dag-eventbar__open"
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      title={`Open ${link}`}
      aria-label="Open the place's link"
      data-dag-eventbar-open=""
    >
      <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
    </a>
  );
}

/**
 * Where an event is, read-only: a link that opens, or an address shown as written. The read-only line,
 * and a calendar's item where there is room.
 */
function WhereText({ where, hook }: { where: string; hook: string }) {
  const link = whereLink(where);
  const props = { [hook]: where };
  return link ? (
    <a className="dag-eventbar__place" href={link} target="_blank" rel="noopener noreferrer" title={`Open ${link}`} {...props}>
      {where}
    </a>
  ) : (
    <span className="dag-eventbar__place" {...props}>
      {where}
    </span>
  );
}

/**
 * An event's time, read-only, above its text wherever it is drawn with nothing to change it with:
 * `?view=1`, `?snapshot=1`, and the PDF — `TaskLine`'s twin. A time says its zone,
 * because the person reading may be somewhere else from whoever wrote it.
 */
export function EventLine({ event }: { event: NoteEvent }) {
  useZone();
  const zone = isDay(event.start) ? "" : zoneAt(momentOf(event.start));
  return (
    <p className="dag-taskbar dag-taskbar--read dag-eventline" data-dag-eventline={event.start}>
      <CalendarClock size={14} strokeWidth={2} aria-hidden="true" />
      <span>{whenWords(event)}</span>
      {zone ? <span className="dag-eventbar__zone">{zone}</span> : null}
      {event.repeat ? (
        <>
          <Repeat size={14} strokeWidth={2} aria-hidden="true" />
          <span data-dag-eventline-repeat={event.repeat}>{repeatWords(event)}</span>
        </>
      ) : null}
      {event.where ? (
        <>
          <MapPin size={14} strokeWidth={2} aria-hidden="true" />
          <WhereText where={event.where} hook="data-dag-eventbar-place" />
        </>
      ) : null}
    </p>
  );
}
