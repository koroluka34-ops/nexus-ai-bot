package com.nexus.rpg

import android.content.Context
import android.opengl.GLES20
import kotlin.math.sqrt
import kotlin.random.Random

class GameWorld(private val context: Context) {

    // Player state
    var playerX = 0f
    var playerY = 0f
    var playerZ = 0f
    var playerHealth = 100
    var playerXP = 0
    var playerLevel = 1

    // Inventory
    private val inventory = mutableListOf<Item>()

    // Quests
    private val activeQuests = mutableListOf<Quest>()
    private val completedQuests = mutableListOf<Quest>()

    // World entities
    private val npcs = mutableListOf<NPC>()
    private val monsters = mutableListOf<Monster>()
    private val terrainObjects = mutableListOf<TerrainObject>()

    // Online client (optional)
    private val onlineClient = OnlineClient()

    init {
        // Load saved game if present
        SaveGame.load(this)
        // Populate world if empty (first launch)
        if (npcs.isEmpty() && monsters.isEmpty()) {
            populateWorld()
        }
    }

    private fun populateWorld() {
        // Village NPCs
        npcs.add(NPC("Elder", 5f, 0f, 5f) { startQuest(Quest("Gather Herbs", "Collect 3 herbs from the forest.", goal = 3)) })
        npcs.add(NPC("Blacksmith", -4f, 0f, 6f) { giveItem(Item("Iron Sword", ItemType.WEAPON, 1)) })
        // Monsters
        repeat(5) {
            monsters.add(Monster("Goblin", Random.nextFloat() * 20 - 10, 0f, Random.nextFloat() * 20 - 10))
        }
        // Simple terrain objects (trees, rocks)
        repeat(20) {
            terrainObjects.add(TerrainObject("Tree", Random.nextFloat() * 30 - 15, 0f, Random.nextFloat() * 30 - 15, 1f))
        }
    }

    /** Called each frame */
    fun update(deltaTime: Float) {
        // Update AI
        monsters.forEach { it.update(deltaTime, this) }

        // Sync with server if connected
        if (onlineClient.status == OnlineClient.Status.CONNECTED) {
            onlineClient.sendState(playerX, playerY, playerZ)
        }
    }

    /** Move player by dx, dy on the X‑Z plane */
    fun move(dx: Float, dy: Float) {
        val newX = playerX + dx
        val newZ = playerZ + dy

        // Simple collision with terrain objects
        if (!collidesWithObjects(newX, playerY, newZ)) {
            playerX = newX
            playerZ = newZ
        }
    }

    internal fun collidesWithObjects(x: Float, y: Float, z: Float): Boolean {
        for (obj in terrainObjects) {
            if (distance(x, y, z, obj.x, obj.y, obj.z) < obj.collisionRadius + 0.5f) {
                return true
            }
        }
        return false
    }

    /** Player attacks the nearest monster within range */
    fun attack() {
        val target = monsters.minByOrNull { distance(it.x, it.y, it.z, playerX, playerY, playerZ) }
        target?.let {
            if (distance(it.x, it.y, it.z, playerX, playerY, playerZ) < 2f) {
                it.health -= 25
                if (it.health <= 0) {
                    monsters.remove(it)
                    gainXP(20)
                }
            }
        }
    }

    /** Interact with nearest NPC */
    fun interact() {
        val npc = npcs.minByOrNull { distance(it.x, it.y, it.z, playerX, playerY, playerZ) }
        npc?.let {
            if (distance(it.x, it.y, it.z, playerX, playerY, playerZ) < 2f) {
                it.onInteract(this)
            }
        }
    }

    /** Render the world – called from GameRenderer */
    fun render() {
        // Clear screen
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

        // Draw player (simple cube)
        drawCube(playerX, playerY, playerZ, 0.5f, floatArrayOf(0f, 0.5f, 1f, 1f))

        // Draw NPCs
        for (npc in npcs) {
            drawCube(npc.x, npc.y, npc.z, 0.5f, floatArrayOf(0f, 1f, 0f, 1f))
        }

        // Draw monsters
        for (monster in monsters) {
            drawCube(monster.x, monster.y, monster.z, 0.5f, floatArrayOf(1f, 0f, 0f, 1f))
        }

        // Terrain objects could be drawn here (omitted for brevity)
    }

    private fun drawCube(cx: Float, cy: Float, cz: Float, size: Float, color: FloatArray) {
        // Placeholder: real OpenGL drawing would use VBOs and shaders.
        // This method exists to keep the code compile‑ready.
    }

    /** Add item to inventory */
    fun addItem(item: Item) {
        inventory.add(item)
    }

    /** Give item to player (used by NPCs) */
    private fun giveItem(item: Item) {
        addItem(item)
    }

    /** Start a quest */
    fun startQuest(quest: Quest) {
        if (activeQuests.none { it.id == quest.id }) {
            activeQuests.add(quest)
        }
    }

    /** Complete a quest */
    fun completeQuest(questId: String) {
        val quest = activeQuests.find { it.id == questId } ?: return
        activeQuests.remove(quest)
        completedQuests.add(quest)
        gainXP(quest.rewardXP)
    }

    private fun gainXP(amount: Int) {
        playerXP += amount
        // Simple level up logic
        val needed = playerLevel * 100
        if (playerXP >= needed) {
            playerXP -= needed
            playerLevel++
            playerHealth = 100
        }
    }

    /** Save current state */
    fun save() {
        SaveGame.save(this)
    }

    /** Helper distance */
    internal fun distance(x1: Float, y1: Float, z1: Float, x2: Float, y2: Float, z2: Float): Float {
        val dx = x1 - x2
        val dy = y1 - y2
        val dz = z1 - z2
        return sqrt(dx * dx + dy * dy + dz * dz)
    }
}

/** Simple data classes */

data class Item(val name: String, val type: ItemType, val amount: Int)

enum class ItemType { WEAPON, CONSUMABLE, MATERIAL }

data class Quest(
    val id: String = java.util.UUID.randomUUID().toString(),
    val title: String,
    val description: String,
    var progress: Int = 0,
    val goal: Int = 1,
    val rewardXP: Int = 50
)

class NPC(val name: String, val x: Float, val y: Float, val z: Float, private val interaction: (GameWorld) -> Unit) {
    fun onInteract(world: GameWorld) = interaction(world)
}

class Monster(var name: String, var x: Float, var y: Float, var z: Float) {
    var health = 50
    private var moveTimer = 0f

    fun update(delta: Float, world: GameWorld) {
        moveTimer -= delta
        if (moveTimer <= 0f) {
            // Random walk
            val dx = (Random.nextFloat() - 0.5f) * 2f
            val dz = (Random.nextFloat() - 0.5f) * 2f
            val newX = x + dx
            val newZ = z + dz
            if (!world.collidesWithObjects(newX, y, newZ)) {
                x = newX
                z = newZ
            }
            moveTimer = Random.nextFloat() * 2f + 1f
        }

        // Simple attack on player if close
        if (world.distance(x, y, z, world.playerX, world.playerY, world.playerZ) < 1.5f) {
            world.playerHealth -= 5
        }
    }
}

class TerrainObject(val name: String, val x: Float, val y: Float, val z: Float, val collisionRadius: Float)
