// AC-9: how good and how dear one check is, on a private test set outside this repo.
//   node lektier-api/measure.mjs <folder> [model ...]        (see README; needs ANTHROPIC_API_KEY)
// It prints numbers and file names only, never a text.
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { askClaude, locate, EFFORT } from "./lambda/check.mjs";
import { countWords } from "./lambda/index.mjs";

const PRICE = { "claude-opus-5-6": [4, 20], "claude-sonnet-5-6": [2, 10], "claude-haiku-5-5": [0.1, 0.5] };   // dollars per million tokens, in and out

const [dirArg, ...asked] = process.argv.slice(2);
if (!dirArg) { console.error("usage: node lektier-api/measure.mjs <folder> [model ...]"); process.exit(1); }
const dir = realpathSync(resolve(dirArg)), repo = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
if ((dir + sep).startsWith(repo + sep)) { console.error("The test set holds real texts: keep it outside the repo."); process.exit(1); }
const set = readdirSync(dir).filter(f => f.endsWith(".json") && !f.startsWith("package")).map(name => {
  const x = JSON.parse(readFileSync(join(dir, name), "utf8"));
  const teacher = locate(x.text, x.marks);
  if (teacher.length !== x.marks.length) console.error(`${name}: ${x.marks.length - teacher.length} of the teacher's marks are not in the text word for word`);
  return { name, text: x.text, teacher };
});
if (!set.length) { console.error("No *.json in that folder."); process.exit(1); }

const sdk = createRequire(join(dir, "x.js")).resolve("@anthropic-ai/sdk");
const Anthropic = (await import(pathToFileURL(sdk).href)).default;
const client = new Anthropic();
const overlaps = (a, b) => a.type === b.type && a.start < b.end && b.start < a.end;

for (const model of asked.length ? asked : Object.keys(PRICE)) {
  const per = Array.from({ length: 10 }, () => ({ found: 0, missed: 0, false: 0 }));
  let cost = 0, checks = 0, failed = 0, words = 0, slowest = 0;
  for (const { name, text, teacher } of set) {
    const t0 = Date.now();
    let answer;
    try { answer = await askClaude(client, text, { model, effort: EFFORT }); }
    catch (e) { failed++; console.error(`${model} ${name}: ${e.kind} ${e.reason}`); continue; }
    slowest = Math.max(slowest, (Date.now() - t0) / 1000);
    const [pin, pout] = PRICE[model] || [0, 0];
    cost += (answer.usage.input_tokens * pin + answer.usage.output_tokens * pout) / 1e6;
    checks++; words += countWords(text);
    const places = locate(text, answer.marks);
    for (const m of teacher) per[m.type][places.some(p => overlaps(p, m)) ? "found" : "missed"]++;
    for (const p of places) if (!teacher.some(m => overlaps(p, m))) per[p.type].false++;
  }
  const sum = k => per.reduce((n, x) => n + x[k], 0), marks = sum("found") + sum("missed");
  console.log(`\n${model} (effort ${EFFORT}): ${checks} texts, ${words} words${failed ? `, ${failed} FAILED` : ""}`);
  console.log("type  found  missed  false alarms");
  for (let t = 1; t <= 9; t++) console.log(`${String(t).padEnd(6)}${String(per[t].found).padEnd(7)}${String(per[t].missed).padEnd(8)}${per[t].false}`);
  console.log(`found ${marks ? Math.round(100 * sum("found") / marks) : 0} % of ${marks} marks, ${words ? (100 * sum("false") / words).toFixed(1) : 0} false alarms per 100 words`);
  console.log(`one check: ${checks ? (100 * cost / checks).toFixed(2) : "?"} cents, slowest ${slowest.toFixed(0)} s`);
}
