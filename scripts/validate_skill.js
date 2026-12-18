#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const SKILL_SPEC = {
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

function buildTemplate() {
  const tpl = {};
  for (const item of SKILL_SPEC.inputsRequired) {
    tpl[item.field] = "";
  }
  return tpl;
}

function validateInput(payload) {
  const present = [];
  const missing = [];
  for (const item of SKILL_SPEC.inputsRequired) {
    const val = payload[item.field];
    if (val === undefined || val === null || String(val).trim() === "") missing.push(item.field);
    else present.push(item.field);
  }
  const total = SKILL_SPEC.inputsRequired.length;
  const score = total > 0 ? Math.round((present.length / total) * 1000) / 10 : 100;
  return { slug: SKILL_SPEC.slug, ready: missing.length === 0, readinessPercent: score, presentFields: present, missingFields: missing };
}

function main() {
  const args = process.argv.slice(2);
  const tplIdx = args.indexOf("--template");
  if (tplIdx !== -1 && args[tplIdx + 1]) {
    const target = path.resolve(args[tplIdx + 1]);
    fs.writeFileSync(target, JSON.stringify(buildTemplate(), null, 2) + "\n", "utf8");
    console.log("Created template:", target);
    return;
  }
  const valIdx = args.indexOf("--validate");
  if (valIdx !== -1 && args[valIdx + 1]) {
    const result = validateInput(JSON.parse(fs.readFileSync(path.resolve(args[valIdx + 1]), "utf8")));
    console.log(JSON.stringify(result, null, 2));
    if (!result.ready) process.exitCode = 2;
    return;
  }
  if (args.includes("--checklist")) {
    SKILL_SPEC.checklist.forEach((item, i) => console.log(`${i + 1}. [ ] ${item}`));
    return;
  }
  console.log(JSON.stringify({
    id: SKILL_SPEC.id,
    slug: SKILL_SPEC.slug,
    title: SKILL_SPEC.title,
    category: SKILL_SPEC.category,
    requiredFields: SKILL_SPEC.inputsRequired.map((x) => x.field),
  }, null, 2));
}

if (require.main === module) {
  main();
}

module.exports = { SKILL_SPEC, buildTemplate, validateInput };
