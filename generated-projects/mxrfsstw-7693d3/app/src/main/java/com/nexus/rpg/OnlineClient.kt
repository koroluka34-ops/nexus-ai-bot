package com.nexus.rpg

import android.os.Handler
import android.os.Looper
import okhttp3.*
import okio.ByteString
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Simple WebSocket client used by the RPG to synchronize player state with a remote server.
 * It never blocks the main thread – all networking runs on OkHttp's internal dispatcher.
 * Offline mode works without any network connection; the client will stay DISCONNECTED.
 */
class OnlineClient {
    /** Connection status observable by the UI or GameWorld. */
    enum class ConnectionStatus { DISCONNECTED, CONNECTING, CONNECTED, RECONNECTING }

    /** Minimal player state that is sent to / received from the server. */
    data class PlayerState(val x: Float, val y: Float, val rotation: Float)

    /** Current connection status – thread‑safe read/write. */
    @Volatile
    var status: ConnectionStatus = ConnectionStatus.DISCONNECTED
        private set

    /** Map of remote playerId → latest known state. */
    val remotePlayers: MutableMap<String, PlayerState> = mutableMapOf()
        private set

    private var client: OkHttpClient? = null
    private var webSocket: WebSocket? = null
    private var serverUrl: String = ""
    private var roomId: String = ""
    private val isManualClose = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())

    /**
     * Connects to the given WebSocket endpoint and joins the specified room.
     * @param url Base wss:// or ws:// URL of the backend (e.g. "wss://example.com/game")
     * @param room Identifier of the room to join – will be sent as a JSON message after the socket opens.
     */
    fun connect(url: String, room: String) {
        if (status == ConnectionStatus.CONNECTED || status == ConnectionStatus.CONNECTING) return
        serverUrl = url
        roomId = room
        isManualClose.set(false)
        status = ConnectionStatus.CONNECTING
        client = OkHttpClient.Builder()
            .pingInterval(15, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
        val request = Request.Builder()
            .url(serverUrl)
            .build()
        webSocket = client?.newWebSocket(request, socketListener)
    }

    /** Sends the local player's state to the server. */
    fun sendState(x: Float, y: Float, rotation: Float) {
        if (status != ConnectionStatus.CONNECTED) return
        val json = "{\"type\":\"state\",\"room\":\"$roomId\",\"payload\":{\"x\":$x,\"y\":$y,\"rot\":$rotation}}"
        webSocket?.send(json)
    }

    /** Gracefully closes the connection. */
    fun disconnect() {
        isManualClose.set(true)
        webSocket?.close(1000, "Client disconnect")
        client?.dispatcher.executorService.shutdown()
        status = ConnectionStatus.DISCONNECTED
    }

    /** Internal listener handling incoming messages and reconnection logic. */
    private val socketListener = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            status = ConnectionStatus.CONNECTED
            // Join the room immediately after connection.
            val joinMsg = "{\"type\":\"join\",\"room\":\"$roomId\"}"
            webSocket.send(joinMsg)
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            // Expected format: {"type":"state","playerId":"abc","payload":{"x":..,"y":..,"rot":..}}
            try {
                val map = parseJson(text)
                if (map["type"] == "state") {
                    val playerId = map["playerId"] as? String ?: return
                    val payload = map["payload"] as? Map<*, *> ?: return
                    val x = (payload["x"] as Number).toFloat()
                    val y = (payload["y"] as Number).toFloat()
                    val rot = (payload["rot"] as Number).toFloat()
                    synchronized(remotePlayers) {
                        remotePlayers[playerId] = PlayerState(x, y, rot)
                    }
                }
            } catch (e: Exception) {
                // Malformed message – ignore.
            }
        }

        override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
            // Binary messages are not used.
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(1000, null)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            if (!isManualClose.get()) scheduleReconnect()
            status = ConnectionStatus.DISCONNECTED
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            if (!isManualClose.get()) scheduleReconnect()
            status = ConnectionStatus.DISCONNECTED
        }
    }

    /** Simple JSON parser limited to the structures we emit/receive – avoids pulling in a heavy library. */
    private fun parseJson(json: String): Map<String, Any> {
        // Very naive implementation using org.json (available on Android).
        val obj = org.json.JSONObject(json)
        val result = mutableMapOf<String, Any>()
        obj.keys().forEach { key ->
            val value = obj.get(key)
            result[key] = when (value) {
                is org.json.JSONObject -> jsonObjectToMap(value)
                else -> value
            }
        }
        return result
    }

    private fun jsonObjectToMap(jsonObj: org.json.JSONObject): Map<String, Any> {
        val map = mutableMapOf<String, Any>()
        jsonObj.keys().forEach { k ->
            val v = jsonObj.get(k)
            map[k] = when (v) {
                is org.json.JSONObject -> jsonObjectToMap(v)
                else -> v
            }
        }
        return map
    }

    /** Schedules a reconnection attempt with exponential back‑off (max 30 s). */
    private fun scheduleReconnect() {
        if (isManualClose.get()) return
        status = ConnectionStatus.RECONNECTING
        var delay = 2000L // start with 2 s
        fun attempt() {
            if (isManualClose.get()) return
            connect(serverUrl, roomId)
            // If still not connected after a short period, increase delay.
            mainHandler.postDelayed({
                if (status != ConnectionStatus.CONNECTED) {
                    delay = (delay * 2).coerceAtMost(30_000L)
                    mainHandler.postDelayed({ attempt() }, delay)
                }
            }, 3000L)
        }
        mainHandler.postDelayed({ attempt() }, delay)
    }
}
