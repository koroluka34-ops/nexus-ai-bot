package com.example.onlinerpg

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.AttributeSet
import android.view.SurfaceHolder
import android.view.SurfaceView

class GameView(context: Context, attrs: AttributeSet?) : SurfaceView(context, attrs), SurfaceHolder.Callback {
    private var thread: GameThread? = null
    private val paint = Paint()
    private var players: List<Player> = emptyList()

    init {
        holder.addCallback(this)
        paint.isAntiAlias = true
    }

    fun updatePlayers(newPlayers: List<Player>) {
        players = newPlayers
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        thread = GameThread(holder, this)
        thread?.running = true
        thread?.start()
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {}

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        var retry = true
        thread?.running = false
        while (retry) {
            try {
                thread?.join()
                retry = false
            } catch (e: InterruptedException) {
                // retry shutting down the thread
            }
        }
    }

    fun pause() {
        thread?.running = false
    }

    fun resume() {
        if (thread == null || !thread!!.isAlive) {
            thread = GameThread(holder, this)
            thread?.running = true
            thread?.start()
        }
    }

    fun render(canvas: Canvas) {
        canvas.drawColor(Color.BLACK)
        for (player in players) {
            paint.color = player.color
            canvas.drawCircle(player.x.toFloat(), player.y.toFloat(), 30f, paint)
        }
    }
}

private class GameThread(
    private val surfaceHolder: SurfaceHolder,
    private val gameView: GameView
) : Thread() {
    var running = false
    private val targetFPS = 60
    private val frameTime = (1000 / targetFPS).toLong()

    override fun run() {
        var canvas: Canvas?
        while (running) {
            val startTime = System.currentTimeMillis()
            canvas = null
            try {
                canvas = surfaceHolder.lockCanvas()
                synchronized(surfaceHolder) {
                    if (canvas != null) {
                        gameView.render(canvas)
                    }
                }
            } finally {
                if (canvas != null) {
                    surfaceHolder.unlockCanvasAndPost(canvas)
                }
            }
            val sleepTime = frameTime - (System.currentTimeMillis() - startTime)
            if (sleepTime > 0) {
                try { sleep(sleepTime) } catch (e: InterruptedException) { }
            }
        }
    }
}
