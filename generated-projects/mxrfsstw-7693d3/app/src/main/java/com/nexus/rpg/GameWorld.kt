package com.nexus.rpg

import android.content.Context
import android.opengl.GLES20
import android.opengl.Matrix
import kotlin.math.*

/**
 * Core game world handling player, NPCs, monsters, items, quests and rendering.
 * All logic runs offline; optional online sync can be performed via OnlineClient.
 */
class GameWorld(private val context: Context) {
    // ---------- Data structures ----------
    private data class Vec2(var x: Float = 0f, var y: Float = 0f) {
        fun add(dx: Float, dy: Float) { x += dx; y += dy }
        fun distanceTo(other: Vec2): Float = sqrt((x - other.x).pow(2) + (y - other.y).pow(2))
    }

    private open class Entity(var position: Vec2, var rotation: Float = 0f, val modelId: Int = 0) {
        var health: Int = 100
        var isAlive: Boolean = true
    }

    private class Player(position: Vec2) : Entity(position) {
        var xp: Int = 0
        var level: Int = 1
        val inventory = mutableListOf<Item>()
        fun gainXp(amount: Int) {
            xp += amount
            while (xp >= level * 100) {
                xp -= level * 100
                level++
            }
        }
    }

    private class NPC(position: Vec2, val name: String) : Entity(position) {
        var quest: Quest? = null
    }

    private class Monster(position: Vec2, val damage: Int = 10) : Entity(position) {
        var aggressionRange: Float = 5f
    }

    private data class Item(val id: Int, val name: String, val iconRes: Int)

    private data class Quest(val id: Int, val description: String, var completed: Boolean = false)

    private data class AABB(val min: Vec2, val max: Vec2) {
        fun contains(point: Vec2): Boolean =
            point.x >= min.x && point.x <= max.x && point.y >= min.y && point.y <= max.y
    }

    // ---------- World state ----------
    private val player = Player(Vec2(0f, 0f))
    private val npcs = mutableListOf<NPC>()
    private val monsters = mutableListOf<Monster>()
    private val items = mutableListOf<Item>()
    private val quests = mutableListOf<Quest>()
    private val obstacles = mutableListOf<AABB>()

    // Simple matrix stack for rendering
    private val viewMatrix = FloatArray(16)
    private val projMatrix = FloatArray(16)
    private val modelMatrix = FloatArray(16)

    init {
        // Populate world with a few static objects
        npcs.add(NPC(Vec2(3f, 2f), "Elder"))
        monsters.add(Monster(Vec2(-4f, -1f)))
        obstacles.add(AABB(Vec2(-2f, -2f), Vec2(-1f, -1f))) // rock
        quests.add(Quest(1, "Collect 3 herbs from the forest"))
        // Assign quest to elder
        npcs.firstOrNull { it.name == "Elder" }?.quest = quests.first()
    }

    // ---------- Public API ----------
    fun update(deltaTime: Float) {
        // Update monsters AI (simple wander and chase)
        for (monster in monsters) {
            if (!monster.isAlive) continue
            val distance = monster.position.distanceTo(player.position)
            if (distance < monster.aggressionRange) {
                // Move towards player
                val dirX = player.position.x - monster.position.x
                val dirY = player.position.y - monster.position.y
                val len = sqrt(dirX * dirX + dirY * dirY)
                if (len > 0.01f) {
                    monster.position.add((dirX / len) * deltaTime * 1.5f, (dirY / len) * deltaTime * 1.5f)
                }
            } else {
                // Random wander
                val angle = (Math.random() * 2 * Math.PI).toFloat()
                monster.position.add(cos(angle) * deltaTime * 0.5f, sin(angle) * deltaTime * 0.5f)
            }
        }
        // Simple quest progress (e.g., auto‑complete when player reaches a point)
        quests.firstOrNull { !it.completed && player.position.distanceTo(Vec2(5f, 5f)) < 2f }?.let { it.completed = true }
    }

    fun move(dx: Float, dy: Float) {
        // Apply movement with collision against obstacles
        val newPos = Vec2(player.position.x + dx, player.position.y + dy)
        for (obs in obstacles) {
            if (obs.contains(newPos)) return // cancel movement on collision
        }
        player.position = newPos
    }

    fun attack() {
        // Damage first monster within 2 units
        val target = monsters.firstOrNull { it.isAlive && it.position.distanceTo(player.position) <= 2f }
        target?.let {
            it.health -= 30
            if (it.health <= 0) {
                it.isAlive = false
                player.gainXp(20)
            }
        }
    }

    fun interact() {
        // Talk to nearest NPC within 2 units
        val npc = npcs.firstOrNull { it.position.distanceTo(player.position) <= 2f }
        npc?.let {
            it.quest?.let { quest ->
                if (!quest.completed) {
                    // Simple dialogue: give quest description
                    // In a real game this would trigger UI; here we just mark as accepted
                    // No‑op because quest already exists
                }
            }
        }
    }

    fun render() {
        // Set up basic orthographic projection for a top‑down view
        Matrix.setIdentityM(viewMatrix, 0)
        Matrix.orthoM(projMatrix, 0, -10f, 10f, -10f, 10f, -1f, 1f)
        // Render terrain (simple grid)
        drawGrid()
        // Render obstacles as cubes
        for (obs in obstacles) {
            val centerX = (obs.min.x + obs.max.x) / 2f
            val centerY = (obs.min.y + obs.max.y) / 2f
            drawCube(centerX, centerY, 0f, 0.6f, 0.4f, 0.2f)
        }
        // Render NPCs
        for (npc in npcs) {
            if (npc.isAlive) drawCube(npc.position.x, npc.position.y, 0f, 0f, 0.8f, 0f)
        }
        // Render monsters
        for (monster in monsters) {
            if (monster.isAlive) drawCube(monster.position.x, monster.position.y, 0f, 0.8f, 0f, 0f)
        }
        // Render player as a white cube
        drawCube(player.position.x, player.position.y, 0f, 1f, 1f, 1f)
    }

    // ---------- Helper rendering functions ----------
    private fun drawGrid() {
        // Simple lines forming a grid; using GL_LINES
        val size = 10
        val step = 1f
        GLES20.glLineWidth(1f)
        for (i in -size..size) {
            // vertical lines
            drawLine(i * step, -size * step, 0f, i * step, size * step, 0f, 0.3f, 0.3f, 0.3f)
            // horizontal lines
            drawLine(-size * step, i * step, 0f, size * step, i * step, 0f, 0.3f, 0.3f, 0.3f)
        }
    }

    private fun drawLine(x1: Float, y1: Float, z1: Float, x2: Float, y2: Float, z2: Float, r: Float, g: Float, b: Float) {
        val vertices = floatArrayOf(
            x1, y1, z1,
            x2, y2, z2
        )
        val vertexBuffer = java.nio.ByteBuffer.allocateDirect(vertices.size * 4).order(java.nio.ByteOrder.nativeOrder()).asFloatBuffer()
        vertexBuffer.put(vertices).position(0)
        val vertexShader = "attribute vec4 aPos;uniform mat4 uMVP;void main(){gl_Position=uMVP*aPos;}"
        val fragmentShader = "precision mediump float;uniform vec4 uColor;void main(){gl_FragColor=uColor;}"
        val program = compileProgram(vertexShader, fragmentShader)
        GLES20.glUseProgram(program)
        val posHandle = GLES20.glGetAttribLocation(program, "aPos")
        val mvpHandle = GLES20.glGetUniformLocation(program, "uMVP")
        val colorHandle = GLES20.glGetUniformLocation(program, "uColor")
        val mvp = FloatArray(16)
        Matrix.multiplyMM(mvp, 0, projMatrix, 0, viewMatrix, 0)
        GLES20.glUniformMatrix4fv(mvpHandle, 1, false, mvp, 0)
        GLES20.glUniform4f(colorHandle, r, g, b, 1f)
        GLES20.glEnableVertexAttribArray(posHandle)
        GLES20.glVertexAttribPointer(posHandle, 3, GLES20.GL_FLOAT, false, 0, vertexBuffer)
        GLES20.glDrawArrays(GLES20.GL_LINES, 0, 2)
        GLES20.glDisableVertexAttribArray(posHandle)
        GLES20.glDeleteProgram(program)
    }

    private fun drawCube(cx: Float, cy: Float, cz: Float, r: Float, g: Float, b: Float) {
        // Cube vertices centered at (cx,cy,cz) with size 0.5
        val s = 0.25f
        val verts = floatArrayOf(
            // Front face
            cx - s, cy - s, cz + s, cx + s, cy - s, cz + s, cx + s, cy + s, cz + s,
            cx - s, cy - s, cz + s, cx + s, cy + s, cz + s, cx - s, cy + s, cz + s,
            // Back face
            cx - s, cy - s, cz - s, cx + s, cy + s, cz - s, cx + s, cy - s, cz - s,
            cx - s, cy - s, cz - s, cx - s, cy + s, cz - s, cx + s, cy + s, cz - s,
            // Left face
            cx - s, cy - s, cz - s, cx - s, cy - s, cz + s, cx - s, cy + s, cz + s,
            cx - s, cy - s, cz - s, cx - s, cy + s, cz + s, cx - s, cy + s, cz - s,
            // Right face
            cx + s, cy - s, cz - s, cx + s, cy + s, cz + s, cx + s, cy - s, cz + s,
            cx + s, cy - s, cz - s, cx + s, cy + s, cz - s, cx + s, cy + s, cz + s,
            // Top face
            cx - s, cy + s, cz - s, cx - s, cy + s, cz + s, cx + s, cy + s, cz + s,
            cx - s, cy + s, cz - s, cx + s, cy + s, cz + s, cx + s, cy + s, cz - s,
            // Bottom face
            cx - s, cy - s, cz - s, cx + s, cy - s, cz + s, cx - s, cy - s, cz + s,
            cx - s, cy - s, cz - s, cx + s, cy - s, cz - s, cx + s, cy - s, cz + s
        )
        val vertexBuffer = java.nio.ByteBuffer.allocateDirect(verts.size * 4).order(java.nio.ByteOrder.nativeOrder()).asFloatBuffer()
        vertexBuffer.put(verts).position(0)
        val vertexShader = "attribute vec4 aPos;uniform mat4 uMVP;void main(){gl_Position=uMVP*aPos;}"
        val fragmentShader = "precision mediump float;uniform vec4 uColor;void main(){gl_FragColor=uColor;}"
        val program = compileProgram(vertexShader, fragmentShader)
        GLES20.glUseProgram(program)
        val posHandle = GLES20.glGetAttribLocation(program, "aPos")
        val mvpHandle = GLES20.glGetUniformLocation(program, "uMVP")
        val colorHandle = GLES20.glGetUniformLocation(program, "uColor")
        val mvp = FloatArray(16)
        Matrix.multiplyMM(mvp, 0, projMatrix, 0, viewMatrix, 0)
        GLES20.glUniformMatrix4fv(mvpHandle, 1, false, mvp, 0)
        GLES20.glUniform4f(colorHandle, r, g, b, 1f)
        GLES20.glEnableVertexAttribArray(posHandle)
        GLES20.glVertexAttribPointer(posHandle, 3, GLES20.GL_FLOAT, false, 0, vertexBuffer)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, verts.size / 3)
        GLES20.glDisableVertexAttribArray(posHandle)
        GLES20.glDeleteProgram(program)
    }

    private fun compileProgram(vsSource: String, fsSource: String): Int {
        fun compile(type: Int, source: String): Int {
            val shader = GLES20.glCreateShader(type)
            GLES20.glShaderSource(shader, source)
            GLES20.glCompileShader(shader)
            return shader
        }
        val vertexShader = compile(GLES20.GL_VERTEX_SHADER, vsSource)
        val fragmentShader = compile(GLES20.GL_FRAGMENT_SHADER, fsSource)
        val program = GLES20.glCreateProgram()
        GLES20.glAttachShader(program, vertexShader)
        GLES20.glAttachShader(program, fragmentShader)
        GLES20.glLinkProgram(program)
        GLES20.glDeleteShader(vertexShader)
        GLES20.glDeleteShader(fragmentShader)
        return program
    }
}
