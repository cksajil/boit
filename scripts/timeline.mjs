// Regenerates the build timeline and phase-progress table in README.md from git history.
// Usage: node scripts/timeline.mjs   (or: pnpm timeline)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const README = path.join(root, "README.md");
const START = "<!-- progress:start -->";
const END = "<!-- progress:end -->";

// Planned minutes per phase, from the 60-minute session brief.
const PHASES = [
  { id: "P1", name: "Scaffold workspace, shared schemas, DB", planned: 10, match: /^feat\(scaffold\)/ },
  { id: "P2", name: "Upload API, validation, extractors, chunking", planned: 15, match: /^feat\(api\)/ },
  { id: "P3", name: "Two-stage analysis, mock + real providers", planned: 15, match: /^feat\(analysis\)/ },
  { id: "P4", name: "React UI with provenance and copy", planned: 12, match: /^feat\(web\)/ },
  { id: "P5", name: "Tests, samples, README", planned: 8, match: /^test\(api\)/ },
  { id: "Demo", name: "Narrated demo video (extra)", planned: null, match: /^docs\(demo\)/ },
];

const raw = execFileSync("git", ["log", "--reverse", "--date=iso-strict", "--format=%h%x09%ad%x09%s"], {
  cwd: root,
  encoding: "utf8",
});
const commits = raw
  .trim()
  .split("\n")
  .map((line) => {
    const [hash, date, subject] = line.split("\t");
    return { hash, when: new Date(date), subject };
  });

const pad = (n) => String(n).padStart(2, "0");
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const start = commits[0]?.when ?? new Date();
const minutesSince = (d) => Math.round((d.getTime() - start.getTime()) / 60000);

const timeline = [
  "```mermaid",
  "timeline",
  "    title Build timeline on main - local time",
  ...commits.map((c) => {
    const phase = PHASES.find((p) => p.match.test(c.subject));
    // Mermaid timeline events cannot contain : ( ) or # - keep labels plain text.
    const clean = (t) => t.replace(/[:()#;]/g, " ").replace(/\s+/g, " ").trim();
    const label = phase ? `${phase.id} - ${phase.name}` : clean(c.subject);
    // Mermaid timeline periods cannot contain colons, so use 12.27 rather than 12:27.
    return `    ${hhmm(c.when).replace(":", ".")} : ${clean(label)}`;
  }),
  "```",
].join("\n");

const rows = [];
let prev = null;
for (const phase of PHASES) {
  const c = commits.find((x) => phase.match.test(x.subject));
  if (!c) {
    rows.push(`| ${phase.id} | ${phase.name} | ${phase.planned ?? "—"} | not started | — | — |`);
    continue;
  }
  const since = prev ? Math.round((c.when - prev) / 60000) : minutesSince(c.when);
  rows.push(
    `| ${phase.id} | ${phase.name} | ${phase.planned ?? "—"} | ${c.hash} ${hhmm(c.when)} | ${minutesSince(c.when)} | ${since} |`,
  );
  prev = c.when;
}

const last = commits[commits.length - 1];
const section = [
  START,
  "",
  "### Build timeline",
  "",
  timeline,
  "",
  "### Phase progress (monitored session)",
  "",
  `Session start is taken as the \`Initial commit\` at ${hhmm(start)}. The brief allotted 60 minutes in total. Planned minutes come from the brief. Elapsed minutes are measured from the session start to each phase's commit. Last commit: \`${last.hash}\` at ${hhmm(last.when)}.`,
  "",
  "| Phase | Scope | Planned (min) | Commit | Elapsed (min) | Took (min) |",
  "| --- | --- | --- | --- | --- | --- |",
  ...rows,
  "",
  `Planned total for P1–P5: ${PHASES.filter((p) => p.planned).reduce((s, p) => s + p.planned, 0)} min.`,
  "",
  "Regenerate with `pnpm timeline` after each commit.",
  "",
  END,
].join("\n");

const readme = fs.readFileSync(README, "utf8");
const block = new RegExp(`${START}[\\s\\S]*?${END}`);
if (!block.test(readme)) {
  throw new Error(`README.md is missing the ${START} / ${END} markers.`);
}
fs.writeFileSync(README, readme.replace(block, section));
console.log(`Updated README.md with ${commits.length} commits.`);
