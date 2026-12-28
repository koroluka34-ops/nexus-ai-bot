param([string]$PairCode = "")
$ErrorActionPreference = "Stop"
$Host.UI.RawUI.WindowTitle = "NEXUS KEYBOARD Companion"
Write-Host ""
Write-Host "NEXUS KEYBOARD - WINDOWS COMPANION" -ForegroundColor Cyan
if ([string]::IsNullOrWhiteSpace($PairCode)) { $PairCode = Read-Host "Enter the 6-digit code from Telegram /keyboard" }
$PairCode = $PairCode.Trim()
if ($PairCode -notmatch '^\d{6}$') { Write-Host "Invalid code. A 6-digit code is required." -ForegroundColor Red; Read-Host "Press Enter"; exit 1 }

if (-not ("NexusKeyboardNative" -as [type])) {
 Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class NexusKeyboardNative {
 [StructLayout(LayoutKind.Sequential)]
 public struct INPUT { public UInt32 type; public InputUnion U; }
 [StructLayout(LayoutKind.Explicit)]
 public struct InputUnion {
  [FieldOffset(0)] public MOUSEINPUT mi;
  [FieldOffset(0)] public KEYBDINPUT ki;
  [FieldOffset(0)] public HARDWAREINPUT hi;
 }
 [StructLayout(LayoutKind.Sequential)]
 public struct MOUSEINPUT { public Int32 dx; public Int32 dy; public UInt32 mouseData; public UInt32 dwFlags; public UInt32 time; public UIntPtr dwExtraInfo; }
 [StructLayout(LayoutKind.Sequential)]
 public struct KEYBDINPUT { public UInt16 wVk; public UInt16 wScan; public UInt32 dwFlags; public UInt32 time; public UIntPtr dwExtraInfo; }
 [StructLayout(LayoutKind.Sequential)]
 public struct HARDWAREINPUT { public UInt32 uMsg; public UInt16 wParamL; public UInt16 wParamH; }
 [DllImport("user32.dll", SetLastError=true)] public static extern UInt32 SendInput(UInt32 nInputs, INPUT[] pInputs, Int32 cbSize);
 [DllImport("user32.dll")] public static extern UInt32 MapVirtualKey(UInt32 uCode, UInt32 uMapType);
 public static void Key(int vk, bool up) {
  if (vk == 16) vk = 0xA0;
  if (vk == 17) vk = 0xA2;
  if (vk == 18) vk = 0xA4;
  UInt32 mapped = MapVirtualKey((UInt32)vk, 4);
  if (mapped == 0) mapped = MapVirtualKey((UInt32)vk, 0);
  UInt16 scan = (UInt16)(mapped & 0xFF);
  UInt32 flags = 0x0008;
  if ((mapped & 0xFF00) == 0xE000) flags |= 0x0001;
  if (up) flags |= 0x0002;
  INPUT input = new INPUT();
  input.type = 1;
  input.U.ki.wVk = 0;
  input.U.ki.wScan = scan;
  input.U.ki.dwFlags = flags;
  INPUT[] arr = new INPUT[] { input };
  if (SendInput(1, arr, Marshal.SizeOf(typeof(INPUT))) != 1)
   throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
 }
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
  try { [NexusKeyboardNative]::Key($vk,$true) } catch {}
  [void]$script:pressed.Remove($vk)
 }
}
try {
 $client.ConnectAsync($uri,[Threading.CancellationToken]::None).GetAwaiter().GetResult()
 Write-Host "CONNECTED. Keep this window open." -ForegroundColor Green
 Write-Host "Some games and anti-cheat systems may block simulated keyboard input." -ForegroundColor Yellow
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
  $kind = [string]$message.type
  if ($kind -eq "paired") {
   Write-Host "Pairing confirmed." -ForegroundColor Green
  } elseif ($kind -eq "key") {
   $vk = [int]$message.vk
   $action = [string]$message.action
   if ($vk -ge 1 -and $vk -le 255) {
    if ($action -eq "down") {
     [NexusKeyboardNative]::Key($vk,$false)
     [void]$pressed.Add($vk)
    } elseif ($action -eq "up") {
     [NexusKeyboardNative]::Key($vk,$true)
     [void]$pressed.Remove($vk)
    }
   }
  } elseif ($kind -eq "release_all" -or $kind -eq "disconnected") {
   Release-AllKeys
   if ($kind -eq "disconnected") { Write-Host "Phone disconnected." -ForegroundColor Yellow }
  }
 }
} catch {
 Write-Host ("ERROR: " + $_.Exception.Message) -ForegroundColor Red
 Write-Host "Check the pairing code and internet connection." -ForegroundColor Yellow
} finally {
 Release-AllKeys
 if ($client.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
  $client.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure,"Exit",[Threading.CancellationToken]::None).GetAwaiter().GetResult()
 }
 $client.Dispose()
}
Write-Host "NEXUS KEYBOARD disconnected." -ForegroundColor Cyan
Read-Host "Press Enter to close" | Out-Null
