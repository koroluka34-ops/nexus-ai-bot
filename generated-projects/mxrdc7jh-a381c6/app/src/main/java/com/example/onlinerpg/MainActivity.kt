package com.example.onlinerpg

import android.os.Bundle
import android.view.View
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {
    private lateinit var gameView: GameView
    private val network = NetworkManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        gameView = findViewById(R.id.gameView)
        // Connect to server
        CoroutineScope(Dispatchers.IO).launch { network.connect() }
        // Setup button listeners
        findViewById<View>(R.id.btnUp).setOnClickListener { network.sendMove("up") }
        findViewById<View>(R.id.btnDown).setOnClickListener { network.sendMove("down") }
        findViewById<View>(R.id.btnLeft).setOnClickListener { network.sendMove("left") }
        findViewById<View>(R.id.btnRight).setOnClickListener { network.sendMove("right") }
        // Pass player updates to the view
        network.onStateUpdate = { players ->
            gameView.updatePlayers(players)
        }
    }

    override fun onPause() {
        super.onPause()
        gameView.pause()
    }

    override fun onResume() {
        super.onResume()
        gameView.resume()
    }
}
