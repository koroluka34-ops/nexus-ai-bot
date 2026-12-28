package com.nexus.airmouse

import android.Manifest
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothHidDevice
import android.bluetooth.BluetoothHidDeviceAppSdpSettings
import android.bluetooth.BluetoothProfile
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.concurrent.Executor

class MainActivity : Activity() {
    private val bg = Color.rgb(10, 15, 24)
    private val panel = Color.rgb(22, 32, 47)
    private val keyColor = Color.rgb(43, 58, 78)
    private val accent = Color.rgb(45, 157, 230)
    private val muted = Color.rgb(147, 164, 184)
    private lateinit var status: TextView
    private lateinit var connectButton: TextView
    private lateinit var keyboardArea: LinearLayout
    private var hid: BluetoothHidDevice? = null
    private var host: BluetoothDevice? = null
    private var registered = false
    private var pendingConnect = false
    private var modifiers = 0
    private val pressedKeys = mutableListOf<Int>()
    private var shiftLocked = false
    private var russian = false

    private val rowsEn = listOf(
        listOf("Q" to 0x14, "W" to 0x1A, "E" to 0x08, "R" to 0x15, "T" to 0x17, "Y" to 0x1C, "U" to 0x18, "I" to 0x0C, "O" to 0x12, "P" to 0x13),
        listOf("A" to 0x04, "S" to 0x16, "D" to 0x07, "F" to 0x09, "G" to 0x0A, "H" to 0x0B, "J" to 0x0D, "K" to 0x0E, "L" to 0x0F),
        listOf("Z" to 0x1D, "X" to 0x1B, "C" to 0x06, "V" to 0x19, "B" to 0x05, "N" to 0x11, "M" to 0x10)
    )
    private val rowsRu = listOf(
        listOf("Й" to 0x14, "Ц" to 0x1A, "У" to 0x08, "К" to 0x15, "Е" to 0x17, "Н" to 0x1C, "Г" to 0x18, "Ш" to 0x0C, "Щ" to 0x12, "З" to 0x13),
        listOf("Ф" to 0x04, "Ы" to 0x16, "В" to 0x07, "А" to 0x09, "П" to 0x0A, "Р" to 0x0B, "О" to 0x0D, "Л" to 0x0E, "Д" to 0x0F),
        listOf("Я" to 0x1D, "Ч" to 0x1B, "С" to 0x06, "М" to 0x19, "И" to 0x05, "Т" to 0x11, "Ь" to 0x10)
    )

    private val callback = object : BluetoothHidDevice.Callback() {
        override fun onAppStatusChanged(pluggedDevice: BluetoothDevice?, isRegistered: Boolean) {
            runOnUiThread {
                registered = isRegistered
                status.text = if (isRegistered) "Bluetooth-клавиатура готова. Добавь её в Windows." else "Android не зарегистрировал Bluetooth HID-клавиатуру."
                if (isRegistered && pendingConnect) showDiscoverable()
                if (!isRegistered) showConnect(true)
            }
        }

        override fun onConnectionStateChanged(device: BluetoothDevice, state: Int) {
            runOnUiThread {
                when (state) {
                    BluetoothProfile.STATE_CONNECTED -> {
                        host = device
                        status.text = "Подключено к ${safeName(device)}"
                        showConnect(false)
                        sendReport()
                    }
                    BluetoothProfile.STATE_CONNECTING -> status.text = "Подключаемся к компьютеру…"
                    BluetoothProfile.STATE_DISCONNECTED -> {
                        if (host == device) host = null
                        releaseAll()
                        status.text = "Отключено. Нажми «Подключить клавиатуру»."
                        showConnect(true)
                    }
                }
            }
        }
    }

    private val listener = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) {
            if (profile == BluetoothProfile.HID_DEVICE) {
                hid = proxy as BluetoothHidDevice
                registerKeyboard()
            }
        }
        override fun onServiceDisconnected(profile: Int) {
            if (profile == BluetoothProfile.HID_DEVICE) {
                hid = null
                registered = false
                host = null
                runOnUiThread { status.text = "Bluetooth отключён"; showConnect(true) }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        buildUi()
    }

    override fun onDestroy() {
        releaseAll()
        try { hid?.unregisterApp() } catch (_: Exception) {}
        try { hid?.let { BluetoothAdapter.getDefaultAdapter()?.closeProfileProxy(BluetoothProfile.HID_DEVICE, it) } } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun rounded(color: Int, radius: Int = 12) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }
    private fun label(value: String, size: Float, color: Int = Color.WHITE, bold: Boolean = false) =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }

    private fun buildUi() {
        val scroll = ScrollView(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(18), dp(14), dp(22))
            setBackgroundColor(bg)
        }
        scroll.addView(root)
        setContentView(scroll)

        root.addView(label("NEXUS  /  STRIKE", 12f, accent, true))
        root.addView(label("AIR KEYBOARD", 28f, Color.WHITE, true).apply { setPadding(0, dp(4), 0, dp(2)) })
        root.addView(label("Bluetooth-клавиатура для Windows", 13f, muted).apply { setPadding(0, 0, 0, dp(14)) })

        val connection = card()
        connection.addView(label("СОЕДИНЕНИЕ С КОМПЬЮТЕРОМ", 11f, muted, true))
        status = label("Не подключено", 14f, Color.WHITE, true).apply { setPadding(0, dp(10), 0, dp(12)) }
        connection.addView(status)
        connectButton = action("ПОДКЛЮЧИТЬ КЛАВИАТУРУ") { beginPairing() }
        connection.addView(connectButton, fullWidth())
        root.addView(connection)

        val layoutCard = card()
        layoutCard.addView(label("РАСКЛАДКА", 11f, muted, true))
        layoutCard.addView(action("ПЕРЕКЛЮЧИТЬ EN / RU") {
            russian = !russian
            rebuildKeyboard()
        }, fullWidth())
        root.addView(layoutCard)

        val keyboardCard = card()
        keyboardCard.addView(label("КЛАВИАТУРА", 11f, muted, true))
        keyboardArea = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        keyboardCard.addView(keyboardArea)
        root.addView(keyboardCard)
        rebuildKeyboard()

        root.addView(label("Подсказка: подключи телефон в Windows как Bluetooth-клавиатуру. Держи приложение открытым во время работы.", 11f, muted).apply {
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(14), dp(8), 0)
        })
    }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(13), dp(12), dp(13))
        background = rounded(panel, 17)
    }
    private fun fullWidth() = LinearLayout.LayoutParams(-1, -2)
    private fun action(text: String, run: () -> Unit) = label(text, 12f, Color.WHITE, true).apply {
        gravity = Gravity.CENTER
        setPadding(dp(10), dp(13), dp(10), dp(13))
        background = rounded(accent, 11)
        setOnClickListener { run() }
    }

    private fun rebuildKeyboard() {
        keyboardArea.removeAllViews()
        val nums = listOf("1" to 0x1E, "2" to 0x1F, "3" to 0x20, "4" to 0x21, "5" to 0x22, "6" to 0x23, "7" to 0x24, "8" to 0x25, "9" to 0x26, "0" to 0x27)
        addRow(nums)
        (if (russian) rowsRu else rowsEn).forEach { addRow(it) }

        val modifiersRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        modifiersRow.addView(key("SHIFT", dp(52)) {
            shiftLocked = !shiftLocked
            updateModifier(0xE1, shiftLocked)
        }, weighted(1.35f))
        modifiersRow.addView(key("CTRL", dp(52)) { tapKey(0xE0) }, weighted(1f))
        modifiersRow.addView(key("ALT", dp(52)) { tapKey(0xE2) }, weighted(1f))
        modifiersRow.addView(key("SPACE", dp(52)) { tapKey(0x2C) }, weighted(2.6f))
        modifiersRow.addView(key("ENTER", dp(52)) { tapKey(0x28) }, weighted(1.3f))
        keyboardArea.addView(modifiersRow)

        val bottom = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        listOf("ESC" to 0x29, "TAB" to 0x2B, "⌫" to 0x2A, "DEL" to 0x4C, "WIN" to 0xE3).forEach { (name, code) ->
            bottom.addView(key(name, dp(46)) { tapKey(code) }, weighted(1f))
        }
        keyboardArea.addView(bottom)

        val arrows = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        listOf("←" to 0x50, "↑" to 0x52, "↓" to 0x51, "→" to 0x4F).forEach { (name, code) ->
            arrows.addView(key(name, dp(46)) { tapKey(code) }, weighted(1f))
        }
        keyboardArea.addView(arrows)

        val function = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        (0..11).forEach { n ->
            function.addView(key("F${n + 1}", dp(39), 9f) { tapKey(0x3A + n) }, weighted(1f))
        }
        keyboardArea.addView(function)
    }

    private fun weighted(weight: Float) = LinearLayout.LayoutParams(0, -2, weight).apply {
        rightMargin = dp(2)
        leftMargin = dp(2)
        topMargin = dp(5)
    }

    private fun addRow(keys: List<Pair<String, Int>>) {
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        keys.forEach { (name, code) ->
            row.addView(key(name, dp(45)) { tapKey(code) }, weighted(1f))
        }
        keyboardArea.addView(row)
    }

    private fun key(name: String, height: Int, size: Float = 11f, action: () -> Unit) =
        label(name, size, Color.WHITE, true).apply {
            gravity = Gravity.CENTER
            minHeight = height
            background = rounded(keyColor, 8)
            setOnClickListener { action() }
        }

    private fun tapKey(code: Int) {
        if (code in 0xE0..0xE7) {
            updateModifier(code, true)
            sendReport()
            updateModifier(code, false)
        } else {
            if (pressedKeys.size < 6 && !pressedKeys.contains(code)) pressedKeys.add(code)
            sendReport()
            pressedKeys.remove(code)
            sendReport()
        }
    }

    private fun updateModifier(code: Int, down: Boolean) {
        val bit = 1 shl (code - 0xE0)
        modifiers = if (down) modifiers or bit else modifiers and bit.inv()
        sendReport()
    }

    private fun releaseAll() {
        modifiers = 0
        pressedKeys.clear()
        sendReport()
    }

    private fun sendReport() {
        val device = host ?: return
        val service = hid ?: return
        if (!registered) return
        val report = ByteArray(8)
        report[0] = modifiers.toByte()
        pressedKeys.take(6).forEachIndexed { i, code -> report[i + 2] = code.toByte() }
        try { service.sendReport(device, 1, report) } catch (_: Exception) {}
    }

    private fun beginPairing() {
        val adapter = BluetoothAdapter.getDefaultAdapter()
        if (adapter == null) {
            status.text = "На телефоне нет Bluetooth."
            return
        }
        val required = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= 31) {
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) required.add(Manifest.permission.BLUETOOTH_CONNECT)
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_ADVERTISE) != PackageManager.PERMISSION_GRANTED) required.add(Manifest.permission.BLUETOOTH_ADVERTISE)
        }
        if (required.isNotEmpty()) {
            pendingConnect = true
            requestPermissions(required.toTypedArray(), 501)
            return
        }
        if (!adapter.isEnabled) {
            startActivityForResult(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), 502)
            return
        }
        pendingConnect = true
        status.text = "Запускаем Bluetooth HID-клавиатуру…"
        try {
            adapter.getProfileProxy(this, listener, BluetoothProfile.HID_DEVICE)
        } catch (e: Exception) {
            status.text = "Телефон не предоставил профиль HID: ${e.message ?: "ошибка"}"
            showConnect(true)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 501) {
            if (grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }) beginPairing()
            else {
                pendingConnect = false
                status.text = "Нужно разрешить Bluetooth Connect и Advertise."
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 502) {
            if (BluetoothAdapter.getDefaultAdapter()?.isEnabled == true) beginPairing()
            else status.text = "Bluetooth выключен."
        }
    }

    private fun registerKeyboard() {
        // Standard boot keyboard: modifier byte, reserved byte, six simultaneous key usages.
        val descriptor = byteArrayOf(
            0x05.toByte(), 0x01.toByte(), 0x09.toByte(), 0x06.toByte(), 0xA1.toByte(), 0x01.toByte(),
            0x85.toByte(), 0x01.toByte(), 0x05.toByte(), 0x07.toByte(),
            0x19.toByte(), 0xE0.toByte(), 0x29.toByte(), 0xE7.toByte(), 0x15.toByte(), 0x00.toByte(), 0x25.toByte(), 0x01.toByte(),
            0x75.toByte(), 0x01.toByte(), 0x95.toByte(), 0x08.toByte(), 0x81.toByte(), 0x02.toByte(),
            0x95.toByte(), 0x01.toByte(), 0x75.toByte(), 0x08.toByte(), 0x81.toByte(), 0x01.toByte(),
            0x19.toByte(), 0x00.toByte(), 0x29.toByte(), 0x65.toByte(), 0x15.toByte(), 0x00.toByte(), 0x25.toByte(), 0x65.toByte(),
            0x75.toByte(), 0x08.toByte(), 0x95.toByte(), 0x06.toByte(), 0x81.toByte(), 0x00.toByte(), 0xC0.toByte()
        )
        val sdp = BluetoothHidDeviceAppSdpSettings(
            "NEXUS AIR KEYBOARD", "Wireless Bluetooth keyboard", "NEXUS",
            BluetoothHidDevice.SUBCLASS1_KEYBOARD, descriptor
        )
        val executor = Executor { command -> runOnUiThread(command) }
        val ok = hid?.registerApp(sdp, null, null, executor, callback) ?: false
        status.text = if (ok) "Регистрируем клавиатуру. Открой Bluetooth на Windows." else "Не удалось зарегистрировать HID-клавиатуру."
        if (!ok) showConnect(true)
    }

    private fun showDiscoverable() {
        try {
            startActivityForResult(
                Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE)
                    .putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 300), 503
            )
        } catch (_: Exception) {
            status.text = "Открой добавление Bluetooth-устройства на компьютере."
        }
        val adapter = BluetoothAdapter.getDefaultAdapter() ?: return
        val paired = try { adapter.bondedDevices?.toList() ?: emptyList() } catch (_: Exception) { emptyList() }
        if (paired.isNotEmpty()) {
            val devices = paired.toTypedArray()
            android.app.AlertDialog.Builder(this)
                .setTitle("Ранее сопряжённые устройства")
                .setItems(devices.map { safeName(it) }.toTypedArray()) { _, which -> connectTo(devices[which]) }
                .setNegativeButton("Не сейчас", null)
                .show()
        }
    }

    private fun connectTo(device: BluetoothDevice) {
        try {
            status.text = "Подключаемся к ${safeName(device)}…"
            if (hid?.connect(device) != true) status.text = "Windows ещё не подключена. Добавь клавиатуру через настройки Bluetooth."
        } catch (_: SecurityException) {
            status.text = "Не хватает разрешения Bluetooth Connect."
        } catch (e: Exception) {
            status.text = "Ошибка подключения: ${e.message ?: "неизвестно"}"
        }
    }

    private fun safeName(device: BluetoothDevice): String =
        try { device.name ?: device.address } catch (_: Exception) { "Компьютер" }

    private fun showConnect(show: Boolean) {
        if (::connectButton.isInitialized) connectButton.visibility = if (show) View.VISIBLE else View.GONE
    }
}
