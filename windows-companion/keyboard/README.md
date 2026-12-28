# NEXUS KEYBOARD — Windows Companion

1. Открой личный чат с NEXUS AI в Telegram.
2. Отправь `/keyboard` и открой клавиатуру.
3. На Windows запусти `Start-NexusKeyboard.bat`.
4. Введи одноразовый шестизначный код из Telegram.
5. Держи Telegram Mini App и окно-компаньон открытыми.

Клавиши передаются через защищённое WebSocket-соединение. Русский/английский язык определяется активной раскладкой Windows: переключай её стандартным сочетанием Win+Space или Alt+Shift.

Компаньон использует встроенный PowerShell и Win32 API, ничего не устанавливает. Для отключения закрой окно PowerShell или Mini App.
