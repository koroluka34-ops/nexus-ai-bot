# NEXUS REMOTE — Telegram Mini App

NEXUS REMOTE is opened from the NEXUS AI bot menu at `/remote`. It is served by the existing bot service and uses an authenticated WebSocket signaling endpoint.

## Implemented

- Telegram Mini App authentication: the server validates Telegram `initData` using the bot token.
- Live presence list for devices that have NEXUS REMOTE open under the same Telegram account.
- Device labels are inferred from the browser user agent (Windows, Android, iOS, Smart TV, etc.).
- One-tap request to a device that has started screen sharing.
- Explicit approval/rejection on the screen-sharing device before a viewer is admitted.
- A short-lived fallback pairing code (10 minutes).
- WebRTC peer-to-peer video transport; the application server relays signaling only, not the screen video.
- Stop/leave handling and automatic cleanup for disconnected or expired sessions.

## Platform limitations

- The online list is a list of devices currently connected to NEXUS REMOTE with the same Telegram account. It is **not** a scan of every device on the Wi-Fi network. A device must open the Mini App to appear.
- Screen sharing uses `navigator.mediaDevices.getDisplayMedia`. The browser/Telegram WebView must support it and the user must explicitly choose a screen/window. Many mobile and Smart TV WebViews do not expose screen capture. Windows desktop browsers are the intended screen-sharing source for the first test.
- WebRTC uses public STUN servers and direct peer-to-peer transport. Some networks/NATs may prevent a direct connection; a TURN relay would be needed for broader network compatibility.
- This provides screen viewing only. It does not control the full Windows desktop, mouse/keyboard, Android settings/apps, or Smart TV. OS-level input/control requires a separately authorized local agent or a supported vendor API; it cannot be provided by a Telegram cloud bot or browser-only page alone.
- No hidden access is implemented. Each screen-share session requires a user gesture, browser/OS permission, and approval on the device being viewed.
- Frame rate, resolution, latency and connection success depend on the devices, browser and network. No fixed FPS or zero-latency guarantee is made.

## First test

1. Open NEXUS AI in Telegram on the Windows PC and on the second device, using the same Telegram account.
2. Open **NEXUS REMOTE** on both.
3. On Windows, choose **Show this device's screen** and approve the browser/OS prompt.
4. On the second device, select the Windows device from the online list and tap **Connect**.
5. Approve the request on Windows. The second device should receive the screen stream if both WebViews support the required APIs and WebRTC can establish a direct path.

This is a working first-stage screen-sharing implementation, not a complete remote-desktop/control product. Real-device interoperability still needs to be verified.
