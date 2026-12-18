# Cron Job Locking, Dead-Man's Switch Alerts, and Overlap Prevention (Khóa tiến trình Cron Job, cảnh báo Dead-Man's Switch và chống chạy chồng lấn)

> **Category / Danh mục:** Workflow Automation & Scripting | **Repository:** `vbc-official/aut-cron-scheduled-job-reliability` | **License:** MIT

- **EN:** Hardens Linux cron jobs and systemd timers with flock mutual exclusion, explicit PATH/environment isolation, log rotation, and dead-man's switch heartbeat monitoring.
- **VI:** **Khóa tiến trình Cron Job, cảnh báo Dead-Man's Switch và chống chạy chồng lấn** - Gia cố Linux cron job và systemd timer bằng khóa độc quyền flock, cô lập biến môi trường PATH, xoay vòng log và giám sát nhịp tim dead-man's switch.

---

## 1. Overview & Core Capabilities / Tổng quan & Chức năng

This bilingual SEO skill equips AI agents and practitioners with a complete, repeatable execution workflow for **Cron Job Locking, Dead-Man's Switch Alerts, and Overlap Prevention** (**Khóa tiến trình Cron Job, cảnh báo Dead-Man's Switch và chống chạy chồng lấn**):
1. **Input Schema Enforcement / Kiểm tra đầu vào:** Validates 4 required input fields before execution begins.
2. **Structured 5-Step Workflow / Quy trình 5 bước chuẩn:** Guides execution from discovery and standards checks through final deliverable generation.
3. **Guardrails & Quality Gate / Kiểm soát chất lượng:** Enforces domain rules, highlights common failure modes, and provides a 4-item verification checklist.

## 2. When to Use & Sample Prompts / Khi nào sử dụng & Câu lệnh mẫu

- Preventing long-running cron jobs from overlapping and exhausting CPU, memory, or database connections.
- Debugging cron jobs that work interactively in SSH but fail silently under `crond` due to minimal `PATH` or missing env vars.
- Adding dead-man's switch monitoring (Healthchecks.io, Better Stack, or custom ping) so silent non-runs trigger alerts.
- Migrating fragile crontab entries to `systemd` timers with resource limits and journald logging.

**Sample Prompts (EN / VI):**
- *"Use `aut-cron-scheduled-job-reliability` to execute Cron Job Locking, Dead-Man's Switch Alerts, and Overlap Prevention for my current project."*
- *"Áp dụng skill `aut-cron-scheduled-job-reliability` (Khóa tiến trình Cron Job, cảnh báo Dead-Man's Switch và chống chạy chồng lấn) cho dự án hiện tại và xuất checklist nghiệm thu."*
- *"Generate the required input template and verification checklist for Cron Job Locking, Dead-Man's Switch Alerts, and Overlap Prevention."*

## 3. Core Principles & Standards / Nguyên tắc & Tiêu chuẩn

- Never allow concurrent instances of a periodic job unless explicitly designed for reentrancy; wrap every command with `flock -n`.
- Assume cron starts with a bare environment (`PATH=/usr/bin:/bin`, no `.bashrc`); set `PATH`, `SHELL`, and env files explicitly.
- Monitor absence of success, not just failure: ping a dead-man's switch URL only after the command exits `0`.
- Bound execution time with `timeout` so a hung network call cannot hold a lock indefinitely.

## 4. Required Inputs / Dữ liệu đầu vào

| Input Field | Requirement & Format |
| :--- | :--- |
| **Job Command & Frequency** | Exact script or binary path, cron schedule expression, and expected normal runtime. |
| **Scheduler Type** | Classic `crontab` / `/etc/cron.d/` or `systemd` `.service` + `.timer` unit pair. |
| **Overlap & Timeout Policy** | Maximum allowed runtime before `timeout` kills the job and whether overlapping triggers should skip or queue. |
| **Heartbeat & Alerting Endpoint** | Healthchecks.io/Uptime/Slack webhook URL and grace period before alerting on a missed run. |

**Sample JSON Payload (`input.json`):**
```json
{
  "Job Command & Frequency": "<Exact script or binary path, cron schedule expre>",
  "Scheduler Type": "<Classic `crontab` / `/etc/cron.d/` or `systemd` >",
  "Overlap & Timeout Policy": "<Maximum allowed runtime before `timeout` kills t>",
  "Heartbeat & Alerting Endpoint": "<Healthchecks.io/Uptime/Slack webhook URL and gra>"
}
```

## 5. Step-by-Step Workflow / Quy trình thực hiện từng bước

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

## 6. Rules, Formulas & Guardrails / Quy tắc & Định mức kiểm soát

- Cron percent pitfall: unescaped `%` in crontab is treated as a newline by `crond`; escape as `\%` or keep dates inside the wrapper script.
- Lockfile placement: use `/var/lock/` for root jobs or `${XDG_RUNTIME_DIR:-/tmp}/<job>.lock` for unprivileged user jobs.
- Heartbeat grace: set dead-man's switch period = `schedule_interval` and grace = `max_expected_runtime + 2m`.
- Systemd alternative: `OnCalendar=...` + `Persistent=true` + `RandomizedDelaySec=30` avoids thundering-herd spikes.

## 7. Common Pitfalls & Verification Checklist / Lỗi thường gặp & Checklist nghiệm thu

### Common Pitfalls to Avoid
- [!] Putting `> /var/log/job.log 2>&1` without logrotate, eventually filling the root disk.
- [!] Forgetting that `flock` on a deleted lockfile does not block a second process; never `rm` the lockfile inside the job.
- [!] Relying on `MAILTO` on servers with no configured local MTA, causing all cron error emails to vanish.

### Verification Checklist
- [ ] Hardened wrapper script or `systemd` unit/timer with `flock -n` and `timeout`.
- [ ] Verified execution under minimal `env -i` cron environment.
- [ ] Dead-man's switch `/start`, success, and `/fail` pings configured and tested.
- [ ] Log rotation or journald retention verified.

## 8. Installation & Repository Layout / Hướng dẫn Cài đặt & Cấu trúc Kho

### Quick Install / Cài đặt nhanh
```bash
git clone https://github.com/vbc-official/aut-cron-scheduled-job-reliability.git
```

- **Antigravity Plugin:** Copy this repository into `%USERPROFILE%\.gemini\config\plugins\aut-cron-scheduled-job-reliability` (Windows) or `~/.gemini/config/plugins/aut-cron-scheduled-job-reliability` (macOS/Linux).
- **Standalone Skill (Antigravity / Claude Code / Codex / Cursor / Gemini CLI):** Copy `skills/aut-cron-scheduled-job-reliability/` into `.agents/skills/aut-cron-scheduled-job-reliability` or `.claude/skills/aut-cron-scheduled-job-reliability`.

### Repository Layout / Cấu trúc tệp
```text
aut-cron-scheduled-job-reliability/
├── SKILL.md                              # Bilingual EN/VI agent instruction specification
├── skills/aut-cron-scheduled-job-reliability/SKILL.md         # Plugin-compatible skill path
├── plugin.json                           # Antigravity plugin manifest
├── README.md                             # Bilingual EN/VI user & SEO guide
└── assets/icon.svg
```

## License / Giấy phép

MIT License - Copyright (c) 2026 Vietnam Enterprise Community Development Co., Ltd. (VBC).
