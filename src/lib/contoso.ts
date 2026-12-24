// What scripts/export-contoso.mjs read from the sample estate. Every figure and name
// on the homepage comes through here.
import contoso from "../generated/contoso.json";
import story from "../data/story.json";

export { contoso, story };

const written = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  return (iso: string) => format.format(new Date(iso));
};
export const longDate = written({ day: "numeric", month: "long", year: "numeric" });
export const dayMonth = written({ day: "numeric", month: "long" });
export const shortDate = written({ day: "numeric", month: "short" });
export const month = written({ month: "long" });

const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** Small numbers read better as words. */
export const inWords = (n: number) => words[n] ?? String(n);
export const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
export const count = (n: number, one: string, many = one + "s") =>
  `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** The regions in use, busiest first. */
export const places = contoso.regions.map((region) => ({
  ...region,
  words: `${capital(count(region.connected, "resource"))} here ${region.connected === 1 ? "is" : "are"} connected to something. Each line is a link that azdocs found. Select a resource to see its own.`,
}));
export type Place = (typeof places)[number];

export const examples = story.examples.map((words, i) => ({
  ...words,
  ...contoso.examples[i],
  severity: capital(contoso.examples[i].severity),
}));

export const newest = contoso.snapshots.at(-1)!;
export const previous = contoso.snapshots.at(-2)!;
export const oldest = contoso.snapshots[0];
