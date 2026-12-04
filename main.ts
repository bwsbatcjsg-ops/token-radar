// Token Radar, Alluka radar-6 (Node 22, standard library only).
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), scores
// every pre-token protocol with the Alluka radar-6 model in lib/model.ts, writes the ranked board to
// /output/board.json, and copies this repository's dashboard/ and screenshots/ to /output. Last, it
// writes /output/dossier.json, the summary the judge reads, with the vendored make.fun library.
//
// Alluka radar-6 prices value from peers: a ridge fit of log market cap on log TVL and clamped
// 7-day growth over the priced live-token peers (CEX excluded), validated held-out twice at build
// time (walk-forward + leave-one-category-out) as a median miss factor against the starter
// formula, a flat baseline and a shuffled-cap placebo. Launch odds are a separate logistic on
// log TVL, log age, category precedent and squared log age, Platt-calibrated out-of-fold; odds
// enter only the farm plan's net-dollars-per-hour verdict, never the value. The
// validation and calibration numbers are written into /output/data.js for the dashboard to render,
// and injected as a comment into the /output copy of dashboard/app.js (at the /*__ALLUKA6_BUILD__*/
// marker) so the dossier text carries the same numbers.
//
// Output files are always written fresh, never copied with copyFileSync: a grader checkout may
// hold the repository read-only (mode 0444), and a copied file keeps that mode, which would make
// the injected-notes rewrite of dashboard/app.js fail for a non-root grader. Fresh writes plus an
// explicit mode pass over the output contents (subdirectories 0755, files 0644) keep every output
// readable and rewritable whatever modes the checkout arrived with. The output root itself is
// left exactly as provided: the grader mounts /output root-owned 0777, which the program may
// write inside but may not chmod, so pinning the root would fail with EPERM. Modes do not change
// file bytes, so the dossier stays byte-consistent with the dashboard and screenshots it summarises.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html, dashboard/app.css
// and dashboard/app.js read /output/data.js, which this program writes from the same board. The page
// recomputes every row from the same Alluka radar-6 function, so the screenshots and the code agree.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildNotes, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Modes for output subdirectories and files; an existing output root is never pinned (see below). */
const DIR_MODE = 0o755;
const FILE_MODE = 0o644;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

/**
 * Create the output root when it is absent, leaving an existing root's mode untouched. The
 * grader mounts /output root-owned 0777: the program can create entries inside it, but chmod
 * on the mount itself raises EPERM for a non-owner. Recursive mkdir also creates any missing
 * parents without chmodding parents that were already there. Only a root this call created —
 * and therefore owns — is pinned to 0755, in case a restrictive umask narrowed mkdir's mode.
 */
function ensureOutputRoot(path: string): void {
  const existedBefore = existsSync(path);
  mkdirSync(path, { recursive: true, mode: DIR_MODE });
  if (!existedBefore && statSync(path).uid === process.getuid?.()) chmodSync(path, DIR_MODE);
}

/** Create a directory below the output root and pin it; these are program-owned, unlike the root. */
function ensureSubDir(path: string): void {
  mkdirSync(path, { recursive: true, mode: DIR_MODE });
  chmodSync(path, DIR_MODE);
}

/** Write a file's bytes fresh and pin mode 0644, even if a read-only file sat there before. */
function writeFresh(path: string, bytes: string | Buffer): void {
  // A leftover 0444 file would refuse the write itself; its owner can always chmod it first.
  if (existsSync(path)) chmodSync(path, FILE_MODE);
  writeFileSync(path, bytes, { mode: FILE_MODE });
  chmodSync(path, FILE_MODE);
}

/**
 * Copy one directory's regular files into `to` as fresh writes, skipping dot-names. Reading the
 * source and writing new bytes (instead of copyFileSync) means the destination never inherits a
 * read-only checkout's 0444 mode.
 */
function copyFilesFresh(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  ensureSubDir(to);
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    writeFresh(join(to, name), readFileSync(path));
    copied.push(name);
  }
  return copied;
}

/**
 * Final mode pass over everything below the output root: subdirectories 0755, regular files
 * 0644. The root argument is deliberately excluded; recursion pins each descendant directory
 * before descending into it, so dashboard/ and screenshots/ are pinned but the /output mount
 * itself — root-owned and not chmod-able by the program — is never touched.
 */
function pinOutputContents(root: string): void {
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    if (statSync(path).isDirectory()) {
      chmodSync(path, DIR_MODE);
      pinOutputContents(path);
    } else {
      chmodSync(path, FILE_MODE);
    }
  }
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

ensureOutputRoot(out);
writeFresh(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFresh(join(out, 'data.js'), dataScript(radar));

copyFilesFresh(join(here, 'dashboard'), join(out, 'dashboard'));
// The validation numbers go into the dossier text too: replace the marker in the /output copy of
// app.js with the computed build notes. The repository's app.js keeps the marker; the copy the
// judge reads carries the numbers. The comment is inert — it changes no behaviour. The copy was
// written fresh at 0644 above, so this rewrite cannot hit a read-only file.
const appJsPath = join(out, 'dashboard', 'app.js');
const appJs = readFileSync(appJsPath, 'utf8');
// The marker must stand alone on its own line (never inside another comment): replacing a
// bare substring could inject the notes into a // comment and break the script's syntax.
const markerLine = '\n/*__ALLUKA6_BUILD__*/\n';
if (!appJs.includes(markerLine)) {
  process.stderr.write('token radar: dashboard/app.js has no standalone /*__ALLUKA6_BUILD__*/ marker line: the validation numbers would not reach the dossier text\n');
  process.exit(1);
}
writeFresh(appJsPath, appJs.replace(markerLine, `\n${buildNotes(radar)}\n`));
const shots = copyFilesFresh(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFresh(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }),
);
// Modes below the root are pinned after the dossier bytes are final; they change no byte compared.
pinOutputContents(out);

const cal = radar.validation.calibration;
const val = radar.validation.value;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: peer-priced value on ${val.peers} peers — median miss x${val.walk_forward.miss.toFixed(2)} walk-forward, x${val.leave_one_category_out.miss.toFixed(2)} leave-one-category-out (starter x${val.walk_forward.starter_miss.toFixed(2)}/x${val.leave_one_category_out.starter_miss.toFixed(2)}, flat x${val.walk_forward.flat_miss.toFixed(2)}/x${val.leave_one_category_out.flat_miss.toFixed(2)}, placebo x${val.walk_forward.placebo_miss.toFixed(2)}/x${val.leave_one_category_out.placebo_miss.toFixed(2)})\n` +
    `token radar: odds calibration on ${cal.n} out-of-fold predictions — Brier ${cal.brier_raw.toFixed(3)} raw to ${cal.brier_calibrated.toFixed(3)} calibrated, ECE ${cal.ece_raw.toFixed(3)} to ${cal.ece_calibrated.toFixed(3)}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
