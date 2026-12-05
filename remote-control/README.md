# NEXUS REMOTE — browser-first prototype

This folder contains the first browser-only interface for NEXUS REMOTE.

## Important platform limits

- A Telegram bot hosted in the cloud cannot scan a user's private Wi-Fi network or connect to RFC1918 addresses on its own.
- A browser page cannot silently discover arbitrary LAN devices. Browser sandboxing blocks raw subnet scans and unsolicited access.
- Screen capture requires a user gesture and explicit browser/OS permission (getDisplayMedia). It is not available in every browser, notably many mobile browsers and TV browsers.
- Browser screen capture is view-only. It does not grant OS-level mouse/keyboard control, app installation/removal, or Android device control.
- Remote control requires a receiver on the controlled device or a supported built-in vendor protocol/API. A web page opened on the device is still a running component, even though it is not an installed app.
- 120/160 FPS and zero latency cannot be guaranteed; achievable performance depends on hardware, browser, network, encoding and signaling.

## Intended safe rollout

1. Host this page over HTTPS and open it on a device (no app installation).
2. The user explicitly starts a session and grants the browser's screen-share permission where supported.
3. Add authenticated signaling and WebRTC transport for an explicitly paired viewer.
4. Add device-specific adapters only where the OS/vendor provides a supported control API.
5. Keep pairing approval, visible session status, a stop button, and short-lived session credentials.

## Current status

The page is an interface/permission-flow prototype only. It does not yet provide remote streaming, LAN discovery, or remote input. Do not describe it as a working remote-control service until signaling, authentication, and device adapters are implemented and tested.
