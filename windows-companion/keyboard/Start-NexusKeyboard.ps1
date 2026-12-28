param([string]$PairCode = "")
$ErrorActionPreference = "Stop"
$Host.UI.RawUI.WindowTitle = "NEXUS KEYBOARD Companion"
Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "          NEXUS KEYBOARD / WINDOWS" -ForegroundColor White
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "Открой /keyboard в Telegram и введи код ниже."
if ([string]::IsNullOrWhiteSpace($PairCode)) { $PairCode = Read-Host "Одноразовый код" }
$PairCode = $PairCode.Trim()
if ($PairCode -notmatch '^\d{6}$') { Write-Host "Нужен шестизначный код." -ForegroundColor Red; Read-Host "Enter"; exit 1 }
if (-not ("NexusKeyboardNative" -as [type])) {
 Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class NexusKeyboardNative {
 [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extraInfo);
}
"@
}
$client = [System.Net.WebSockets.ClientWebSocket]::new()
$client.Options.KeepAliveInterval = [TimeSpan]::FromSeconds(25)
$uri = [Uri]("wss://nexus-ai-bot-kt4w.onrender.com/airmouse/ws?role=pc&code=" + [Uri]::EscapeDataString($PairCode))
$buffer = New-Object byte[] 4096
$pressed = New-Object 'System.Collections.Generic.HashSet[int]'
function Release-AllKeys {
 foreach ($vk in @($script:pressed)) {
  [NexusKeyboardNative]::keybd_event([byte]$vk,0,2,[UIntPtr]::Zero)
  [void]$script:pressed.Remove($vk)
 }
}
try {
 $client.ConnectAsync($uri,[Threading.CancellationToken]::None).GetAwaiter().GetResult()
 Write-Host "Подключено. Клавиши телефона отправляются в Windows." -ForegroundColor Green
 Write-Host "Переключи раскладку Windows на RU или EN для нужного языка."
 Write-Host "Ctrl+C — отключение." -ForegroundColor DarkGray
 while ($client.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
  $memory = New-Object System.IO.MemoryStream
  do {
   $segment = [System.ArraySegment[byte]]::new($buffer)
   $result = $client.ReceiveAsync($segment,[Threading.CancellationToken]::None).GetAwaiter().GetResult()
   if ($result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { break }
   $memory.Write($buffer,0,$result.Count)
  } while (-not $result.EndOfMessage)
  if ($result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { $memory.Dispose(); break }
  $message = [System.Text.Encoding]::UTF8.GetString($memory.ToArray()) | ConvertFrom-Json
  $memory.Dispose()
  switch ([string]$message.type) {
   "paired" { Write-Host "Сопряжение подтверждено." -ForegroundColor Green }
   "key" {
    $vk = [int]$message.vk
    if ($vk -ge 1 -and $vk -le 255 -and $message.action -in @("down","up")) {
     if ($message.action -eq "down") {
      [NexusKeyboardNative]::keybd_event([byte]$vk,0,0,[UIntPtr]::Zero)
      [void]$pressed.Add($vk)
     } else {
      [NexusKeyboardNative]::keybd_event([byte]$vk,0,2,[UIntPtr]::Zero)
      [void]$pressed.Remove($vk)
     }
    }
   }
   "release_all" { Release-AllKeys }
   "disconnected" { Write-Host "Телефон отключился." -ForegroundColor Yellow; Release-AllKeys }
  }
 }
} catch {
 Write-Host ("Ошибка: " + $_.Exception.Message) -ForegroundColor Red
 Write-Host "Проверь одноразовый код и интернет." -ForegroundColor Yellow
} finally {
 Release-AllKeys
 if ($client.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
  $client.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure,"Exit",[Threading.CancellationToken]::None).GetAwaiter().GetResult()
 }
 $client.Dispose()
}
Write-Host "NEXUS KEYBOARD отключена." -ForegroundColor Cyan
Read-Host "Нажми Enter для закрытия" | Out-Null
