$toolDir = Join-Path $PSScriptRoot "tool"
$serverJs = Join-Path $toolDir "server.js"
$port = 8899

# 检查端口是否被占用
$portInUse = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
if ($portInUse) {
    Write-Host "Port $port is in use, killing existing process..."
    $existing = $portInUse | Select-Object -First 1
    Stop-Process -Id $existing.OwningProcess -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
}

Write-Host "Starting server on port $port..."
$proc = Start-Process -FilePath "node" -ArgumentList "`"$serverJs`" $port" -PassThru -WindowStyle Hidden

Start-Sleep -Seconds 2
Start-Process "http://localhost:$port"

Write-Host "Browser opened. Press Ctrl+C to stop."
try {
    while ($true) { Start-Sleep -Seconds 5 }
} finally {
    if ($proc -and !$proc.HasExited) {
        $proc.Kill()
    }
}
