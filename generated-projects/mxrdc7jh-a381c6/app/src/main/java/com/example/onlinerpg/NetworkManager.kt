package com.example.onlinerpg

import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import okhttp3.*
import okio.ByteString
import org.json.JSONArray
import org.json.JSONObject
import java.util.*

object NetworkManager {
    private const val TAG = "NetworkManager"
    // Change this address if you run the server elsewhere.
    private const val SERVER_URL = "ws://10.0.2.2:8080"
    private var webSocket: WebSocket? = null
    var playerId: String? = null
    var onStateUpdate: ((List<Player>) -> Unit)? = null
    private val client = OkHttpClient()

    fun connect() {
        val request = Request.Builder().url(SERVER_URL).build()
        webSocket = client.newWebSocket(request, socketListener)
        // client.dispatcher.executorService.shutdown() // not shutting down to keep connection alive
    }

    fun sendMove(direction: String) {
        val msg = JSONObject()
        msg.put("type", "move")
        msg.put("direction", direction)
        webSocket?.send(msg.toString())
    }

    private val socketListener = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            Log.d(TAG, "WebSocket opened")
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            handleMessage(text)
        }

        override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
            handleMessage(bytes.utf8())
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            Log.d(TAG, "WebSocket closing: $reason")
            webSocket.close(1000, null)
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            Log.e(TAG, "WebSocket failure", t)
        }
    }

    private fun handleMessage(message: String) {
        try {
            val json = JSONObject(message)
            when (json.getString("type")) {
                "init" -> {
                    playerId = json.getString("id")
                    Log.d(TAG, "Received init with id=$playerId")
                }
                "state" -> {
                    val arr = json.getJSONArray("players")
                    val list = mutableListOf<Player>()
                    for (i in 0 until arr.length()) {
                        val obj = arr.getJSONObject(i)
                        val id = obj.getString("id")
                        val x = obj.getInt("x")
                        val y = obj.getInt("y")
                        val colorInt = Color.parseColor(obj.getString("color"))
                        list.add(Player(id, x, y, colorInt))
                    }
                    // Update UI on main thread
                    CoroutineScope(Dispatchers.Main).launch {
                        onStateUpdate?.invoke(list)
                    }
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse message: $message", e)
        }
    }
}
