<#
.SYNOPSIS
PowerShell runner for standalone skill repository aut-cron-scheduled-job-reliability.
#>
[CmdletBinding()]
param(
    [ValidateSet('Info', 'Checklist', 'Template', 'Validate', 'InstallLocal', 'Playbook')]
    [string]$Mode = 'Info',
    [string]$Path = '',
    [string]$TargetDir = '.agents/skills/aut-cron-scheduled-job-reliability'
)

$ErrorActionPreference = 'Stop'
$SkillId = '230'
$SkillSlug = 'aut-cron-scheduled-job-reliability'
$RepoUrl = 'https://github.com/vbc-official/aut-cron-scheduled-job-reliability.git'

$RequiredInputs = @(
    @{ Field = 'Job Command & Frequency'; Detail = 'Exact script or binary path, cron schedule expression, and expected normal runtime.' },
    @{ Field = 'Scheduler Type'; Detail = 'Classic `crontab` / `/etc/cron.d/` or `systemd` `.service` + `.timer` unit pair.' },
    @{ Field = 'Overlap & Timeout Policy'; Detail = 'Maximum allowed runtime before `timeout` kills the job and whether overlapping triggers should skip or queue.' },
    @{ Field = 'Heartbeat & Alerting Endpoint'; Detail = 'Healthchecks.io/Uptime/Slack webhook URL and grace period before alerting on a missed run.' }
)
$Checklist = @(
    'Hardened wrapper script or `systemd` unit/timer with `flock -n` and `timeout`.',
    'Verified execution under minimal `env -i` cron environment.',
    'Dead-man''s switch `/start`, success, and `/fail` pings configured and tested.',
    'Log rotation or journald retention verified.'
)

$WorkflowSteps = @(
    @{ Step = 'Isolate Environment and Wrapper Script'; Actions = @('Move complex one-liners out of crontab into a dedicated executable wrapper script with `set -euo pipefail`.', 'Define `SHELL=/bin/bash`, explicit `PATH`, and load secrets from a `0600` env file inside the wrapper.') },
    @{ Step = 'Add Flock Locking and Timeout Guard'; Actions = @('Wrap execution with `flock -n /var/lock/<job>.lock` (or user-writable `/run/lock/<job>.lock`) so overlapping runs exit immediately.', 'Prefix the inner command with `timeout --kill-after=30s <max_duration>` to prevent zombie hangs.') },
    @{ Step = 'Wire Dead-Man''s Switch Pings'; Actions = @('Optionally send a `/start` ping when the lock is acquired to measure job duration.', 'Send a success ping (`curl -fsS -m 10 --retry 3 <ping_url>`) only on exit code `0`, and a `/fail` ping with exit status on non-zero exit.') },
    @{ Step = 'Configure Logging and Logrotate'; Actions = @('Redirect stdout/stderr to a timestamped log file or `logger -t <job>` for syslog/journald capture.', 'Add an `/etc/logrotate.d/<job>` rule with `rotate`, `compress`, and `missingok` if writing local log files.') },
    @{ Step = 'Verify Under Cron Environment'; Actions = @('Test the wrapper in a stripped environment (`env -i HOME=... PATH=/usr/bin:/bin /path/to/wrapper.sh`).', 'Simulate a lock conflict by holding `flock` in one terminal and confirming the second invocation exits cleanly without running.') }
)
$Rules = @(
    'Cron percent pitfall: unescaped `%` in crontab is treated as a newline by `crond`; escape as `\%` or keep dates inside the wrapper script.',
    'Lockfile placement: use `/var/lock/` for root jobs or `${XDG_RUNTIME_DIR:-/tmp}/<job>.lock` for unprivileged user jobs.',
    'Heartbeat grace: set dead-man''s switch period = `schedule_interval` and grace = `max_expected_runtime + 2m`.',
    'Systemd alternative: `OnCalendar=...` + `Persistent=true` + `RandomizedDelaySec=30` avoids thundering-herd spikes.'
)

switch ($Mode) {
    'Info' {
        [PSCustomObject]@{
            Id = $SkillId
            Slug = $SkillSlug
            Title = 'Cron Job Locking, Dead-Man''s Switch Alerts, and Overlap Prevention'
            Category = 'Workflow Automation & Scripting'
            RequiredInputs = $RequiredInputs.Count
            ChecklistItems = $Checklist.Count
            CloneCommand = "git clone $RepoUrl $TargetDir"
        } | Format-List
    }
    'Checklist' {
        for ($i = 0; $i -lt $Checklist.Count; $i++) {
            Write-Output ("{0}. [ ] {1}" -f ($i + 1), $Checklist[$i])
        }
    }
    'Playbook' {
        Write-Output "Playbook for $SkillSlug ($SkillId)"
        for ($i = 0; $i -lt $WorkflowSteps.Count; $i++) {
            Write-Output ("{0}. {1}" -f ($i + 1), $WorkflowSteps[$i].Step)
            foreach ($act in $WorkflowSteps[$i].Actions) { Write-Output "   - $act" }
        }
        Write-Output "Rules:"
        foreach ($r in $Rules) { Write-Output "  * $r" }
    }
    'Template' {
        $outPath = if ($Path) { $Path } else { "$SkillSlug-input.json" }
        $tpl = [ordered]@{}
        foreach ($item in $RequiredInputs) { $tpl[$item.Field] = '' }
        $tpl | ConvertTo-Json -Depth 4 | Set-Content -Path $outPath -Encoding UTF8
        Write-Output "Created template at $outPath"
    }
    'Validate' {
        if (-not $Path -or -not (Test-Path $Path)) { throw "Provide an existing JSON file via -Path." }
        $payload = Get-Content -Path $Path -Raw -Encoding UTF8 | ConvertFrom-Json
        $missing = @()
        $present = @()
        foreach ($item in $RequiredInputs) {
            $f = $item.Field
            $val = $payload.$f
            if ($null -eq $val -or [string]::IsNullOrWhiteSpace([string]$val)) { $missing += $f } else { $present += $f }
        }
        [PSCustomObject]@{ Skill = $SkillSlug; Ready = ($missing.Count -eq 0); Present = $present; Missing = $missing } | ConvertTo-Json -Depth 4
        if ($missing.Count -gt 0) { exit 2 }
    }
    'InstallLocal' {
        git clone $RepoUrl $TargetDir
    }
}
