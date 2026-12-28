package com.nexus.airmouse

import android.Manifest
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothHidDevice
import android.bluetooth.BluetoothHidDeviceAppSdpSettings
import android.bluetooth.BluetoothProfile
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.media.Image
import android.media.ImageReader
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.ArrayAdapter
import android.widget.TextView
import android.widget.SeekBar
import android.widget.Toast
import java.util.concurrent.Executor
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class MainActivity : Activity() {
    private val bg = Color.rgb(9, 14, 23)
    private val panel = Color.rgb(21, 31, 45)
    private val accent = Color.rgb(47, 160, 232)
    private val muted = Color.rgb(145, 163, 184)
    private lateinit var root: LinearLayout
    private lateinit var status: TextView
    private lateinit var connectButton: TextView
    private lateinit var cameraStatus: TextView
    private lateinit var modelSpinner: Spinner
    private lateinit var sensitivityLabel: TextView
    private var sensitivity = 1.8f
    private var buttons = 0
    private var hid: BluetoothHidDevice? = null
    private var host: BluetoothDevice? = null
    private var hidRegistered = false
    private var cameraDevice: CameraDevice? = null
    private var captureSession: CameraCaptureSession? = null
    private var imageReader: ImageReader? = null
    private var cameraThread: HandlerThread? = null
    private var cameraHandler: Handler? = null
    private var previous: ByteArray? = null
    private var frameCounter = 0
    private var cameraRunning = false
    private var pendingConnect = false

    private val profiles = listOf(
        MouseProfile("Bloody A70", 2.25f, "Игровой профиль · высокая скорость"),
        MouseProfile("Logitech G Pro", 1.80f, "Сбалансированный профиль"),
        MouseProfile("Razer DeathAdder", 2.00f, "Быстрое наведение"),
        MouseProfile("SteelSeries Rival", 1.65f, "Плавное управление"),
        MouseProfile("NEXUS Classic", 1.35f, "Точная медленная скорость")
    )

    private data class MouseProfile(val name: String, val speed: Float, val caption: String)

    private val hidCallback = object : BluetoothHidDevice.Callback() {
        override fun onAppStatusChanged(pluggedDevice: BluetoothDevice?, registered: Boolean) {
            runOnUiThread {
                hidRegistered = registered
                if (registered) {
                    status.text = "Bluetooth готов. Теперь выбери NEXUS AIR MOUSE на ноутбуке."
                    if (pendingConnect) showDiscoverablePrompt()
                } else {
                    status.text = "Bluetooth HID не зарегистрирован на этом телефоне."
                    showConnectButton(true)
                }
            }
        }

        override fun onConnectionStateChanged(device: BluetoothDevice, state: Int) {
            runOnUiThread {
                when (state) {
                    BluetoothProfile.STATE_CONNECTED -> {
                        host = device
                        status.text = "Подключено к " + safeName(device)
                        showConnectButton(false)
                        sendMouseReport(0, 0, 0)
                        if (!cameraRunning) requestCameraAndStart()
                    }
                    BluetoothProfile.STATE_CONNECTING -> status.text = "Подключаемся к компьютеру…"
                    BluetoothProfile.STATE_DISCONNECTED -> {
                        if (host == device) host = null
                        releaseButtons()
                        status.text = "Связь потеряна. Можно подключиться снова."
                        showConnectButton(true)
                    }
                }
            }
        }
    }

    private val profileListener = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) {
            if (profile != BluetoothProfile.HID_DEVICE) return
            hid = proxy as BluetoothHidDevice
            registerHid()
        }
        override fun onServiceDisconnected(profile: Int) {
            if (profile == BluetoothProfile.HID_DEVICE) {
                hid = null
                hidRegistered = false
                host = null
                runOnUiThread { status.text = "Bluetooth HID отключён"; showConnectButton(true) }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        buildUi()
        showConnectButton(true)
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH)) {
            status.text = "На устройстве нет Bluetooth."
        }
    }

    override fun onDestroy() {
        releaseButtons()
        stopCamera()
        try { hid?.unregisterApp() } catch (_: Exception) {}
        try { hid?.let { BluetoothAdapter.getDefaultAdapter()?.closeProfileProxy(BluetoothProfile.HID_DEVICE, it) } } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun rounded(color: Int, radius: Int = 18) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
    }
    private fun text(value: String, size: Float, color: Int = Color.WHITE, bold: Boolean = false) =
        TextView(this).apply {
            text = value; textSize = size; setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }

    private fun buildUi() {
        val scroll = ScrollView(this)
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(22))
            setBackgroundColor(bg)
        }
        scroll.addView(root)
        setContentView(scroll)

        root.addView(text("NEXUS  /  STRIKE", 12f, accent, true))
        root.addView(text("AIR MOUSE", 29f, Color.WHITE, true).apply { setPadding(0, dp(5), 0, dp(3)) })
        root.addView(text("Телефон превращается в настоящую Bluetooth-мышь", 12f, muted).apply { setPadding(0, 0, 0, dp(18)) })

        val connectionCard = card()
        connectionCard.addView(text("ПОДКЛЮЧЕНИЕ К ПК", 11f, muted, true))
        status = text("Bluetooth ещё не подключён", 14f, Color.WHITE, true).apply { setPadding(0, dp(10), 0, dp(12)) }
        connectionCard.addView(status)
        connectButton = actionButton("ПОДКЛЮЧИТЬ МЫШЬ") { beginBluetoothPairing() }
        connectionCard.addView(connectButton, matchWrap())
        root.addView(connectionCard)

        val modelCard = card()
        modelCard.addView(text("МОДЕЛЬ МЫШИ", 11f, muted, true))
        modelSpinner = Spinner(this)
        modelSpinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, profiles.map { it.name })
        modelSpinner.setSelection(1)
        modelSpinner.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {}
            override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                sensitivity = profiles[position].speed
                if (::sensitivityLabel.isInitialized) {
                    sensitivityLabel.text = "Чувствительность: " + String.format("%.2f", sensitivity) + "×"
                }
                sendMouseReport(0, 0, 0)
            }
        }
        modelCard.addView(modelSpinner, matchWrap())
        modelCard.addView(text("Профили меняют чувствительность и характер движения. Это стандартная Bluetooth HID-мышь, не фирменная прошивка бренда.", 11f, muted).apply { setPadding(0, dp(8), 0, 0) })
        root.addView(modelCard)

        val trackingCard = card()
        trackingCard.addView(text("ОПТИЧЕСКОЕ ОТСЛЕЖИВАНИЕ", 11f, muted, true))
        cameraStatus = text("Камера пока выключена", 13f, Color.WHITE).apply { setPadding(0, dp(9), 0, dp(10)) }
        trackingCard.addView(cameraStatus)
        trackingCard.addView(actionButton("ВКЛЮЧИТЬ КАМЕРУ И ФОНАРИК") { requestCameraAndStart() }, matchWrap())
        trackingCard.addView(text("Положи телефон экраном вверх, задней камерой к поверхности. Перемещай весь телефон по столу.", 11f, muted).apply { setPadding(0, dp(9), 0, 0) })
        root.addView(trackingCard)

        val mouseCard = card()
        mouseCard.addView(text("КНОПКИ МЫШИ", 11f, muted, true))
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER; setPadding(0, dp(10), 0, dp(8)) }
        row.addView(holdButton("ЛЕВАЯ", 1), LinearLayout.LayoutParams(0, dp(70), 1f).apply { rightMargin = dp(5) })
        row.addView(holdButton("СРЕДНЯЯ", 4), LinearLayout.LayoutParams(0, dp(70), 1f).apply { leftMargin = dp(5); rightMargin = dp(5) })
        row.addView(holdButton("ПРАВАЯ", 2), LinearLayout.LayoutParams(0, dp(70), 1f).apply { leftMargin = dp(5) })
        mouseCard.addView(row)
        val wheelRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        wheelRow.addView(actionButton("▲ ПРОКРУТКА") { sendWheel(1) }, LinearLayout.LayoutParams(0, dp(48), 1f).apply { rightMargin = dp(5) })
        wheelRow.addView(actionButton("▼ ПРОКРУТКА") { sendWheel(-1) }, LinearLayout.LayoutParams(0, dp(48), 1f).apply { leftMargin = dp(5) })
        mouseCard.addView(wheelRow)
        mouseCard.addView(text("Для игры: клавиша громкости − = ЛКМ, громкости + = ПКМ. Удержание клавиши удерживает кнопку мыши.", 11f, muted).apply { setPadding(0, dp(10), 0, 0) })
        root.addView(mouseCard)

        val tuningCard = card()
        tuningCard.addView(text("СКОРОСТЬ КУРСОРА", 11f, muted, true))
        sensitivityLabel = text("Чувствительность: 1.80×", 13f, Color.WHITE, true).apply { setPadding(0, dp(8), 0, 0) }
        tuningCard.addView(sensitivityLabel)
        val seek = SeekBar(this).apply {
            max = 300; progress = 180
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar?, value: Int, fromUser: Boolean) {
                    sensitivity = max(0.3f, value / 100f)
                    sensitivityLabel.text = "Чувствительность: " + String.format("%.2f", sensitivity) + "×"
                }
                override fun onStartTrackingTouch(bar: SeekBar?) {}
                override fun onStopTrackingTouch(bar: SeekBar?) {}
            })
        }
        tuningCard.addView(seek, matchWrap())
        root.addView(tuningCard)
        root.addView(text("NEXUS AIR MOUSE · Android Bluetooth HID · экспериментальная сборка", 10f, muted).apply {
            gravity = Gravity.CENTER; setPadding(0, dp(16), 0, 0)
        })
    }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(14), dp(14), dp(14), dp(14))
        background = rounded(panel, 18)
    }

    private fun matchWrap() = LinearLayout.LayoutParams(-1, -2)
    private fun actionButton(label: String, action: () -> Unit) = text(label, 12f, Color.WHITE, true).apply {
        gravity = Gravity.CENTER; setPadding(dp(12), dp(14), dp(12), dp(14))
        background = rounded(accent, 13)
        setOnClickListener { action() }
    }

    private fun holdButton(label: String, mask: Int) = text(label, 11f, Color.WHITE, true).apply {
        gravity = Gravity.CENTER; background = rounded(Color.rgb(39, 53, 72), 13)
        setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> { setButton(mask, true); true }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { setButton(mask, false); true }
                else -> true
            }
        }
    }

    private fun showConnectButton(show: Boolean) {
        if (::connectButton.isInitialized) connectButton.visibility = if (show) View.VISIBLE else View.GONE
    }

    private fun beginBluetoothPairing() {
        val adapter = BluetoothAdapter.getDefaultAdapter()
        if (adapter == null) { status.text = "Bluetooth не поддерживается."; return }
        val needed = mutableListOf<String>()
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.BLUETOOTH_CONNECT)
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_ADVERTISE) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.BLUETOOTH_ADVERTISE)
        }
        if (needed.isNotEmpty()) {
            pendingConnect = true
            requestPermissions(needed.toTypedArray(), 401)
            return
        }
        if (!adapter.isEnabled) {
            startActivityForResult(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), 402)
            return
        }
        pendingConnect = true
        status.text = "Запрашиваем Bluetooth HID…"
        try {
            adapter.getProfileProxy(this, profileListener, BluetoothProfile.HID_DEVICE)
        } catch (e: Exception) {
            status.text = "Этот Android не предоставил профиль Bluetooth HID: " + (e.message ?: "")
            showConnectButton(true)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 401) {
            if (grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }) beginBluetoothPairing()
            else { pendingConnect = false; status.text = "Нужны разрешения Bluetooth для режима мыши." }
        } else if (requestCode == 403) {
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) startCamera()
            else cameraStatus.text = "Нет разрешения на камеру."
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 402) {
            if (BluetoothAdapter.getDefaultAdapter()?.isEnabled == true) beginBluetoothPairing()
            else { pendingConnect = false; status.text = "Bluetooth не включён." }
        }
    }

    private fun registerHid() {
        val descriptor = byteArrayOf(
            0x05.toByte(),0x01.toByte(), 0x09.toByte(),0x02.toByte(), 0xA1.toByte(),0x01.toByte(), 0x09.toByte(),0x01.toByte(), 0xA1.toByte(),0x00.toByte(),
            0x05.toByte(),0x09.toByte(), 0x19.toByte(),0x01.toByte(), 0x29.toByte(),0x03.toByte(), 0x15.toByte(),0x00.toByte(), 0x25.toByte(),0x01.toByte(), 0x95.toByte(),0x03.toByte(), 0x75.toByte(),0x01.toByte(), 0x81.toByte(),0x02.toByte(),
            0x95.toByte(),0x01.toByte(), 0x75.toByte(),0x05.toByte(), 0x81.toByte(),0x01.toByte(),
            0x05.toByte(),0x01.toByte(), 0x09.toByte(),0x30.toByte(), 0x09.toByte(),0x31.toByte(), 0x09.toByte(),0x38.toByte(), 0x15.toByte(),0x81.toByte(), 0x25.toByte(),0x7F.toByte(), 0x75.toByte(),0x08.toByte(), 0x95.toByte(),0x03.toByte(), 0x81.toByte(),0x06.toByte(),
            0xC0.toByte(),0xC0.toByte()
        )
        val sdp = BluetoothHidDeviceAppSdpSettings("NEXUS AIR MOUSE", "Wireless optical mouse", "NEXUS", BluetoothHidDevice.SUBCLASS1_MOUSE, descriptor)
        val executor = Executor { command -> runOnUiThread(command) }
        val ok = hid?.registerApp(sdp, null, null, executor, hidCallback) ?: false
        status.text = if (ok) "Регистрируем Bluetooth-мышь… Открой добавление Bluetooth-устройства на Windows." else "Android отклонил регистрацию Bluetooth HID."
        if (!ok) showConnectButton(true)
    }

    private fun showDiscoverablePrompt() {
        val adapter = BluetoothAdapter.getDefaultAdapter() ?: return
        try {
            startActivityForResult(Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE).putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 300), 404)
        } catch (_: Exception) {
            status.text = "Открой Bluetooth на ноутбуке и найди NEXUS AIR MOUSE."
        }
        val paired = try { adapter.bondedDevices?.toList() ?: emptyList() } catch (_: Exception) { emptyList() }
        if (paired.isNotEmpty()) {
            val names = paired.map { safeName(it) }.toTypedArray()
            android.app.AlertDialog.Builder(this)
                .setTitle("Выбери компьютер, если он уже сопряжён")
                .setItems(names) { _, which -> connectToHost(paired[which]) }
                .setNegativeButton("Позже", null)
                .show()
        }
    }

    private fun connectToHost(device: BluetoothDevice) {
        try {
            status.text = "Подключаемся к " + safeName(device) + "…"
            val accepted = hid?.connect(device) ?: false
            if (!accepted) status.text = "Запрос отправлен не был. Сначала добавь мышь в Windows."
        } catch (e: SecurityException) {
            status.text = "Нет разрешения Bluetooth CONNECT."
        } catch (e: Exception) {
            status.text = "Не удалось подключиться: " + (e.message ?: "")
        }
    }

    private fun safeName(device: BluetoothDevice): String =
        try { device.name ?: device.address } catch (_: Exception) { "Компьютер" }

    private fun setButton(mask: Int, down: Boolean) {
        if (down) buttons = buttons or mask else buttons = buttons and mask.inv()
        sendMouseReport(0, 0, 0)
    }

    private fun releaseButtons() {
        buttons = 0
        sendMouseReport(0, 0, 0)
    }

    private fun sendWheel(direction: Int) { sendMouseReport(0, 0, direction * 3) }

    private fun sendMouseReport(dx: Int, dy: Int, wheel: Int) {
        val device = host ?: return
        val service = hid ?: return
        if (!hidRegistered) return
        val data = byteArrayOf(
            buttons.toByte(),
            dx.coerceIn(-127, 127).toByte(),
            dy.coerceIn(-127, 127).toByte(),
            wheel.coerceIn(-127, 127).toByte()
        )
        try { service.sendReport(device, 0, data) } catch (_: Exception) {}
    }

    override fun onKeyDown(keyCode: Int, event: android.view.KeyEvent?): Boolean {
        if (event?.repeatCount ?: 0 > 0) return true
        when (keyCode) {
            android.view.KeyEvent.KEYCODE_VOLUME_DOWN -> { setButton(1, true); return true }
            android.view.KeyEvent.KEYCODE_VOLUME_UP -> { setButton(2, true); return true }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: android.view.KeyEvent?): Boolean {
        when (keyCode) {
            android.view.KeyEvent.KEYCODE_VOLUME_DOWN -> { setButton(1, false); return true }
            android.view.KeyEvent.KEYCODE_VOLUME_UP -> { setButton(2, false); return true }
        }
        return super.onKeyUp(keyCode, event)
    }

    private fun requestCameraAndStart() {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 403)
        } else startCamera()
    }

    private fun startCamera() {
        if (cameraRunning) return
        val manager = getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val id = manager.cameraIdList.firstOrNull { cameraId ->
            manager.getCameraCharacteristics(cameraId).get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
        }
        if (id == null) { cameraStatus.text = "Задняя камера не найдена."; return }
        try {
            val chars = manager.getCameraCharacteristics(id)
            val flash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            val sizes = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)?.getOutputSizes(android.graphics.ImageFormat.YUV_420_888)
            val size = sizes?.minByOrNull { abs(it.width - 320) + abs(it.height - 240) }
                ?: android.util.Size(320, 240)
            cameraThread = HandlerThread("NexusAirMouseCamera").also { it.start() }
            cameraHandler = Handler(cameraThread!!.looper)
            imageReader = ImageReader.newInstance(size.width, size.height, android.graphics.ImageFormat.YUV_420_888, 2)
            imageReader!!.setOnImageAvailableListener({ reader ->
                val image = reader.acquireLatestImage() ?: return@setOnImageAvailableListener
                try { processImage(image) } finally { image.close() }
            }, cameraHandler)
            manager.openCamera(id, object : CameraDevice.StateCallback() {
                override fun onOpened(camera: CameraDevice) {
                    cameraDevice = camera
                    val surface = imageReader!!.surface
                    val builder = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                        addTarget(surface)
                        set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)
                        if (flash) set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_TORCH)
                    }
                    camera.createCaptureSession(listOf(surface), object : CameraCaptureSession.StateCallback() {
                        override fun onConfigured(session: CameraCaptureSession) {
                            captureSession = session
                            try { session.setRepeatingRequest(builder.build(), null, cameraHandler) } catch (_: Exception) {}
                            cameraRunning = true
                            runOnUiThread { cameraStatus.text = if (flash) "Камера работает · фонарик включён" else "Камера работает · без фонарика" }
                        }
                        override fun onConfigureFailed(session: CameraCaptureSession) {
                            runOnUiThread { cameraStatus.text = "Не удалось настроить камеру." }
                        }
                    }, cameraHandler)
                }
                override fun onDisconnected(camera: CameraDevice) {
                    camera.close(); cameraDevice = null; cameraRunning = false
                    runOnUiThread { cameraStatus.text = "Камера отключена." }
                }
                override fun onError(camera: CameraDevice, error: Int) {
                    camera.close(); cameraDevice = null; cameraRunning = false
                    runOnUiThread { cameraStatus.text = "Ошибка камеры: $error" }
                }
            }, cameraHandler)
        } catch (e: SecurityException) {
            cameraStatus.text = "Нет разрешения на камеру."
        } catch (e: Exception) {
            cameraStatus.text = "Камера недоступна: " + (e.message ?: "")
        }
    }

    private fun processImage(image: Image) {
        frameCounter++
        if (frameCounter % 3 != 0) return
        val plane = image.planes[0]
        val buffer = plane.buffer
        val w = image.width
        val h = image.height
        val gray = ByteArray(w * h)
        val rowStride = plane.rowStride
        val pixelStride = plane.pixelStride
        for (y in 0 until h) {
            for (x in 0 until w) {
                gray[y * w + x] = buffer.get(y * rowStride + x * pixelStride)
            }
        }
        val old = previous
        previous = gray
        if (old == null || old.size != gray.size || host == null) return
        val cx = w / 2
        val cy = h / 2
        val radius = min(22, min(w / 5, h / 5))
        var bestScore = Long.MAX_VALUE
        var secondScore = Long.MAX_VALUE
        var bestX = 0
        var bestY = 0
        for (sy in -5..5) for (sx in -5..5) {
            var score = 0L
            var count = 0
            for (py in -radius..radius step 2) for (px in -radius..radius step 2) {
                val ax = cx + px
                val ay = cy + py
                val bx = ax + sx
                val by = ay + sy
                if (bx !in 1 until w - 1 || by !in 1 until h - 1) continue
                score += abs((old[ay * w + ax].toInt() and 255) - (gray[by * w + bx].toInt() and 255))
                count++
            }
            if (count > 0) score /= count
            if (score < bestScore) {
                secondScore = bestScore; bestScore = score; bestX = sx; bestY = sy
            } else if (score < secondScore) secondScore = score
        }
        if (bestScore < 24 && secondScore - bestScore > 1) {
            val dx = (-bestX * sensitivity).toInt()
            val dy = (-bestY * sensitivity).toInt()
            if (dx != 0 || dy != 0) sendMouseReport(dx, dy, 0)
        }
    }

    private fun stopCamera() {
        cameraRunning = false
        try { captureSession?.stopRepeating() } catch (_: Exception) {}
        try { captureSession?.close() } catch (_: Exception) {}
        try { cameraDevice?.close() } catch (_: Exception) {}
        try { imageReader?.close() } catch (_: Exception) {}
        captureSession = null; cameraDevice = null; imageReader = null; previous = null
        cameraThread?.quitSafely(); cameraThread = null; cameraHandler = null
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
}
