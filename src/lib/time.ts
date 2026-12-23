/**
 * IST (Asia/Kolkata, UTC+05:30) helpers.
 * All timestamps are stored as TIMESTAMPTZ (UTC) in Postgres and displayed/input
 * anchored to IST. India does not observe DST, so +05:30 is exact year-round.
 */
const IST_OFFSET = "+05:30";
const IST_TIMEZONE = "Asia/Kolkata";

const LOCAL_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/;
const OFFSET_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Parse an IST datetime input (e.g., from `<input type="datetime-local">` like
 * `"2026-12-25T18:30"` or an ISO string with explicit offset) into a UTC ISO string.
 */
export function parseIstInputToUtcIso(input: string): string {
  const trimmed = input.trim();
  let candidate: string;
  if (OFFSET_DATETIME_RE.test(trimmed)) {
    candidate = trimmed;
  } else if (LOCAL_DATETIME_RE.test(trimmed)) {
    candidate = `${trimmed}${IST_OFFSET}`;
  } else {
    throw new Error("Invalid IST datetime format.");
  }

  const parsed = new Date(candidate);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid IST datetime value.");
  }
  return parsed.toISOString();
}

/**
 * Format a UTC Date or ISO string into an `<input type="datetime-local">` value
 * anchored to IST (`YYYY-MM-DDTHH:mm`).
 */
export function formatUtcToIstInput(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/**
 * Format a UTC Date or ISO string for human display in IST.
 */
export function formatUtcToIstDisplay(value: Date | string | null | undefined): string {
  if (!value) return "Not scheduled";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "Invalid date";

  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: IST_TIMEZONE,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date) + " IST"
  );
}
