package com.nexus.rpg

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Bitmap.Config
import android.opengl.GLES20
import android.opengl.GLES20.GL_ARRAY_BUFFER
import android.opengl.GLES20.GL_ELEMENT_ARRAY_BUFFER
import android.opengl.GLES20.GL_FLOAT
import android.opengl.GLES20.GL_STATIC_DRAW
import android.opengl.GLES20.glBindBuffer
import android.opengl.GLES20.glBufferData
import android.opengl.GLES20.glDeleteBuffers
import android.opengl.GLES20.glDeleteProgram
import android.opengl.GLES20.glDeleteShader
import android.opengl.GLES20.glDrawElements
import android.opengl.GLES20.glEnableVertexAttribArray
import android.opengl.GLES20.glGenBuffers
import android.opengl.GLES20.glGenTextures
import android.opengl.GLES20.glGetAttribLocation
import android.opengl.GLES20.glGetUniformLocation
import android.opengl.GLES20.glLinkProgram
import android.opengl.GLES20.glShaderSource
import android.opengl.GLES20.glTexImage2D
import android.opengl.GLES20.glTexParameteri
import android.opengl.GLES20.glUniformMatrix4fv
import android.opengl.GLES20.glUniform1i
import android.opengl.GLES20.glUseProgram
import android.opengl.GLES20.glVertexAttribPointer
import android.opengl.GLES20.glViewport
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.ShortBuffer

class GameRenderer(private val context: Context) : GLSurfaceView.Renderer {
    // World reference
    private var world: GameWorld? = null
    // Input state
    private var inputX = 0f
    private var inputY = 0f
    private var inputAction = false

    // Matrices
    private val projectionMatrix = FloatArray(16)
    private val viewMatrix = FloatArray(16)
    private val modelMatrix = FloatArray(16)
    private val mvpMatrix = FloatArray(16)

    // Shader program and attribute/uniform locations
    private var program = 0
    private var aPositionLocation = 0
    private var aNormalLocation = 0
    private var aTexCoordLocation = 0
    private var uMVPMatrixLocation = 0
    private var uModelMatrixLocation = 0
    private var uViewMatrixLocation = 0
    private var uLightPosLocation = 0
    private var uTextureLocation = 0

    // Buffers
    private var vertexBufferId = 0
    private var indexBufferId = 0
    private var vertexCount = 0
    private var indexCount = 0

    // Texture
    private var textureId = 0

    // Timing
    private var lastTimeNanos = System.nanoTime()

    fun setWorld(world: GameWorld) {
        this.world = world
    }

    fun setInput(dx: Float, dy: Float, action: Boolean) {
        inputX = dx
        inputY = dy
        inputAction = action
    }

    override fun onSurfaceCreated(unused: javax.microedition.khronos.egl.EGLConfig?) {
        // Clear color and depth
        GLES20.glClearColor(0.1f, 0.1f, 0.2f, 1.0f)
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)

        // Compile shaders and link program
        val vertexShader = compileShader(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER_CODE)
        val fragmentShader = compileShader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER_CODE)
        program = linkProgram(vertexShader, fragmentShader)

        // Get attribute/uniform locations
        aPositionLocation = glGetAttribLocation(program, "aPosition")
        aNormalLocation = glGetAttribLocation(program, "aNormal")
        aTexCoordLocation = glGetAttribLocation(program, "aTexCoord")
        uMVPMatrixLocation = glGetUniformLocation(program, "uMVPMatrix")
        uModelMatrixLocation = glGetUniformLocation(program, "uModelMatrix")
        uViewMatrixLocation = glGetUniformLocation(program, "uViewMatrix")
        uLightPosLocation = glGetUniformLocation(program, "uLightPos")
        uTextureLocation = glGetUniformLocation(program, "uTexture")

        // Create simple cube geometry
        createCubeGeometry()

        // Load a procedural texture
        textureId = loadProceduralTexture()
    }

    override fun onSurfaceChanged(unused: javax.microedition.khronos.egl.EGLConfig?, width: Int, height: Int) {
        glViewport(0, 0, width, height)
        val ratio = width.toFloat() / height
        Matrix.frustumM(projectionMatrix, 0, -ratio, ratio, -1f, 1f, 1f, 100f)
        // Simple camera looking at origin from (0,5,10)
        Matrix.setLookAtM(viewMatrix, 0, 0f, 5f, 10f, 0f, 0f, 0f, 0f, 1f, 0f)
    }

    override fun onDrawFrame(unused: javax.microedition.khronos.opengles.GL10?) {
        // Time delta
        val now = System.nanoTime()
        val deltaSec = (now - lastTimeNanos) / 1_000_000_000f
        lastTimeNanos = now

        // Update world with input
        world?.move(inputX * deltaSec, inputY * deltaSec)
        if (inputAction) world?.attack()
        world?.update(deltaSec)

        // Clear buffers
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

        // Use shader program
        glUseProgram(program)

        // Bind texture
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, textureId)
        glUniform1i(uTextureLocation, 0)

        // Set matrices
        Matrix.setIdentityM(modelMatrix, 0)
        Matrix.multiplyMM(mvpMatrix, 0, viewMatrix, 0, modelMatrix, 0)
        Matrix.multiplyMM(mvpMatrix, 0, projectionMatrix, 0, mvpMatrix, 0)
        glUniformMatrix4fv(uMVPMatrixLocation, 1, false, mvpMatrix, 0)
        glUniformMatrix4fv(uModelMatrixLocation, 1, false, modelMatrix, 0)
        glUniformMatrix4fv(uViewMatrixLocation, 1, false, viewMatrix, 0)
        // Simple directional light
        GLES20.glUniform3f(uLightPosLocation, 0f, 10f, 10f)

        // Bind vertex buffer
        glBindBuffer(GL_ARRAY_BUFFER, vertexBufferId)
        glEnableVertexAttribArray(aPositionLocation)
        glVertexAttribPointer(aPositionLocation, 3, GL_FLOAT, false, 8 * 4, 0)
        glEnableVertexAttribArray(aNormalLocation)
        glVertexAttribPointer(aNormalLocation, 3, GL_FLOAT, false, 8 * 4, 3 * 4)
        glEnableVertexAttribArray(aTexCoordLocation)
        glVertexAttribPointer(aTexCoordLocation, 2, GL_FLOAT, false, 8 * 4, 6 * 4)

        // Bind index buffer and draw
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, indexBufferId)
        glDrawElements(GLES20.GL_TRIANGLES, indexCount, GLES20.GL_UNSIGNED_SHORT, 0)

        // Cleanup bindings
        glBindBuffer(GL_ARRAY_BUFFER, 0)
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0)

        // Let the world render its own meshes (if any)
        world?.render()
    }

    private fun compileShader(type: Int, source: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, source)
        GLES20.glCompileShader(shader)
        val compiled = IntArray(1)
        GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, compiled, 0)
        if (compiled[0] == 0) {
            val log = GLES20.glGetShaderInfoLog(shader)
            GLES20.glDeleteShader(shader)
            throw RuntimeException("Could not compile shader $type: $log")
        }
        return shader
    }

    private fun linkProgram(vertexShader: Int, fragmentShader: Int): Int {
        val prog = GLES20.glCreateProgram()
        GLES20.glAttachShader(prog, vertexShader)
        GLES20.glAttachShader(prog, fragmentShader)
        GLES20.glLinkProgram(prog)
        val linked = IntArray(1)
        GLES20.glGetProgramiv(prog, GLES20.GL_LINK_STATUS, linked, 0)
        if (linked[0] == 0) {
            val log = GLES20.glGetProgramInfoLog(prog)
            GLES20.glDeleteProgram(prog)
            throw RuntimeException("Could not link program: $log")
        }
        // Shaders can be deleted after linking
        glDeleteShader(vertexShader)
        glDeleteShader(fragmentShader)
        return prog
    }

    private fun createCubeGeometry() {
        // Positions (x,y,z), normals (x,y,z), texcoords (u,v) => 8 floats per vertex
        val vertices = floatArrayOf(
            // Front face
            -1f, -1f,  1f,  0f, 0f, 1f,  0f, 0f,
             1f, -1f,  1f,  0f, 0f, 1f,  1f, 0f,
             1f,  1f,  1f,  0f, 0f, 1f,  1f, 1f,
            -1f,  1f,  1f,  0f, 0f, 1f,  0f, 1f,
            // Back face
            -1f, -1f, -1f,  0f, 0f,-1f,  1f, 0f,
             1f, -1f, -1f,  0f, 0f,-1f,  0f, 0f,
             1f,  1f, -1f,  0f, 0f,-1f,  0f, 1f,
            -1f,  1f, -1f,  0f, 0f,-1f,  1f, 1f
        )
        val indices = shortArrayOf(
            0,1,2, 0,2,3, // front
            4,6,5, 4,7,6, // back
            0,4,5, 0,5,1, // bottom
            3,2,6, 3,6,7, // top
            1,5,6, 1,6,2, // right
            0,3,7, 0,7,4  // left
        )
        vertexCount = vertices.size / 8
        indexCount = indices.size

        // Allocate buffers
        val vb = IntArray(1)
        glGenBuffers(1, vb, 0)
        vertexBufferId = vb[0]
        glBindBuffer(GL_ARRAY_BUFFER, vertexBufferId)
        val vertexData = ByteBuffer.allocateDirect(vertices.size * 4)
            .order(ByteOrder.nativeOrder())
            .asFloatBuffer()
        vertexData.put(vertices).position(0)
        glBufferData(GL_ARRAY_BUFFER, vertices.size * 4, vertexData, GL_STATIC_DRAW)
        glBindBuffer(GL_ARRAY_BUFFER, 0)

        val ib = IntArray(1)
        glGenBuffers(1, ib, 0)
        indexBufferId = ib[0]
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, indexBufferId)
        val indexData = ByteBuffer.allocateDirect(indices.size * 2)
            .order(ByteOrder.nativeOrder())
            .asShortBuffer()
        indexData.put(indices).position(0)
        glBufferData(GL_ELEMENT_ARRAY_BUFFER, indices.size * 2, indexData, GL_STATIC_DRAW)
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0)
    }

    private fun loadProceduralTexture(): Int {
        val size = 64
        val bitmap = Bitmap.createBitmap(size, size, Config.ARGB_8888)
        for (y in 0 until size) {
            for (x in 0 until size) {
                val checker = ((x / 8) + (y / 8)) % 2 == 0
                val color = if (checker) 0xFFFFAA00.toInt() else 0xFF00AAFF.toInt()
                bitmap.setPixel(x, y, color)
            }
        }
        val buffer = ByteBuffer.allocateDirect(size * size * 4)
            .order(ByteOrder.nativeOrder())
        bitmap.copyPixelsToBuffer(buffer)
        buffer.position(0)
        val tex = IntArray(1)
        glGenTextures(1, tex, 0)
        val texId = tex[0]
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, size, size, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, buffer)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)
        bitmap.recycle()
        return texId
    }

    companion object {
        private const val VERTEX_SHADER_CODE = """
            uniform mat4 uMVPMatrix;
            uniform mat4 uModelMatrix;
            uniform mat4 uViewMatrix;
            attribute vec3 aPosition;
            attribute vec3 aNormal;
            attribute vec2 aTexCoord;
            varying vec3 vNormal;
            varying vec2 vTexCoord;
            varying vec3 vFragPos;
            void main() {
                vFragPos = vec3(uModelMatrix * vec4(aPosition, 1.0));
                vNormal = mat3(uModelMatrix) * aNormal;
                vTexCoord = aTexCoord;
                gl_Position = uMVPMatrix * vec4(aPosition, 1.0);
            }
        """
        private const val FRAGMENT_SHADER_CODE = """
            precision mediump float;
            uniform vec3 uLightPos;
            uniform sampler2D uTexture;
            varying vec3 vNormal;
            varying vec2 vTexCoord;
            varying vec3 vFragPos;
            void main() {
                vec3 norm = normalize(vNormal);
                vec3 lightDir = normalize(uLightPos - vFragPos);
                float diff = max(dot(norm, lightDir), 0.0);
                vec4 texColor = texture2D(uTexture, vTexCoord);
                vec3 ambient = 0.2 * texColor.rgb;
                vec3 diffuse = diff * texColor.rgb;
                gl_FragColor = vec4(ambient + diffuse, texColor.a);
            }
        """
    }
}
