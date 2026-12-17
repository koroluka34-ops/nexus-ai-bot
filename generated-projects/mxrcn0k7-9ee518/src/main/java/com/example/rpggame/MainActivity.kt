package com.example.rpggame

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import okhttp3.*
import java.io.IOException
import java.util.*

class MainActivity : ComponentActivity() {
    private val client = OkHttpClient()
    // 10.0.2.2 is the host loopback address from the Android emulator.
    private val serverUrl = "http://10.0.2.2:3000"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { RPGGameApp() }
    }

    @Composable
    fun RPGGameApp() {
        var status by remember { mutableStateOf("Connecting…") }
        var position by remember { mutableStateOf(Pair(0, 0)) }
        val playerId = remember { UUID.randomUUID().toString() }
        val scope = rememberCoroutineScope()

        // Initial fetch of the player state
        LaunchedEffect(Unit) {
            fetchStatus(playerId) { pos, msg ->
                position = pos
                status = msg
            }
        }

        Scaffold(
            topBar = { TopAppBar(title = { Text("Simple Online RPG") }) }
        ) { padding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(16.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("Status: $status")
                Spacer(Modifier.height(8.dp))
                Text("Position: (${position.first}, ${position.second})")
                Spacer(Modifier.height(16.dp))
                Row {
                    Button(onClick = {
                        scope.launch { move(playerId, "up") { pos, msg ->
                            position = pos; status = msg }
                        }
                    }) { Text("Up") }
                    Spacer(Modifier.width(8.dp))
                    Button(onClick = {
                        scope.launch { move(playerId, "down") { pos, msg ->
                            position = pos; status = msg }
                        }
                    }) { Text("Down") }
                    Spacer(Modifier.width(8.dp))
                    Button(onClick = {
                        scope.launch { move(playerId, "left") { pos, msg ->
                            position = pos; status = msg }
                        }
                    }) { Text("Left") }
                    Spacer(Modifier.width(8.dp))
                    Button(onClick = {
                        scope.launch { move(playerId, "right") { pos, msg ->
                            position = pos; status = msg }
                        }
                    }) { Text("Right") }
                }
            }
        }
    }

    private fun fetchStatus(playerId: String, callback: (Pair<Int, Int>, String) -> Unit) {
        val request = Request.Builder()
            .url("$serverUrl/status?playerId=$playerId")
            .build()
        client.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                callback(Pair(0, 0), "Failed: ${e.message}")
            }
            override fun onResponse(call: Call, response: Response) {
                response.use {
                    if (!it.isSuccessful) {
                        callback(Pair(0, 0), "Error ${it.code}")
                        return
                    }
                    val body = it.body?.string() ?: ""
                    val parts = body.split(",")
                    if (parts.size == 2) {
                        val x = parts[0].toIntOrNull() ?: 0
                        val y = parts[1].toIntOrNull() ?: 0
                        callback(Pair(x, y), "Connected")
                    } else {
                        callback(Pair(0, 0), "Invalid response")
                    }
                }
            }
        })
    }

    private suspend fun move(playerId: String, direction: String, callback: (Pair<Int, Int>, String) -> Unit) {
        val json = """{\"playerId\":\"$playerId\",\"direction\":\"$direction\"}"""
        val body = RequestBody.create(MediaType.get("application/json; charset=utf-8"), json)
        val request = Request.Builder()
            .url("$serverUrl/move")
            .post(body)
            .build()
        client.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                callback(Pair(0, 0), "Failed: ${e.message}")
            }
            override fun onResponse(call: Call, response: Response) {
                response.use {
                    if (!it.isSuccessful) {
                        callback(Pair(0, 0), "Error ${it.code}")
                        return
                    }
                    val resp = it.body?.string() ?: ""
                    val parts = resp.split(",")
                    if (parts.size == 2) {
                        val x = parts[0].toIntOrNull() ?: 0
                        val y = parts[1].toIntOrNull() ?: 0
                        callback(Pair(x, y), "Moved $direction")
                    } else {
                        callback(Pair(0, 0), "Invalid response")
                    }
                }
            }
        })
    }
}