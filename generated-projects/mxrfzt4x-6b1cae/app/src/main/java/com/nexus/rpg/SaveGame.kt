package com.nexus.rpg

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Handles persisting and restoring the game state using SharedPreferences.
 * The data is stored as a JSON string to keep the implementation simple and
 * independent from any external serialization library.
 */
class SaveGame(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("save_game", Context.MODE_PRIVATE)

    /**
     * Saves the current state of the provided [GameWorld] into SharedPreferences.
     */
    fun save(world: GameWorld) {
        val json = JSONObject().apply {
            put("posX", world.posX)
            put("posY", world.posY)
            put("health", world.health)
            put("xp", world.xp)
            put("level", world.level)
            put("inventory", JSONArray(world.inventory))
            put("quests", JSONArray(world.quests))
        }
        prefs.edit().putString(KEY_DATA, json.toString()).apply()
    }

    /**
     * Loads a previously saved state into the provided [GameWorld].
     * If no saved data exists, the method leaves the world unchanged.
     */
    fun load(world: GameWorld) {
        val dataString = prefs.getString(KEY_DATA, null) ?: return
        try {
            val json = JSONObject(dataString)
            world.posX = json.optDouble("posX", world.posX.toDouble()).toFloat()
            world.posY = json.optDouble("posY", world.posY.toDouble()).toFloat()
            world.health = json.optInt("health", world.health)
            world.xp = json.optInt("xp", world.xp)
            world.level = json.optInt("level", world.level)
            world.inventory.clear()
            json.optJSONArray("inventory")?.let { arr ->
                for (i in 0 until arr.length()) {
                    world.inventory.add(arr.getString(i))
                }
            }
            world.quests.clear()
            json.optJSONArray("quests")?.let { arr ->
                for (i in 0 until arr.length()) {
                    world.quests.add(arr.getString(i))
                }
            }
        } catch (e: Exception) {
            // Corrupted data – ignore and keep current world state.
        }
    }

    companion object {
        private const val KEY_DATA = "game_state"
    }
}
