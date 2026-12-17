package com.nexus.rpg

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Handles persisting and restoring the game state using SharedPreferences.
 * The state is stored as a JSON string containing position, health, XP, level,
 * inventory and active quests.
 */
class SaveGame(private val context: Context) {
    private val prefs = context.getSharedPreferences("save_game", Context.MODE_PRIVATE)

    /** Saves the current state of the provided [world] into SharedPreferences. */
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
        prefs.edit().putString("state", json.toString()).apply()
    }

    /** Loads a previously saved state into the provided [world].
     *  If no saved data exists, the method returns silently.
     */
    fun load(world: GameWorld) {
        val saved = prefs.getString("state", null) ?: return
        try {
            val json = JSONObject(saved)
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
        } catch (_: Exception) {
            // Corrupted or incompatible data – ignore and keep current world state.
        }
    }
}
