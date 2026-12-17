package com.nexus.rpg

import android.app.Activity
import android.content.Context
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : AppCompatActivity() {
    private lateinit var glView: GLSurfaceView
    private lateinit var renderer: GameRenderer
    private lateinit var world: GameWorld
    private lateinit var saveGame: SaveGame
    private lateinit var onlineClient: OnlineClient
    private var isOnline = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Force landscape and immersive mode
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        hideSystemUI()

        // Core game objects
        world = GameWorld(this)
        saveGame = SaveGame(this)
        onlineClient = OnlineClient()
        renderer = GameRenderer(this)
        renderer.setWorld(world)

        // Load saved state
        saveGame.load(world)

        // GLSurfaceView setup
        glView = object : GLSurfaceView(this) {
            init {
                setEGLContextClientVersion(2)
                setRenderer(renderer)
                renderMode = RENDERMODE_CONTINUOUSLY
            }
        }

        // UI overlay
        val root = FrameLayout(this)
        root.layoutParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        root.addView(glView)
        root.addView(createOverlay())
        setContentView(root)
    }

    private fun createOverlay(): View {
        val overlay = FrameLayout(this)
        overlay.layoutParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )

        // Joystick view (left side)
        val joystick = JoystickView(this) { x, y ->
            renderer.setInput(x, y, false)
        }
        val joystickParams = FrameLayout.LayoutParams(300, 300)
        joystickParams.leftMargin = 50
        joystickParams.bottomMargin = 50
        joystickParams.gravity = android.view.Gravity.START or android.view.Gravity.BOTTOM
        overlay.addView(joystick, joystickParams)

        // Button panel (right side)
        val buttonPanel = LinearLayout(this)
        buttonPanel.orientation = LinearLayout.VERTICAL
        val panelParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        )
        panelParams.rightMargin = 30
        panelParams.bottomMargin = 30
        panelParams.gravity = android.view.Gravity.END or android.view.Gravity.BOTTOM

        fun makeButton(text: String, onClick: () -> Unit): Button {
            val btn = Button(this)
            btn.text = text
            btn.setOnClickListener { onClick() }
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = 10
            btn.layoutParams = lp
            return btn
        }

        val attackBtn = makeButton("Attack") { world.attack() }
        val interactBtn = makeButton("Interact") { world.interact() }
        val inventoryBtn = makeButton("Inventory") { /* open inventory UI – omitted for brevity */ }
        val questBtn = makeButton("Quests") { /* open quest UI – omitted for brevity */ }
        val modeBtn = makeButton("Offline") {
            isOnline = !isOnline
            modeBtn.text = if (isOnline) "Online" else "Offline"
            if (isOnline) {
                onlineClient.connect("ws://example.com", "playerId")
            } else {
                onlineClient.disconnect()
            }
        }

        buttonPanel.addView(attackBtn)
        buttonPanel.addView(interactBtn)
        buttonPanel.addView(inventoryBtn)
        buttonPanel.addView(questBtn)
        buttonPanel.addView(modeBtn)
        overlay.addView(buttonPanel, panelParams)
        return overlay
    }

    private fun hideSystemUI() {
        WindowInsetsControllerCompat(window, window.decorView).let { controller ->
            controller.hide(WindowInsetsCompat.Type.systemBars())
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    override fun onResume() {
        super.onResume()
        glView.onResume()
        if (isOnline) {
            onlineClient.connect("ws://example.com", "playerId")
        }
    }

    override fun onPause() {
        super.onPause()
        if (isOnline) {
            onlineClient.disconnect()
        }
        saveGame.save(world)
        glView.onPause()
    }

    override fun onDestroy() {
        super.onDestroy()
        glView.queueEvent { renderer.release() }
    }

    // Simple joystick implementation
    private class JoystickView(context: Context, private val onMove: (Float, Float) -> Unit) : View(context) {
        private var centerX = 0f
        private var centerY = 0f
        private var radius = 0f
        private var pointerId = -1
        private var isActive = false

        init {
            isClickable = true
        }

        override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
            super.onSizeChanged(w, h, oldw, oldh)
            centerX = w / 2f
            centerY = h / 2f
            radius = (Math.min(w, h) / 2f) * 0.9f
        }

        override fun onTouchEvent(event: MotionEvent): Boolean {
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                    if (pointerId == -1) {
                        pointerId = event.getPointerId(event.actionIndex)
                        isActive = true
                    }
                }
                MotionEvent.ACTION_MOVE -> {
                    if (isActive) {
                        val index = event.findPointerIndex(pointerId)
                        if (index != -1) {
                            val dx = event.getX(index) - centerX
                            val dy = event.getY(index) - centerY
                            val distance = Math.hypot(dx.toDouble(), dy.toDouble()).toFloat()
                            val norm = if (distance > radius) radius else distance
                            val nx = (dx / radius).coerceIn(-1f, 1f)
                            val ny = (dy / radius).coerceIn(-1f, 1f)
                            onMove(nx, ny)
                        }
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                    if (event.getPointerId(event.actionIndex) == pointerId) {
                        pointerId = -1
                        isActive = false
                        onMove(0f, 0f)
                    }
                }
            }
            return true
        }
    }
}
