package com.nexus.rpg

import okhttp3.*
import okio.ByteString
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

enum class ConnectionStatus { DISCONNECTED, CONNECTING, CONNECTED, RECONNECTING, FAILED }

class OnlineClient {
    private var webSocket: WebSocket? = null
    private val client = OkHttpClient.Builder()
        .pingInterval(30, TimeUnit.SECONDS)
        .build()
    private val isConnecting = AtomicBoolean(false)
    var status: ConnectionStatus = ConnectionStatus.DISCONNECTED
        private set
    val remotePlayers = mutableMapOf<String, RemotePlayer>()
    private var reconnectAttempts = 0
    private var roomId: String = ""
    private var playerId: String = ""

    fun connect(url: String, room: String) {
        if (isConnecting.getAndSet(true)) return
        status = ConnectionStatus.CONNECTING
        roomId = room
        val request = Request.Builder()
            .url(url)
            .addHeader("Room-Id", room)
            .build()
        webSocket = client.newWebSocket(request, socketListener)
    }

    fun sendState(x: Float, y: Float, direction: Float) {
        if (status != ConnectionStatus.CONNECTED) return
        val msg = "{\"type\":\"state\",\"id\":\"$playerId\",\"x\":$x,\"y\":$y,\"dir\":$direction}"
        webSocket?.send(msg)
    }

    fun disconnect() {
        webSocket?.close(1000, "Client disconnect")
        webSocket = null
        status = ConnectionStatus.DISCONNECTED
        isConnecting.set(false)
    }

    private val socketListener = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            status = ConnectionStatus.CONNECTED
            isConnecting.set(false)
            reconnectAttempts = 0
            playerId = generatePlayerId()
            val joinMsg = "{\"type\":\"join\",\"id\":\"$playerId\",\"room\":\"$roomId\"}"
            webSocket.send(joinMsg)
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            handleMessage(text)
        }

        override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
            handleMessage(bytes.utf8())
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(1000, null)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            status = ConnectionStatus.DISCONNECTED
            scheduleReconnect()
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            status = ConnectionStatus.FAILED
            scheduleReconnect()
        }
    }

    private fun handleMessage(message: String) {
        try {
            val map = jsonToMap(message)
            when (map["type"]) {
                "state" -> {
                    val id = map["id"] as? String ?: return
                    if (id == playerId) return
                    val x = (map["x"] as? Number)?.toFloat() ?: return
                    val y = (map["y"] as? Number)?.toFloat() ?: return
                    val dir = (map["dir"] as? Number)?.toFloat() ?: return
                    remotePlayers[id] = RemotePlayer(id, x, y, dir)
                }
                "leave" -> {
                    val id = map["id"] as? String ?: return
                    remotePlayers.remove(id)
                }
            }
        } catch (e: Exception) {
            // ignore malformed messages
        }
    }

    private fun scheduleReconnect() {
        if (status == ConnectionStatus.DISCONNECTED) return
        status = ConnectionStatus.RECONNECTING
        reconnectAttempts++
        val delay = (Math.min(30.0, Math.pow(2.0, reconnectAttempts.toDouble())) * 1000).toLong()
        thread {
            Thread.sleep(delay)
            val currentUrl = webSocket?.request()?.url?.toString() ?: return@thread
            connect(currentUrl, roomId)
        }
    }

    private fun generatePlayerId(): String = java.util.UUID.randomUUID().toString()

    private fun jsonToMap(json: String): Map<String, Any> {
        val result = mutableMapOf<String, Any>()
        var i = 0
        fun skipWhitespace() {
            while (i < json.length && json[i].isWhitespace()) i++
        }
        fun readString(): String {
            val sb = StringBuilder()
            i++ // skip opening quote
            while (i < json.length && json[i] != '"') {
                if (json[i] == '\\' && i + 1 < json.length) {
                    i++
                    sb.append(json[i])
                } else sb.append(json[i])
                i++
            }
            i++ // skip closing quote
            return sb.toString()
        }
        fun readNumber(): Number {
            val start = i
            while (i < json.length && (json[i].isDigit() || json[i] == '.' || json[i] == '-')) i++
            val numStr = json.substring(start, i)
            return if (numStr.contains('.')) numStr.toDouble() else numStr.toLong()
        }
        skipWhitespace()
        if (i >= json.length || json[i] != '{') return result
        i++
        while (i < json.length) {
            skipWhitespace()
            if (json[i] == '}') break
            val key = readString()
            skipWhitespace()
            i++ // skip colon
            skipWhitespace()
            val value: Any = when (json[i]) {
                '"' -> readString()
                in '0'..'9', '-', '.' -> readNumber()
                else -> throw IllegalArgumentException("Unsupported JSON value")
            }
            result[key] = value
            skipWhitespace()
            if (i < json.length && json[i] == ',') i++ else break
        }
        return result
    }
}

data class RemotePlayer(
    val id: String,
    var x: Float,
    var y: Float,
    var direction: Float
)
