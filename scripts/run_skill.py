#!/usr/bin/env python3
"""Python runner and input validator for aut-cron-scheduled-job-reliability."""

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

SKILL_SPEC: Dict[str, Any] = json.loads(r"""{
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
}""")


def build_template() -> Dict[str, str]:
    """Create starter JSON keyed by every required field."""
    return {item["field"]: "" for item in SKILL_SPEC["inputsRequired"]}


def validate_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate input JSON against required fields."""
    missing: List[str] = []
    present: List[str] = []
    for item in SKILL_SPEC["inputsRequired"]:
        field = item["field"]
        val = payload.get(field)
        if val is None or (isinstance(val, str) and not val.strip()):
            missing.append(field)
        else:
            present.append(field)
    total = len(SKILL_SPEC["inputsRequired"])
    score = round((len(present) / total) * 100, 1) if total else 100.0
    return {
        "skill": SKILL_SPEC["slug"],
        "ready": len(missing) == 0,
        "readinessPercent": score,
        "presentFields": present,
        "missingFields": missing,
    }


def render_runbook(payload: Dict[str, Any]) -> str:
    """Render structured Markdown runbook from supplied inputs."""
    lines = [
        f"# Runbook: [{SKILL_SPEC['id']}] {SKILL_SPEC['title']}",
        f"- Category: {SKILL_SPEC['category']}",
        "",
        "## Provided Inputs",
    ]
    for item in SKILL_SPEC["inputsRequired"]:
        field = item["field"]
        lines.append(f"- **{field}**: {payload.get(field, '<missing>')}")
    lines.append("")
    lines.append("## Workflow Steps")
    for idx, step in enumerate(SKILL_SPEC["workflowSteps"], start=1):
        lines.append(f"{idx}. **{step['stepTitle']}**")
        for act in step["actions"]:
            lines.append(f"   - {act}")
    lines.append("")
    lines.append("## Checklist")
    for chk in SKILL_SPEC["checklist"]:
        lines.append(f"- [ ] {chk}")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=f"Runner for {SKILL_SPEC['slug']}")
    parser.add_argument("--info", action="store_true")
    parser.add_argument("--checklist", action="store_true")
    parser.add_argument("--template", metavar="FILE")
    parser.add_argument("--validate", metavar="FILE")
    parser.add_argument("--runbook", metavar="FILE")
    args = parser.parse_args()

    if args.template:
        out_path = Path(args.template)
        out_path.write_text(json.dumps(build_template(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Wrote starter input template to {out_path}")
        return 0
    if args.validate:
        data = json.loads(Path(args.validate).read_text(encoding="utf-8"))
        report = validate_payload(data)
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return 0 if report["ready"] else 2
    if args.runbook:
        data = json.loads(Path(args.runbook).read_text(encoding="utf-8"))
        print(render_runbook(data))
        return 0
    if args.checklist:
        for idx, chk in enumerate(SKILL_SPEC["checklist"], start=1):
            print(f"{idx}. [ ] {chk}")
        return 0

    print(json.dumps({
        "id": SKILL_SPEC["id"],
        "slug": SKILL_SPEC["slug"],
        "title": SKILL_SPEC["title"],
        "category": SKILL_SPEC["category"],
        "requiredInputCount": len(SKILL_SPEC["inputsRequired"]),
        "workflowStepCount": len(SKILL_SPEC["workflowSteps"]),
    }, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
