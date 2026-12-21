param(
    [ValidateSet('github-pages', 'cloudflare', 'both')]
    [string]$Target = 'github-pages',
    [string]$Project = 'maple-strike-site',
    [string]$Domain = 'strike.hongmaple.top',
    [string]$PagesDomain = '',
    [string]$Dir = '',
    [string]$Branch = 'master',
    [string]$Repo = 'hongmaple0820/maple-strike',
    [string]$VerifyUrl = '',
    [switch]$DryRun,
    [switch]$Json
)

$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'deploy-site.mjs'
if (-not (Test-Path -LiteralPath $script)) { throw "找不到 $script" }

$argsList = @('--target', $Target, '--project', $Project, '--domain', $Domain, '--branch', $Branch, '--repo', $Repo)
if ($PagesDomain) { $argsList += @('--pages-domain', $PagesDomain) }
if ($Dir) { $argsList += @('--dir', $Dir) }
if ($VerifyUrl) { $argsList += @('--verify-url', $VerifyUrl) }
if ($DryRun) { $argsList += '--dry-run' }
if ($Json) { $argsList += '--json' }

& node $script @argsList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
