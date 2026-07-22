# ============================================================
#  Fly.io cron-gépek javítása — Windows entrypoint-path bug
# ============================================================
#
#  PROBLÉMA: a scheduled cron-gépeket Git Bash-ből (MSYS) hozták létre,
#  ezért a `sh` entrypoint Windows-pathra fordult:
#     ["C:/Program", "Files/Git/usr/bin/sh"]
#  Linux konténerben ez nem létezik -> minden ütemezett futás crashel
#  ("Some machines restarting too much").
#
#  MEGOLDÁS: az entrypoint-ot /bin/sh-ra állítjuk. A `cmd`
#  (['-c','curl ...']) és a schedule megmarad. A CRON_SECRET app-secret
#  futáskor automatikusan injektálódik (Deployed).
#
#  FONTOS: KIZÁRÓLAG PowerShell-ből futtasd (NE Git Bash-ből), különben
#  a /bin/sh újra Windows-pathra fordul és visszajön a hiba!
#
#  Futtatás:
#     powershell -ExecutionPolicy Bypass -File scripts\fix-fly-cron.ps1
# ============================================================

$ErrorActionPreference = 'Stop'
$app = 'szerviz-videocheck'

Write-Host "Cron-gépek lekérése ($app)..." -ForegroundColor Cyan
$machines = fly machines list --app $app --json | ConvertFrom-Json

$fixed = 0
foreach ($m in $machines) {
  $init = $m.config.init
  $img  = [string]$m.config.image
  # Csak a curl-alapú scheduled cron-gépek (nem az 'app' process group)
  if ($m.config.process_group -eq 'app') { continue }
  if ($img -notlike '*curl*') { continue }

  $ep = @($init.entrypoint) -join ' '
  if ($ep -like '*Program*' -or $ep -like '*Git*' -or $ep -ne '/bin/sh') {
    Write-Host "  Javítás: $($m.name) [$($m.id)] — entrypoint volt: '$ep'" -ForegroundColor Yellow
    fly machine update $m.id --entrypoint /bin/sh --app $app --yes
    $fixed++
  } else {
    Write-Host "  OK: $($m.name) [$($m.id)] — entrypoint már /bin/sh" -ForegroundColor Green
  }
}

Write-Host "`nKész. Javított gépek: $fixed" -ForegroundColor Cyan
Write-Host "Teszt (egy gép indítása kézzel):" -ForegroundColor Cyan
Write-Host "  fly machine start <ID> --app $app" -ForegroundColor Gray
Write-Host "  fly logs --app $app --machine <ID> -n   # várt: HTTP 200, nincs 'No such file'" -ForegroundColor Gray
