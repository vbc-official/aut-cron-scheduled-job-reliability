#!/usr/bin/env bash
set -euo pipefail

SKILL_ID="230"
SKILL_SLUG="aut-cron-scheduled-job-reliability"
REPO_URL="https://github.com/vbc-official/aut-cron-scheduled-job-reliability.git"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

show_help() {
  cat <<EOF
Usage: bash scripts/quickstart.sh [--info | --inputs | --checklist | --template FILE | --validate FILE | --install DIR]
Skill: [${SKILL_ID}] ${SKILL_SLUG}
EOF
}

show_info() {
  printf 'Skill ID: %s\n' "${SKILL_ID}"
  printf 'Slug:     %s\n' "${SKILL_SLUG}"
  printf 'Repo:     %s\n' "${REPO_URL}"
}

show_inputs() {
  printf 'Required inputs for %s:\n' "${SKILL_SLUG}"
  printf '  - %s: %s\n' "Job Command & Frequency" "Exact script or binary path, cron schedule expression, and expected normal runtime."
  printf '  - %s: %s\n' "Scheduler Type" "Classic `crontab` / `/etc/cron.d/` or `systemd` `.service` + `.timer` unit pair."
  printf '  - %s: %s\n' "Overlap & Timeout Policy" "Maximum allowed runtime before `timeout` kills the job and whether overlapping triggers should skip or queue."
  printf '  - %s: %s\n' "Heartbeat & Alerting Endpoint" "Healthchecks.io/Uptime/Slack webhook URL and grace period before alerting on a missed run."
}

show_checklist() {
  printf 'Verification checklist for %s:\n' "${SKILL_SLUG}"
  printf '%s\n' "1. [ ] Hardened wrapper script or `systemd` unit/timer with `flock -n` and `timeout`."
  printf '%s\n' "2. [ ] Verified execution under minimal `env -i` cron environment."
  printf '%s\n' "3. [ ] Dead-man's switch `/start`, success, and `/fail` pings configured and tested."
  printf '%s\n' "4. [ ] Log rotation or journald retention verified."
}

MODE="${1:---info}"
case "${MODE}" in
  --help|-h) show_help ;;
  --info) show_info ;;
  --inputs) show_inputs ;;
  --checklist) show_checklist ;;
  --template)
    OUT_FILE="${2:-input-template.json}"
    if command -v python >/dev/null 2>&1; then python "${SCRIPT_DIR}/run_skill.py" --template "${OUT_FILE}"; else node "${SCRIPT_DIR}/validate_skill.js" --template "${OUT_FILE}"; fi
    ;;
  --validate)
    IN_FILE="${2:?Missing input JSON file path}"
    if command -v python >/dev/null 2>&1; then python "${SCRIPT_DIR}/run_skill.py" --validate "${IN_FILE}"; else node "${SCRIPT_DIR}/validate_skill.js" --validate "${IN_FILE}"; fi
    ;;
  --install)
    TARGET_DIR="${2:-.agents/skills/${SKILL_SLUG}}"
    git clone "${REPO_URL}" "${TARGET_DIR}"
    ;;
  *)
    show_help
    exit 1
    ;;
esac
