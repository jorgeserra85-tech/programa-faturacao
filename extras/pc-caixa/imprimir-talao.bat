@echo off
rem ============================================================
rem  Caixa Cozinha do Ave - programa de impressao de taloes
rem  - Recebe os taloes da caixa DIRETAMENTE (sem a barra de
rem    transferencias do Chrome), pela porta 8765 deste PC.
rem  - Continua tambem a imprimir os ficheiros cda-imprimir-*.txt
rem    das Transferencias (programa antigo / reserva).
rem  Destinos: caixa, cozinha, bar (ou o nome de outra partilha).
rem  Deixe esta janela aberta (pode minimizar).
rem ============================================================
title Impressoras de taloes - Caixa Cozinha do Ave
powershell -NoProfile -ExecutionPolicy Bypass -Command "$f='%~f0'; $c=[IO.File]::ReadAllText($f); $i=$c.IndexOf('#PS'+'#INICIO'); iex $c.Substring($i)"
echo.
echo   O programa parou. Carregue numa tecla para fechar.
pause >nul
goto :eof

#PS#INICIO
# ---- nome da PARTILHA de cada impressora no Windows ----
# (Painel de controlo > Dispositivos e impressoras > Propriedades da impressora > Partilha)
$Partilhas = @{ 'caixa' = 'G'; 'cozinha' = 'cos'; 'bar' = 'bar' }
$Porta = 8765
$Site = 'https://jorgeserra85-tech.github.io'   # so a caixa pode fechar o Chrome / desligar o PC
$Pasta = Join-Path $env:USERPROFILE 'Downloads'
$Pc = $env:COMPUTERNAME

function Hora { (Get-Date).ToString('HH:mm:ss') }

function Imprime([byte[]]$bytes, [string]$dest) {
  $part = $Partilhas[$dest]; if (-not $part) { $part = $dest }
  $dir = $env:PUBLIC; if (-not $dir -or $dir.Contains(' ')) { $dir = 'C:\Windows\Temp' }
  $tmp = Join-Path $dir ('cda-talao-' + [guid]::NewGuid().ToString('N') + '.bin')
  [IO.File]::WriteAllBytes($tmp, $bytes)
  cmd /c copy /b $tmp ('\\' + $Pc + '\' + $part) 2>&1 | Out-Null
  $ok = ($LASTEXITCODE -eq 0)
  if (-not $ok) { cmd /c copy /b $tmp ('\\127.0.0.1\' + $part) 2>&1 | Out-Null; $ok = ($LASTEXITCODE -eq 0) }
  Remove-Item $tmp -ErrorAction SilentlyContinue
  if ($ok) { Write-Host ('  ' + (Hora) + '  ' + $dest + '  (partilha ' + $part + ')') }
  else { Write-Host ('  ' + (Hora) + '  ' + $dest + '  FALHOU: nao encontrei a partilha \\' + $Pc + '\' + $part) -ForegroundColor Red }
}

function Atende($cli) {
  $s = $cli.GetStream(); $s.ReadTimeout = 4000
  $buf = New-Object byte[] 65536; $ms = New-Object IO.MemoryStream
  $fim = -1; $txt = ''
  while ($fim -lt 0) {
    $n = $s.Read($buf, 0, $buf.Length); if ($n -le 0) { break }
    $ms.Write($buf, 0, $n)
    $txt = [Text.Encoding]::ASCII.GetString($ms.ToArray())
    $fim = $txt.IndexOf("`r`n`r`n")
    if ($ms.Length -gt 1048576) { break }
  }
  if ($fim -lt 0) { return }
  $linhas = $txt.Substring(0, $fim) -split "`r`n"
  $req = $linhas[0] -split ' '
  $metodo = $req[0]; $caminho = $req[1]
  $len = 0
  foreach ($h in $linhas) { if ($h -match '^Content-Length:\s*(\d+)') { $len = [int]$matches[1] } }
  $ini = $fim + 4
  while (($ms.Length - $ini) -lt $len) { $n = $s.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $ms.Write($buf, 0, $n) }
  $tudo = $ms.ToArray()
  $resp = "HTTP/1.1 200 OK`r`nAccess-Control-Allow-Origin: *`r`nAccess-Control-Allow-Methods: POST, GET, OPTIONS`r`nAccess-Control-Allow-Headers: *`r`nAccess-Control-Allow-Private-Network: true`r`nContent-Type: text/plain`r`nContent-Length: 2`r`nConnection: close`r`n`r`nok"
  $rb = [Text.Encoding]::ASCII.GetBytes($resp); $s.Write($rb, 0, $rb.Length); $s.Flush()
  $origem = ''
  foreach ($h in $linhas) { if ($h -match '^Origin:\s*(.+)$') { $origem = $matches[1].Trim() } }
  $daCaixa = ($origem -eq $Site -or $origem -match '^https?://(127\.0\.0\.1|localhost)(:\d+)?$')
  if ($metodo -eq 'POST' -and $caminho -eq '/fechar' -and $daCaixa) {
    Write-Host ('  ' + (Hora) + '  a fechar o Chrome (codigo 12)') -ForegroundColor Yellow
    Start-Sleep -Milliseconds 300
    # fecha SO a caixa do ecra (kiosk); a caixa escondida que imprime continua aberta
    $cx = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*Cozinha do Ave*' -and $_.MainWindowTitle -notlike '*impressao*' }
    foreach ($p in $cx) { [void]$p.CloseMainWindow() }
    Start-Sleep -Seconds 3
    foreach ($p in $cx) { try { if (-not $p.HasExited) { $p.Refresh(); if ($p.MainWindowTitle -like '*Cozinha do Ave*') { Stop-Process -Id $p.Id -Force } } } catch {} }
    return
  }
  if ($metodo -eq 'POST' -and $caminho -eq '/desligar' -and $daCaixa) {
    Write-Host ('  ' + (Hora) + '  a desligar o computador (codigo 15)') -ForegroundColor Yellow
    cmd /c shutdown /s /t 5 2>&1 | Out-Null
    return
  }
  if ($metodo -eq 'POST' -and $caminho -match '^/imprimir/([A-Za-z0-9_]+)') {
    $dest = $matches[1]
    $n = [Math]::Min($len, $tudo.Length - $ini); if ($n -le 0) { return }
    $corpo = New-Object byte[] $n
    [Array]::Copy($tudo, $ini, $corpo, 0, $n)
    Imprime $corpo $dest
  }
}

function VerPasta {
  Get-ChildItem -Path $Pasta -Filter 'cda-imprimir-*.txt' -ErrorAction SilentlyContinue | ForEach-Object {
    $nome = $_.BaseName; $p = $nome.Split('-'); $dest = 'caixa'
    if ($p.Length -ge 4) { $dest = $p[2] }
    try { $b = [IO.File]::ReadAllBytes($_.FullName) } catch { return }
    Imprime $b $dest
    Remove-Item $_.FullName -ErrorAction SilentlyContinue
  }
}

Write-Host ''
Write-Host '  Impressoras de taloes - Caixa Cozinha do Ave'
foreach ($k in $Partilhas.Keys) { Write-Host ('    ' + $k + ' -> partilha ' + $Partilhas[$k]) }
$l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Porta)
try { $l.Start(); Write-Host ('  A receber taloes da caixa (porta ' + $Porta + ').') -ForegroundColor Green }
catch { Write-Host ('  A porta ' + $Porta + ' ja esta ocupada: este programa ja esta aberto noutra janela?') -ForegroundColor Yellow; $l = $null }
Write-Host '  Nao feche esta janela. Pode minimiza-la.'
Write-Host ''
$conta = 0
while ($true) {
  if ($l) {
    while ($l.Pending()) {
      $c = $l.AcceptTcpClient()
      try { Atende $c } catch { Write-Host ('  erro: ' + $_) -ForegroundColor Red } finally { $c.Close() }
    }
  }
  $conta++
  if ($conta -ge 10) { $conta = 0; VerPasta }
  Start-Sleep -Milliseconds 150
}
