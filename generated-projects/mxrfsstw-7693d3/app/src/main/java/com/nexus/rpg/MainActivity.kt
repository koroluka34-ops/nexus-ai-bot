package com.nexus.rpg

import android.content.pm.ActivityInfo
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.os.Handler
import android.util.TypedValue
import android.view.*
import android.widget.*
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.sqrt

class MainActivity : AppCompatActivity() {

    private lateinit var glView: GLSurfaceView
    private lateinit var gameWorld: GameWorld
    private lateinit var gameRenderer: GameRenderer
    private lateinit var saveGame: SaveGame
    private lateinit var onlineClient: OnlineClient

    private var joystickPointerId = -1
    private var joystickCenterX = 0f
    private var joystickCenterY = 0f
    private val joystickRadius = 200f // pixels

    private var lastDx = 0f
    private var lastDy = 0f
    private var actionButtonPressed = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Landscape immersive mode
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        // Core components
        gameWorld = GameWorld(this)
        gameRenderer = GameRenderer(this)
        gameRenderer.setWorld(gameWorld)
        saveGame = SaveGame(this)
        onlineClient = OnlineClient()
        saveGame.load(gameWorld)

        // GLSurfaceView setup
        glView = GLSurfaceView(this).apply {
            setEGLContextClientVersion(2)
            setRenderer(gameRenderer)
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        }

        // Root layout
        val root = FrameLayout(this)
        root.addView(glView)

        // Joystick overlay
        val joystickView = View(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setOnTouchListener { _, event -> handleJoystick(event) }
        }
        root.addView(joystickView)

        // Button size in dp
        val buttonSize = TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            64f,
            resources.displayMetrics
        ).toInt()

        // Attack button
        val attackBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_media_play)
            layoutParams = FrameLayout.LayoutParams(buttonSize, buttonSize, Gravity.END or Gravity.BOTTOM).apply {
                marginEnd = 32
                bottomMargin = 32
            }
            setOnClickListener { gameWorld.attack() }
        }
        root.addView(attackBtn)

        // Interact button
        val interactBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_input_add)
            layoutParams = FrameLayout.LayoutParams(buttonSize, buttonSize, Gravity.END or Gravity.BOTTOM).apply {
                marginEnd = 32
                bottomMargin = buttonSize + 48
            }
            setOnClickListener { gameWorld.interact() }
        }
        root.addView(interactBtn)

        // HUD layout
        val hud = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.START or Gravity.TOP
            ).apply {
                marginStart = 16
                topMargin = 16
            }
        }
        val hpView = TextView(this).apply { text = "HP: 0" }
        val xpView = TextView(this).apply { text = "XP: 0" }
        hud.addView(hpView)
        hud.addView(xpView)
        root.addView(hud)

        // Online/offline switch
        val modeSwitch = Switch(this).apply {
            text = "Online"
            isChecked = false
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.START or Gravity.BOTTOM
            ).apply {
                marginStart = 16
                bottomMargin = 16
            }
            setOnCheckedChangeListener { _, isChecked ->
                if (isChecked) {
                    onlineClient.connect("ws://example.com:8080", "player")
                } else {
                    onlineClient.disconnect()
                }
            }
        }
        root.addView(modeSwitch)

        setContentView(root)

        // HUD updater
        val handler = Handler(mainLooper)
        val hudUpdater = object : Runnable {
            override fun run() {
                hpView.text = "HP: ${gameWorld.playerHp}"
                xpView.text = "XP: ${gameWorld.playerXp}"
                handler.postDelayed(this, 500)
            }
        }
        handler.post(hudUpdater)
    }

    private fun handleJoystick(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                if (joystickPointerId == -1) {
                    joystickPointerId = event.getPointerId(event.actionIndex)
                    joystickCenterX = event.getX(event.actionIndex)
                    joystickCenterY = event.getY(event.actionIndex)
                }
            }
            MotionEvent.ACTION_MOVE -> {
                val index = event.findPointerIndex(joystickPointerId)
                if (index != -1) {
                    val dx = event.getX(index) - joystickCenterX
                    val dy = event.getY(index) - joystickCenterY
                    val distance = sqrt(dx * dx + dy * dy)
                    val clamped = if (distance > joystickRadius) joystickRadius else distance
                    val normX = if (distance != 0f) (dx / distance) * (clamped / joystickRadius) else 0f
                    val normY = if (distance != 0f) (dy / distance) * (clamped / joystickRadius) else 0f
                    lastDx = normX
                    lastDy = normY
                    gameRenderer.setInput(lastDx, lastDy, actionButtonPressed)
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                if (event.getPointerId(event.actionIndex) == joystickPointerId) {
                    joystickPointerId = -1
                    lastDx = 0f
                    lastDy = 0f
                    gameRenderer.setInput(0f, 0f, false)
                }
            }
        }
        return true
    }

    override fun onResume() {
        super.onResume()
        glView.onResume()
    }

    override fun onPause() {
        super.onPause()
        glView.onPause()
        saveGame.save(gameWorld)
        if (onlineClient.status) {
            onlineClient.disconnect()
        }
    }
}
