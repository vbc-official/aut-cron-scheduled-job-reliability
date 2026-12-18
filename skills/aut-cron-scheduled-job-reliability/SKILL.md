---
name: aut-cron-scheduled-job-reliability
description: >-
  Use when: Preventing long-running cron jobs from overlapping and exhausting CPU, memory, or database connections. Hardens Linux cron jobs and systemd timers with flock mutual exclusion, explicit PATH/environment isolation, log rotation, and dead-man's switch heartbeat monitoring. Produces: Hardened wrapper script or `systemd` unit/timer with `flock -n` and `timeout`. | Kích hoạt khi cần: Khóa tiến trình Cron Job, cảnh báo Dead-Man's Switch và chống chạy chồng lấn - Gia cố Linux cron job và systemd timer bằng khóa độc quyền flock, cô lập biến môi trường PATH, xoay vòng log và giám sát nhịp tim dead-man's switch..
---

# Cron Job Locking, Dead-Man's Switch Alerts, and Overlap Prevention (Khóa tiến trình Cron Job, cảnh báo Dead-Man's Switch và chống chạy chồng lấn)

> **Language Rule / Quy tắc ngôn ngữ:** Respond in the user's language (English or Vietnamese) or bilingually when requested.
> **Category / Danh mục:** Workflow Automation & Scripting | **Repository:** `vbc-official/aut-cron-scheduled-job-reliability`
> **VI Summary:** Gia cố Linux cron job và systemd timer bằng khóa độc quyền flock, cô lập biến môi trường PATH, xoay vòng log và giám sát nhịp tim dead-man's switch.

## 1. When to Use / Khi nào kích hoạt
- Preventing long-running cron jobs from overlapping and exhausting CPU, memory, or database connections.
- Debugging cron jobs that work interactively in SSH but fail silently under `crond` due to minimal `PATH` or missing env vars.
- Adding dead-man's switch monitoring (Healthchecks.io, Better Stack, or custom ping) so silent non-runs trigger alerts.
- Migrating fragile crontab entries to `systemd` timers with resource limits and journald logging.

## 2. Core Principles & Standards / Nguyên tắc & Tiêu chuẩn
- Never allow concurrent instances of a periodic job unless explicitly designed for reentrancy; wrap every command with `flock -n`.
- Assume cron starts with a bare environment (`PATH=/usr/bin:/bin`, no `.bashrc`); set `PATH`, `SHELL`, and env files explicitly.
- Monitor absence of success, not just failure: ping a dead-man's switch URL only after the command exits `0`.
- Bound execution time with `timeout` so a hung network call cannot hold a lock indefinitely.

## 3. Required Inputs / Dữ liệu đầu vào
| Input Field | Requirement & Format |
| :--- | :--- |
| **Job Command & Frequency** | Exact script or binary path, cron schedule expression, and expected normal runtime. |
| **Scheduler Type** | Classic `crontab` / `/etc/cron.d/` or `systemd` `.service` + `.timer` unit pair. |
| **Overlap & Timeout Policy** | Maximum allowed runtime before `timeout` kills the job and whether overlapping triggers should skip or queue. |
| **Heartbeat & Alerting Endpoint** | Healthchecks.io/Uptime/Slack webhook URL and grace period before alerting on a missed run. |

## 4. Step-by-Step Workflow / Quy trình thực hiện
### Step 1: Isolate Environment and Wrapper Script
  - Move complex one-liners out of crontab into a dedicated executable wrapper script with `set -euo pipefail`.
  - Define `SHELL=/bin/bash`, explicit `PATH`, and load secrets from a `0600` env file inside the wrapper.

### Step 2: Add Flock Locking and Timeout Guard
  - Wrap execution with `flock -n /var/lock/<job>.lock` (or user-writable `/run/lock/<job>.lock`) so overlapping runs exit immediately.
  - Prefix the inner command with `timeout --kill-after=30s <max_duration>` to prevent zombie hangs.

### Step 3: Wire Dead-Man's Switch Pings
  - Optionally send a `/start` ping when the lock is acquired to measure job duration.
  - Send a success ping (`curl -fsS -m 10 --retry 3 <ping_url>`) only on exit code `0`, and a `/fail` ping with exit status on non-zero exit.

### Step 4: Configure Logging and Logrotate
  - Redirect stdout/stderr to a timestamped log file or `logger -t <job>` for syslog/journald capture.
  - Add an `/etc/logrotate.d/<job>` rule with `rotate`, `compress`, and `missingok` if writing local log files.

### Step 5: Verify Under Cron Environment
  - Test the wrapper in a stripped environment (`env -i HOME=... PATH=/usr/bin:/bin /path/to/wrapper.sh`).
  - Simulate a lock conflict by holding `flock` in one terminal and confirming the second invocation exits cleanly without running.

## 5. Rules, Formulas & Guardrails / Quy tắc kiểm soát
- Cron percent pitfall: unescaped `%` in crontab is treated as a newline by `crond`; escape as `\%` or keep dates inside the wrapper script.
- Lockfile placement: use `/var/lock/` for root jobs or `${XDG_RUNTIME_DIR:-/tmp}/<job>.lock` for unprivileged user jobs.
- Heartbeat grace: set dead-man's switch period = `schedule_interval` and grace = `max_expected_runtime + 2m`.
- Systemd alternative: `OnCalendar=...` + `Persistent=true` + `RandomizedDelaySec=30` avoids thundering-herd spikes.

## 6. Common Pitfalls & Verification Checklist / Lỗi thường gặp & Checklist nghiệm thu
### Common Pitfalls to Avoid
- [!] Putting `> /var/log/job.log 2>&1` without logrotate, eventually filling the root disk.
- [!] Forgetting that `flock` on a deleted lockfile does not block a second process; never `rm` the lockfile inside the job.
- [!] Relying on `MAILTO` on servers with no configured local MTA, causing all cron error emails to vanish.

### Verification Checklist
- [ ] Hardened wrapper script or `systemd` unit/timer with `flock -n` and `timeout`.
- [ ] Verified execution under minimal `env -i` cron environment.
- [ ] Dead-man's switch `/start`, success, and `/fail` pings configured and tested.
- [ ] Log rotation or journald retention verified.
