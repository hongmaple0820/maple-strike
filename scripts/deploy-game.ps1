param(
    [ValidateSet('proxy', 'containers', 'both')]
    [string]$Mode = 'proxy',
    [string]$Domain = 'blacksite.hongmaple.top',
    [string]$ProxyDomain = 'blacksite-proxy.hongmaple.top',
    [string]$Origin = 'https://blacksite-07-fps.app.workbuddy.host',
    [string]$ShareCode = 'NVELN74NY2',
    [string]$VerifyUrl = '',
    [switch]$DryRun,
    [switch]$NoVerify,
    [switch]$Json
)

$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'deploy-game.mjs'
if (-not (Test-Path -LiteralPath $script)) { throw "找不到 $script" }

$argsList = @('--mode', $Mode, '--domain', $Domain, '--proxy-domain', $ProxyDomain,
              '--origin', $Origin, '--sharecode', $ShareCode)
if ($VerifyUrl) { $argsList += @('--verify-url', $VerifyUrl) }
if ($DryRun) { $argsList += '--dry-run' }
if ($NoVerify) { $argsList += '--no-verify' }
if ($Json) { $argsList += '--json' }

& node $script @argsList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
