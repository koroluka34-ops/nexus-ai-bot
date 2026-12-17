package com.example.mobilerpg.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.mobilerpg.GameViewModel
import kotlinx.coroutines.flow.collectAsState

@Composable
fun GameScreen(viewModel: GameViewModel) {
    val player by viewModel.player.collectAsState()
    val enemy by viewModel.enemy.collectAsState()
    val message by viewModel.message.collectAsState()

    Scaffold(
        topBar = {
            TopAppBar(title = { Text("Simple RPG") })
        },
        content = { padding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                HealthBar(name = "Player", health = player.health, maxHealth = 100)
                HealthBar(name = "Enemy", health = enemy.health, maxHealth = 100)

                Text(text = message, style = MaterialTheme.typography.bodyMedium)

                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(onClick = { viewModel.attack() }, enabled = player.health > 0 && enemy.health > 0) {
                        Text("Attack")
                    }
                    Button(onClick = { viewModel.reset() }) {
                        Text("Reset")
                    }
                    Button(onClick = { viewModel.syncOnline() }) {
                        Text("Sync")
                    }
                }
            }
        }
    )
}

@Composable
fun HealthBar(name: String, health: Int, maxHealth: Int) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text("$name HP: $health / $maxHealth")
        LinearProgressIndicator(
            progress = health / maxHealth.toFloat(),
            modifier = Modifier
                .fillMaxWidth()
                .height(12.dp)
        )
    }
}
