package com.example.mobilerpg

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class GameViewModel : ViewModel() {
    private val _player = MutableStateFlow(Player())
    val player: StateFlow<Player> = _player

    private val _enemy = MutableStateFlow(Enemy())
    val enemy: StateFlow<Enemy> = _enemy

    private val _message = MutableStateFlow("")
    val message: StateFlow<String> = _message

    fun attack() {
        val dmg = _player.value.attackPower
        val newEnemyHealth = (_enemy.value.health - dmg).coerceAtLeast(0)
        _enemy.value = _enemy.value.copy(health = newEnemyHealth)
        _message.value = "You dealt $dmg damage!"

        if (newEnemyHealth == 0) {
            _message.value = "Enemy defeated!"
        } else {
            enemyAttack()
        }
    }

    private fun enemyAttack() {
        viewModelScope.launch {
            delay(500) // simulate thinking time
            val dmg = _enemy.value.attackPower
            val newPlayerHealth = (_player.value.health - dmg).coerceAtLeast(0)
            _player.value = _player.value.copy(health = newPlayerHealth)
            _message.value = "Enemy dealt $dmg damage!"
            if (newPlayerHealth == 0) {
                _message.value = "You have been defeated."
            }
        }
    }

    fun reset() {
        _player.value = Player()
        _enemy.value = Enemy()
        _message.value = "New battle started."
    }

    fun syncOnline() {
        viewModelScope.launch {
            _message.value = "Syncing..."
            delay(1000) // pretend network delay
            _message.value = "Sync complete (placeholder)."
        }
    }
}