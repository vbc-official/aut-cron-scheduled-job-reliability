import fs from "node:fs";
import path from "node:path";

export interface SkillInputSpec {
  field: string;
  detail: string;
}

export interface WorkflowStepSpec {
  stepTitle: string;
  actions: string[];
}

export interface SkillSpecification {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  language: string;
  inputsRequired: SkillInputSpec[];
  workflowSteps: WorkflowStepSpec[];
  rules: string[];
  pitfalls: string[];
  checklist: string[];
}

export interface ValidationSummary {
  slug: string;
  ready: boolean;
  readinessPercent: number;
  presentFields: string[];
  missingFields: string[];
}

export const SKILL_SPEC: SkillSpecification = {
  "id": "230",
  "slug": "aut-cron-scheduled-job-reliability",
  "title": "Cron Job Locking, Dead-Man's Switch Alerts, and Overlap Prevention",
  "description": "Hardens Linux cron jobs and systemd timers with flock mutual exclusion, explicit PATH/environment isolation, log rotation, and dead-man's switch heartbeat monitoring.",
  "category": "Workflow Automation & Scripting",
  "language": "en",
  "nd30Compliant": false,
  "inputsRequired": [
    {
      "field": "Job Command & Frequency",
      "detail": "Exact script or binary path, cron schedule expression, and expected normal runtime."
    },
    {
      "field": "Scheduler Type",
      "detail": "Classic `crontab` / `/etc/cron.d/` or `systemd` `.service` + `.timer` unit pair."
    },
    {
      "field": "Overlap & Timeout Policy",
      "detail": "Maximum allowed runtime before `timeout` kills the job and whether overlapping triggers should skip or queue."
    },
    {
      "field": "Heartbeat & Alerting Endpoint",
      "detail": "Healthchecks.io/Uptime/Slack webhook URL and grace period before alerting on a missed run."
    }
  ],
  "workflowSteps": [
    {
      "stepTitle": "Isolate Environment and Wrapper Script",
      "actions": [
        "Move complex one-liners out of crontab into a dedicated executable wrapper script with `set -euo pipefail`.",
        "Define `SHELL=/bin/bash`, explicit `PATH`, and load secrets from a `0600` env file inside the wrapper."
      ]
    },
    {
      "stepTitle": "Add Flock Locking and Timeout Guard",
      "actions": [
        "Wrap execution with `flock -n /var/lock/<job>.lock` (or user-writable `/run/lock/<job>.lock`) so overlapping runs exit immediately.",
        "Prefix the inner command with `timeout --kill-after=30s <max_duration>` to prevent zombie hangs."
      ]
    },
    {
      "stepTitle": "Wire Dead-Man's Switch Pings",
      "actions": [
        "Optionally send a `/start` ping when the lock is acquired to measure job duration.",
        "Send a success ping (`curl -fsS -m 10 --retry 3 <ping_url>`) only on exit code `0`, and a `/fail` ping with exit status on non-zero exit."
      ]
    },
    {
      "stepTitle": "Configure Logging and Logrotate",
      "actions": [
        "Redirect stdout/stderr to a timestamped log file or `logger -t <job>` for syslog/journald capture.",
        "Add an `/etc/logrotate.d/<job>` rule with `rotate`, `compress`, and `missingok` if writing local log files."
      ]
    },
    {
      "stepTitle": "Verify Under Cron Environment",
      "actions": [
        "Test the wrapper in a stripped environment (`env -i HOME=... PATH=/usr/bin:/bin /path/to/wrapper.sh`).",
        "Simulate a lock conflict by holding `flock` in one terminal and confirming the second invocation exits cleanly without running."
      ]
    }
  ],
  "rules": [
    "Cron percent pitfall: unescaped `%` in crontab is treated as a newline by `crond`; escape as `\\%` or keep dates inside the wrapper script.",
    "Lockfile placement: use `/var/lock/` for root jobs or `${XDG_RUNTIME_DIR:-/tmp}/<job>.lock` for unprivileged user jobs.",
    "Heartbeat grace: set dead-man's switch period = `schedule_interval` and grace = `max_expected_runtime + 2m`.",
    "Systemd alternative: `OnCalendar=...` + `Persistent=true` + `RandomizedDelaySec=30` avoids thundering-herd spikes."
  ],
  "pitfalls": [
    "Putting `> /var/log/job.log 2>&1` without logrotate, eventually filling the root disk.",
    "Forgetting that `flock` on a deleted lockfile does not block a second process; never `rm` the lockfile inside the job.",
    "Relying on `MAILTO` on servers with no configured local MTA, causing all cron error emails to vanish."
  ],
  "checklist": [
    "Hardened wrapper script or `systemd` unit/timer with `flock -n` and `timeout`.",
    "Verified execution under minimal `env -i` cron environment.",
    "Dead-man's switch `/start`, success, and `/fail` pings configured and tested.",
    "Log rotation or journald retention verified."
  ]
};

export function createInputTemplate(): Record<string, string> {
  const template: Record<string, string> = {};
  for (const item of SKILL_SPEC.inputsRequired) {
    template[item.field] = "";
  }
  return template;
}

export function validateSkillInput(payload: Record<string, unknown>): ValidationSummary {
  const presentFields: string[] = [];
  const missingFields: string[] = [];
  for (const item of SKILL_SPEC.inputsRequired) {
    const raw = payload[item.field];
    const hasValue = raw !== undefined && raw !== null && String(raw).trim().length > 0;
    if (hasValue) presentFields.push(item.field);
    else missingFields.push(item.field);
  }
  const total = SKILL_SPEC.inputsRequired.length;
  const readinessPercent = total > 0 ? Math.round((presentFields.length / total) * 1000) / 10 : 100;
  return { slug: SKILL_SPEC.slug, ready: missingFields.length === 0, readinessPercent, presentFields, missingFields };
}

function runCli(): void {
  const args = process.argv.slice(2);
  if (args.includes("--checklist")) {
    console.log(SKILL_SPEC.checklist.map((item, idx) => `${idx + 1}. [ ] ${item}`).join("\n"));
    return;
  }
  const tplIdx = args.indexOf("--template");
  if (tplIdx !== -1 && args[tplIdx + 1]) {
    const outPath = path.resolve(args[tplIdx + 1]);
    fs.writeFileSync(outPath, JSON.stringify(createInputTemplate(), null, 2) + "\n", "utf8");
    console.log("Wrote template:", outPath);
    return;
  }
  const valIdx = args.indexOf("--validate");
  if (valIdx !== -1 && args[valIdx + 1]) {
    const parsed = JSON.parse(fs.readFileSync(path.resolve(args[valIdx + 1]), "utf8")) as Record<string, unknown>;
    const result = validateSkillInput(parsed);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ready) process.exitCode = 2;
    return;
  }
  console.log(JSON.stringify({
    id: SKILL_SPEC.id,
    slug: SKILL_SPEC.slug,
    title: SKILL_SPEC.title,
    category: SKILL_SPEC.category,
    inputs: SKILL_SPEC.inputsRequired.map((x) => x.field),
  }, null, 2));
}

if (process.argv[1] && process.argv[1].endsWith("skill_runner.ts")) {
  runCli();
}
