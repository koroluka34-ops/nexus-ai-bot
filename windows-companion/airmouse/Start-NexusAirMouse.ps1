param(
  [string]$PairCode = "",
  [double]$Sensitivity = 1.8
)

$ErrorActionPreference = "Stop"
$Host.UI.RawUI.WindowTitle = "NEXUS AIR MOUSE Companion"

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "          NEXUS AIR MOUSE / WINDOWS" -ForegroundColor White
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "Телефон: открой /airmouse в личном чате NEXUS AI."
Write-Host "Введи одноразовый код, который показан в мини-приложении."
Write-Host ""

if ([string]::IsNullOrWhiteSpace($PairCode)) { $PairCode = Read-Host "Код сопряжения" }
$PairCode = $PairCode.Trim()
if ($PairCode -notmatch '^\d{6}$') {
  Write-Host "Нужен шестизначный код из приложения." -ForegroundColor Red
  Read-Host "Нажми Enter для выхода" | Out-Null
  exit 1
}

if (-not ("NexusAirMouseNative" -as [type])) {
  Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)]
public struct NexusPoint { public int X; public int Y; }
public static class NexusAirMouseNative {
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out NexusPoint point);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extraInfo);
}
"@
}

$client = [System.Net.WebSockets.ClientWebSocket]::new()
$client.Options.KeepAliveInterval = [TimeSpan]::FromSeconds(25)
$uri = [Uri]("wss://nexus-ai-bot-kt4w.onrender.com/airmouse/ws?role=pc&code=" + [Uri]::EscapeDataString($PairCode))
$buffer = New-Object byte[] 8192
$pressed = @{ left = $false; right = $false; middle = $false }

function Release-AllMouseButtons {
  foreach ($name in @("left","right","middle")) {
    if ($script:pressed[$name]) {
      $up = switch ($name) { left { 0x0004 } right { 0x0010 } middle { 0x0040 } }
      [NexusAirMouseNative]::mouse_event([uint32]$up,0,0,0,[UIntPtr]::Zero)
      $script:pressed[$name] = $false
    }
  }
}

try {
  $client.ConnectAsync($uri,[Threading.CancellationToken]::None).GetAwaiter().GetResult()
  Write-Host "Подключено. Теперь двигай телефоном по столу." -ForegroundColor Green
  Write-Host "Клавиши мыши управляются кнопками на экране телефона."
  Write-Host "Для выхода нажми Ctrl+C." -ForegroundColor DarkGray

  while ($client.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
    $memory = New-Object System.IO.MemoryStream
    do {
      $segment = [System.ArraySegment[byte]]::new($buffer)
      $result = $client.ReceiveAsync($segment,[Threading.CancellationToken]::None).GetAwaiter().GetResult()
      if ($result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { break }
      $memory.Write($buffer,0,$result.Count)
    } while (-not $result.EndOfMessage)

    if ($result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) {
      $memory.Dispose()
      break
    }

    $json = [System.Text.Encoding]::UTF8.GetString($memory.ToArray())
    $memory.Dispose()
    $message = $json | ConvertFrom-Json

    switch ([string]$message.type) {
      "paired" { Write-Host "Сопряжение подтверждено." -ForegroundColor Green }
      "move" {
        $point = New-Object NexusPoint
        if ([NexusAirMouseNative]::GetCursorPos([ref]$point)) {
          $dx = [int][Math]::Round(([double]$message.dx) * $Sensitivity)
          $dy = [int][Math]::Round(([double]$message.dy) * $Sensitivity)
          if ($dx -ne 0 -or $dy -ne 0) {
            $maxX = [Math]::Max(0,[NexusAirMouseNative]::GetSystemMetrics(0)-1)
            $maxY = [Math]::Max(0,[NexusAirMouseNative]::GetSystemMetrics(1)-1)
            $nextX = [Math]::Max(0,[Math]::Min($maxX,$point.X+$dx))
            $nextY = [Math]::Max(0,[Math]::Min($maxY,$point.Y+$dy))
            [NexusAirMouseNative]::SetCursorPos($nextX,$nextY) | Out-Null
          }
        }
      }
      "button" {
        $name = [string]$message.button
        $action = [string]$message.action
        if ($name -in @("left","right","middle") -and $action -in @("down","up")) {
          $flag = switch ($name + ":" + $action) {
            "left:down" { 0x0002 } "left:up" { 0x0004 }
            "right:down" { 0x0008 } "right:up" { 0x0010 }
            "middle:down" { 0x0020 } "middle:up" { 0x0040 }
          }
          [NexusAirMouseNative]::mouse_event([uint32]$flag,0,0,0,[UIntPtr]::Zero)
          $pressed[$name] = ($action -eq "down")
        }
      }
      "wheel" {
        $delta = if ([double]$message.delta -lt 0) { 120 } else { -120 }
        $wheelData = [uint32]([long]$delta -band 0xffffffffL)
        [NexusAirMouseNative]::mouse_event(0x0800,0,0,$wheelData,[UIntPtr]::Zero)
      }
      "release_all" { Release-AllMouseButtons }
      "disconnected" { Write-Host "Телефон отключился." -ForegroundColor Yellow }
    }
  }
}
catch {
  Write-Host ("Ошибка подключения: " + $_.Exception.Message) -ForegroundColor Red
  Write-Host "Проверь код, интернет и что мини-приложение открыто." -ForegroundColor Yellow
}
finally {
  Release-AllMouseButtons
  if ($client.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
    $client.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure,"Exit",[Threading.CancellationToken]::None).GetAwaiter().GetResult()
  }
  $client.Dispose()
}
Write-Host "NEXUS AIR MOUSE завершена." -ForegroundColor Cyan
Read-Host "Нажми Enter для закрытия" | Out-Null
