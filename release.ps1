param(
    [ValidateSet('split', 'github')]
    [string]$Mode = 'split',
    [string]$Branch = 'master',
    [string]$Tag = '',
    [string]$Repo = 'hongmaple0820/maple-strike',
    [switch]$NoWaitCi,
    [switch]$SkipReleaseVerify,
    [switch]$SkipDeploy,
    [switch]$KeepDist,
    [switch]$DryRun,
    [switch]$Json
)

$ErrorActionPreference = 'Stop'
$script = Join-Path (Join-Path $PSScriptRoot 'scripts') 'release.mjs'
if (-not (Test-Path -LiteralPath $script)) { throw "找不到 $script" }

$argsList = @('--mode', $Mode, '--branch', $Branch, '--repo', $Repo)
if ($Tag) { $argsList += @('--tag', $Tag) }
if ($NoWaitCi) { $argsList += '--no-wait-ci' }
if ($SkipReleaseVerify) { $argsList += '--skip-release-verify' }
if ($SkipDeploy) { $argsList += '--skip-deploy' }
if ($KeepDist) { $argsList += '--keep-dist' }
if ($DryRun) { $argsList += '--dry-run' }
if ($Json) { $argsList += '--json' }

& node $script @argsList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
