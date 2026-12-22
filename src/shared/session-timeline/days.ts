// Days of the session timeline (TLINE §8): a day is `YYYY-MM-DD`, a recap note's `playedOn` and a
// table session's date. Only `dayOf` reads a time, in the server's local time zone (FR-TLINE-02);
// everything shown is formatted from the string's own parts, so a browser in another zone never
// shifts a day.
import { z } from "zod";

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_YEAR_MIN = 2000;
const DAY_YEAR_MAX = 2099;

interface Parts {
  year: number;
  month: number;
  date: number;
}

function partsOf(day: string): Parts | null {
  const m = DAY.exec(day);
  return m ? { year: Number(m[1]), month: Number(m[2]), date: Number(m[3]) } : null;
}

const daysInMonth = (year: number, month: number): number => {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
};

/** TLINE §8: a real date, 2000–2099 (30 February isn't one). */
export function isDay(day: string): boolean {
  const p = partsOf(day);
  if (!p || p.year < DAY_YEAR_MIN || p.year > DAY_YEAR_MAX) return false;
  return p.month >= 1 && p.month <= 12 && p.date >= 1 && p.date <= daysInMonth(p.year, p.month);
}

export const Day = z.string().refine(isDay, { message: "Not a date (2000–2099, YYYY-MM-DD)" });

/** The local date of `iso` where this runs: only the server names a session's day (FR-TLINE-02). */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
}

/** "12 Dec 2026". */
export function dayWithYear(day: string): string {
  const p = partsOf(day);
  return p ? `${p.date} ${MONTHS[p.month - 1]} ${p.year}` : day;
}

/** FR-TLINE-07: "12 Dec", with the year when it isn't `thisYear`. */
export function dayText(day: string, thisYear: number): string {
  const p = partsOf(day);
  if (!p) return day;
  return p.year === thisYear ? `${p.date} ${MONTHS[p.month - 1]}` : dayWithYear(day);
}

/** FR-TLINE-12: the title Write recap gives, "Session 12 Dec 2026". */
export const recapTitle = (day: string): string => `Session ${dayWithYear(day)}`;
