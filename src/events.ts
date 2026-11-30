// Loads event/course markdown from src/content/events and sorts by date.
export interface EventItem {
  title: string;
  date: Date;
  kind: string;
  summary: string;
}

const modules = import.meta.glob("./content/events/*.md", { eager: true });

export const events: EventItem[] = Object.values(modules)
  .map((m: any) => ({
    title: m.frontmatter.title as string,
    date: new Date(m.frontmatter.date),
    kind: m.frontmatter.kind as string,
    summary: m.frontmatter.summary as string,
  }))
  .sort((a, b) => a.date.getTime() - b.date.getTime());

export function upcoming(limit?: number): EventItem[] {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const list = events.filter((e) => e.date >= now);
  return typeof limit === "number" ? list.slice(0, limit) : list;
}

export const fmtDay = (d: Date) => String(d.getDate());
export const fmtMonth = (d: Date) => d.toLocaleDateString("en-GB", { month: "short" });
export const fmtYear = (d: Date) => String(d.getFullYear());
export const fmtFull = (d: Date) =>
  d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
