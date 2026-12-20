import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cpus, release } from "node:os";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { auditPublishedSchedules } from "../src/lib/generator/timetableGeneration/__eval__/attendanceOracle.js";

const help = `Usage: npm run bench:timetable -- [options]

  --list             List available workloads
  --case ID          Run only this workload (repeat to select several)
  --warmup N         Warm-up runs per workload (default 3)
  --samples N        Measured runs per workload (default 15)
  --out PATH         Save a JSON report
  --baseline PATH    Compare with a previously saved report
  --help             Show this help`;

function integer(value, minimum, name) {
  const number = Number(value);
  if (
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(number) ||
    number < minimum
  ) {
    throw new Error(`--${name} must be an integer of at least ${minimum}`);
  }
  return number;
}

function fingerprint(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function describeResults({ timetables, metrics, signals }) {
  return {
    processed: metrics?.totalCombinationsProcessed ?? null,
    returned: timetables.length,
    valid: timetables.filter(
      ({ courses, hasConflicts }) => courses.length > 0 && !hasConflicts,
    ).length,
    truncated: metrics ? signals.truncation : null,
    overridden: metrics ? signals.overridden : null,
    conflictFallback: metrics ? Boolean(signals.conflict) : null,
    fingerprint: fingerprint(
      timetables.map(({ courses, hasConflicts, conflictKeys }) => ({
        courses: courses.map(
          ({ courseCode, mainComponents, secondaryComponents }) => [
            courseCode,
            mainComponents.map(meetingKey),
            ...["lab", "tutorial", "seminar"].map((type) =>
              meetingKey(secondaryComponents[type]),
            ),
          ],
        ),
        hasConflicts: Boolean(hasConflicts),
        conflictKeys: conflictKeys ? [...conflictKeys].sort() : [],
      })),
    ),
  };
}

function meetingKey(meeting) {
  if (!meeting) return null;
  const { days, time, duration, startDate, endDate } = meeting.schedule;
  return [meeting.id, meeting.type, days, time, duration, startDate, endDate];
}

function runWorkload(workload, prepareScenario, { warmup, samples }) {
  const runner = prepareScenario(workload);
  try {
    for (let index = 0; index < warmup; index++) runner.run();
    const samplesMs = [];
    for (let index = 0; index < samples; index++) {
      const start = performance.now();
      runner.run();
      samplesMs.push(performance.now() - start);
    }
    const sortedMs = samplesMs.toSorted((first, second) => first - second);
    const middle = Math.floor(samples / 2);
    const result = runner.read();
    const results = describeResults(result);
    if (workload.calendar) {
      results.attendanceAudit = auditPublishedSchedules(result.timetables);
    }
    return {
      id: workload.id,
      description: workload.description,
      ...(workload.calendar && { calendar: workload.calendar }),
      inputFingerprint: fingerprint({
        courses: workload.courses,
        pins: workload.pins ?? [],
        blocked: workload.blocked ?? {},
        sort: workload.sort ?? "default",
        preview: workload.preview ?? null,
      }),
      knownSolution: workload.knownSolution ?? null,
      samplesMs,
      medianMs:
        samples % 2
          ? sortedMs[middle]
          : (sortedMs[middle - 1] + sortedMs[middle]) / 2,
      p95Ms: sortedMs[Math.ceil(samples * 0.95) - 1],
      results,
    };
  } finally {
    runner.dispose();
  }
}

function gitMetadata() {
  const git = (...args) =>
    execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    return {
      commit: git("rev-parse", "HEAD"),
      dirty: Boolean(git("status", "--porcelain")),
    };
  } catch {
    return null;
  }
}

function compare(current, baseline) {
  if (
    JSON.stringify(current.environment) !== JSON.stringify(baseline.environment)
  ) {
    console.warn(
      "The baseline used a different machine, OS, or Node version. Timing comparisons may be misleading.",
    );
  }
  if (JSON.stringify(current.settings) !== JSON.stringify(baseline.settings)) {
    console.warn("The baseline used different warm-up or sample counts.");
  }

  return current.workloads.map((workload) => {
    const before = baseline.workloads.find(({ id }) => id === workload.id);
    if (!before) return { id: workload.id, status: "missing-baseline" };
    if (before.inputFingerprint !== workload.inputFingerprint) {
      return { id: workload.id, status: "input-changed" };
    }
    const { processed, ...results } = workload.results;
    const { processed: previousProcessed, ...previousResults } = before.results;
    return {
      id: workload.id,
      status:
        JSON.stringify(results) === JSON.stringify(previousResults)
          ? "same-output"
          : "output-changed",
      baselineMedianMs: before.medianMs,
      medianChangePercent:
        ((workload.medianMs - before.medianMs) / before.medianMs) * 100,
      baselineP95Ms: before.p95Ms,
      p95ChangePercent: ((workload.p95Ms - before.p95Ms) / before.p95Ms) * 100,
      baselineProcessed: previousProcessed,
      processed,
    };
  });
}

function printReport(report) {
  const ms = (value) => value.toFixed(2);
  const percent = (value) =>
    value == null ? "—" : `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
  const rows = report.workloads.map(
    ({ id, medianMs, p95Ms, results, knownSolution }) => {
      const comparison = report.comparison?.find((row) => row.id === id);
      return {
        workload: id,
        "median ms": ms(medianMs),
        "p95 ms": ms(p95Ms),
        candidates: results.processed ?? "—",
        returned: results.returned,
        valid: results.valid,
        notes: [
          results.truncated && "truncated",
          results.overridden && "block override",
          results.conflictFallback && "conflict fallback",
          results.attendanceAudit?.missedConflicts &&
            `${results.attendanceAudit.missedConflicts} schedules with missed clashes`,
          knownSolution && results.valid === 0 && "known solution missed",
        ]
          .filter(Boolean)
          .join(", "),
        ...(comparison && {
          "median change": percent(comparison.medianChangePercent),
          "p95 change": percent(comparison.p95ChangePercent),
          comparison: comparison.status,
        }),
      };
    },
  );
  console.table(rows);
}

async function main() {
  const { values } = parseArgs({
    options: {
      list: { type: "boolean" },
      case: { type: "string", multiple: true },
      warmup: { type: "string", default: "3" },
      samples: { type: "string", default: "15" },
      out: { type: "string" },
      baseline: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  const settings = {
    warmup: integer(values.warmup, 0, "warmup"),
    samples: integer(values.samples, 1, "samples"),
  };
  const baseline = values.baseline
    ? JSON.parse(await readFile(values.baseline, "utf8"))
    : null;
  if (
    baseline &&
    (baseline.schemaVersion !== 1 || !Array.isArray(baseline.workloads))
  ) {
    throw new Error(
      "Unsupported baseline report. Generate one with --out PATH.",
    );
  }

  const server = await createServer({
    appType: "custom",
    define: { "import.meta.env.PROD": false },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { workloads, prepareScenario } = await server.ssrLoadModule(
      "/src/lib/generator/timetableGeneration/__eval__/runScenario.js",
    );
    if (values.list) {
      for (const { id, description } of workloads)
        console.log(`${id}\t${description}`);
      return;
    }
    for (const id of values.case ?? []) {
      if (!workloads.some((workload) => workload.id === id)) {
        throw new Error(
          `Unknown workload "${id}". Use --list to see available workloads.`,
        );
      }
    }
    const selected = workloads.filter(
      ({ id }) => !values.case || values.case.includes(id),
    );
    const report = {
      schemaVersion: 1,
      recordedAt: new Date().toISOString(),
      git: gitMetadata(),
      environment: {
        node: process.version,
        platform: process.platform,
        osRelease: release(),
        arch: process.arch,
        cpu: cpus()[0]?.model ?? "unknown",
        logicalCpus: cpus().length,
      },
      settings,
      workloads: selected.map((workload) =>
        runWorkload(workload, prepareScenario, settings),
      ),
    };
    if (baseline) report.comparison = compare(report, baseline);
    printReport(report);
    if (values.out) {
      const outputPath = resolve(values.out);
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
      console.log(`Saved ${outputPath}`);
    }
  } finally {
    await server.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
