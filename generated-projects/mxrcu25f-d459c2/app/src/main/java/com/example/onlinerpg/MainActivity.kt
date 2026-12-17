package com.example.onlinerpg

import android.app.AlertDialog
import android.os.Bundle
import android.widget.EditText
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.example.onlinerpg.databinding.ActivityMainBinding
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var api: ApiService
    private var playerId: String = ""
    private val players = mutableListOf<Player>()
    private lateinit var adapter: PlayerAdapter
    private var webSocket: WebSocket? = null
    private val gson = Gson()
    private val serverUrl = "http://10.0.2.2:3000" // Emulator localhost

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        setupApi()
        promptLogin()
        setupRecycler()
    }

    private fun setupApi() {
        val client = OkHttpClient.Builder().build()
        val retrofit = retrofit2.Retrofit.Builder()
            .baseUrl(serverUrl)
            .client(client)
            .addConverterFactory(retrofit2.converter.gson.GsonConverterFactory.create())
            .build()
        api = retrofit.create(ApiService::class.java)
    }

    private fun promptLogin() {
        val edit = EditText(this)
        AlertDialog.Builder(this)
            .setTitle(getString(R.string.enter_name))
            .setView(edit)
            .setCancelable(false)
            .setPositiveButton(getString(R.string.login)) { _, _ ->
                val name = edit.text.toString().trim()
                if (name.isNotEmpty()) {
                    login(name)
                } else {
                    promptLogin()
                }
            }
            .show()
    }

    private fun login(name: String) {
        lifecycleScope.launch {
            try {
                val response = api.login(LoginRequest(name))
                playerId = response.id
                startWebSocket()
                fetchPlayers()
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    private fun fetchPlayers() {
        lifecycleScope.launch {
            try {
                val resp = api.getPlayers()
                players.clear()
                players.addAll(resp.players)
                withContext(Dispatchers.Main) { adapter.updateList(players) }
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    private fun setupRecycler() {
        adapter = PlayerAdapter(players, { target -> attack(target) }, playerId)
        binding.recyclerView.layoutManager = LinearLayoutManager(this)
        binding.recyclerView.adapter = adapter
    }

    private fun attack(target: Player) {
        lifecycleScope.launch {
            try {
                api.attack(AttackRequest(attackerId = playerId, targetId = target.id))
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    private fun startWebSocket() {
        val request = Request.Builder().url("ws://10.0.2.2:3000/ws").build()
        webSocket = OkHttpClient().newWebSocket(request, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                handleWsMessage(text)
            }
            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                handleWsMessage(bytes.utf8())
            }
        })
    }

    private fun handleWsMessage(message: String) {
        val mapType = object : TypeToken<Map<String, Any>>() {}.type
        val map: Map<String, Any> = gson.fromJson(message, mapType)
        val type = map["type"] as? String ?: return
        if (type == "update") {
            val playerJson = gson.toJson(map["player"])
            val updatedPlayer = gson.fromJson(playerJson, Player::class.java)
            runOnUiThread {
                val idx = players.indexOfFirst { it.id == updatedPlayer.id }
                if (idx >= 0) players[idx] = updatedPlayer else players.add(updatedPlayer)
                adapter.updateList(players)
            }
        } else if (type == "full") {
            val playersJson = gson.toJson(map["players"])
            val listType = object : TypeToken<List<Player>>() {}.type
            val fullList: List<Player> = gson.fromJson(playersJson, listType)
            runOnUiThread {
                players.clear()
                players.addAll(fullList)
                adapter.updateList(players)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        webSocket?.close(1000, null)
    }
}
