package com.nexus.phone

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import io.socket.client.IO
import io.socket.client.Socket
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

class MainActivity : Activity() {
    companion object { private const val API = "https://nexus-chat-api-b0on.onrender.com" }
    private val bg = Color.rgb(10, 15, 27)
    private val panel = Color.rgb(25, 35, 54)
    private val accent = Color.rgb(100, 132, 255)
    private val muted = Color.rgb(151, 166, 191)
    private val io = Executors.newSingleThreadExecutor()
    private val prefs by lazy { getSharedPreferences("nexus_chat", Context.MODE_PRIVATE) }
    private var token: String? = null
    private var me = JSONObject()
    private var socket: Socket? = null
    private var activeConversation: Long? = null
    private var activeMessages: MutableList<JSONObject> = mutableListOf()
    private lateinit var root: LinearLayout
    private lateinit var content: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        token = prefs.getString("token", null)
        if (token == null) showAuth() else loadMe()
    }

    override fun onDestroy() {
        socket?.disconnect()
        io.shutdown()
        super.onDestroy()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun box(color: Int, radius: Int = 18) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }
    private fun txt(value: String, size: Float, color: Int = Color.WHITE, bold: Boolean = false) =
        TextView(this).apply { text = value; textSize = size; setTextColor(color); if (bold) setTypeface(typeface, Typeface.BOLD) }

    private fun request(method: String, path: String, body: JSONObject? = null, needsAuth: Boolean = true): JSONObject {
        val conn = (URL(API + path).openConnection() as HttpURLConnection)
        conn.requestMethod = method
        conn.connectTimeout = 12000
        conn.readTimeout = 15000
        conn.setRequestProperty("Accept", "application/json")
        if (needsAuth) token?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val raw = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
        conn.disconnect()
        val result = JSONObject(raw)
        if (code !in 200..299) throw IllegalStateException(result.optString("error", "Ошибка сервера ($code)"))
        return result
    }

    private fun onIo(task: () -> Unit) { io.execute { try { task() } catch (e: Exception) { runOnUiThread { toast(e.message ?: "Нет соединения с сервером") } } } }
    private fun toast(message: String) { android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show() }

    private fun connectSocket() {
        try {
            socket?.disconnect()
            val opts = IO.Options.builder().setAuth(mapOf("token" to (token ?: ""))).setReconnection(true).build()
            socket = IO.socket(API, opts)
            socket?.on("message:new") { args ->
                val msg = args.firstOrNull() as? JSONObject ?: return@on
                runOnUiThread {
                    if (msg.optLong("conversation_id") == activeConversation && activeMessages.none { it.optLong("id") == msg.optLong("id") }) {
                        activeMessages.add(msg)
                        renderMessages()
                    }
                }
            }
            socket?.connect()
        } catch (_: Exception) { }
    }

    private fun loadMe() = onIo {
        val result = request("GET", "/api/me")
        me = result.optJSONObject("user") ?: JSONObject()
        runOnUiThread { connectSocket(); showChats() }
    }

    private fun shell(title: String, subtitle: String) {
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(12), dp(18), dp(8)); setBackgroundColor(bg) }
        setContentView(root)
        val heading = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, 0, 0, dp(18)) }
        heading.addView(txt("NEXUS CHAT", 13f, accent, true))
        heading.addView(txt(title, 27f, Color.WHITE, true).apply { setPadding(0, dp(3), 0, 0) })
        heading.addView(txt(subtitle, 12f, muted).apply { setPadding(0, dp(3), 0, 0) })
        root.addView(heading)
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(content, LinearLayout.LayoutParams(-1, 0, 1f))
        val nav = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER; setPadding(0, dp(8), 0, 0) }
        listOf("💬\nЧаты", "👥\nНайти", "⚙\nПрофиль").forEachIndexed { index, name ->
            nav.addView(txt(name, 11f, if (index == 0) accent else muted).apply {
                gravity = Gravity.CENTER; setPadding(0, dp(8), 0, dp(5))
                setOnClickListener { when (index) { 0 -> showChats(); 1 -> showContacts(); else -> showProfile() } }
            }, LinearLayout.LayoutParams(0, dp(50), 1f))
        }
        root.addView(nav)
    }

    private fun button(title: String, action: () -> Unit): TextView =
        txt(title, 14f, Color.WHITE, true).apply { gravity = Gravity.CENTER; setPadding(dp(14), dp(13), dp(14), dp(13)); background = box(accent, 14); setOnClickListener { action() } }

    private fun field(hintText: String, secret: Boolean = false): EditText = EditText(this).apply {
        hint = hintText; setHintTextColor(muted); setTextColor(Color.WHITE); textSize = 15f
        background = box(panel, 14); setPadding(dp(14), 0, dp(14), 0); setSingleLine(true)
        if (secret) inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
    }

    private fun showAuth() {
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(24), dp(24), dp(24), dp(24)); setBackgroundColor(bg) }
        setContentView(root)
        root.addView(txt("NEXUS", 15f, accent, true))
        root.addView(txt("Твой мессенджер", 28f, Color.WHITE, true).apply { setPadding(0, dp(8), 0, dp(5)) })
        root.addView(txt("Общайся с друзьями без ограничений", 13f, muted).apply { setPadding(0, 0, 0, dp(28)) })
        val login = field("Логин")
        val display = field("Имя (для регистрации)")
        val password = field("Пароль", true)
        listOf(login, display, password).forEach { root.addView(it, LinearLayout.LayoutParams(-1, dp(52)).apply { bottomMargin = dp(10) }) }
        val status = txt("Создай аккаунт или войди", 12f, muted).apply { gravity = Gravity.CENTER; setPadding(0, dp(8), 0, dp(12)) }
        root.addView(status)
        root.addView(button("Создать аккаунт") {
            val u = login.text.toString().trim()
            val p = password.text.toString()
            val d = display.text.toString().trim().ifBlank { u }
            if (u.length < 3 || p.length < 10) { toast("Логин от 3 символов, пароль от 10"); return@button }
            status.text = "Создаём аккаунт…"
            onIo {
                val result = request("POST", "/api/auth/register", JSONObject().put("username", u).put("displayName", d).put("password", p), false)
                saveSession(result)
            }
        })
        root.addView(button("У меня уже есть аккаунт") {
            status.text = "Входим…"
            onIo {
                val result = request("POST", "/api/auth/login", JSONObject().put("username", login.text.toString().trim()).put("password", password.text.toString()), false)
                saveSession(result)
            }
        }.apply { setBackgroundColor(panel) }, LinearLayout.LayoutParams(-1, dp(50)).apply { topMargin = dp(10) })
    }

    private fun saveSession(result: JSONObject) {
        token = result.optString("token")
        prefs.edit().putString("token", token).apply()
        me = result.optJSONObject("user") ?: JSONObject()
        runOnUiThread { connectSocket(); showChats() }
    }

    private fun showChats() {
        activeConversation = null
        shell("Сообщения", "Привет, " + me.optString("display_name", "пользователь"))
        val status = txt("Загружаем чаты…", 13f, muted)
        content.addView(status)
        onIo {
            val arr = request("GET", "/api/conversations").optJSONArray("conversations") ?: JSONArray()
            runOnUiThread {
                content.removeAllViews()
                if (arr.length() == 0) content.addView(txt("Пока нет переписок. Найди пользователя во вкладке «Найти».", 14f, muted).apply { setPadding(0, dp(12), 0, dp(18)) })
                for (i in 0 until arr.length()) {
                    val c = arr.getJSONObject(i)
                    val peer = c.optJSONObject("peer") ?: JSONObject()
                    val last = c.optJSONObject("last_message")
                    val title = peer.optString("display_name", "Пользователь")
                    val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(12), 0, dp(12)) }
                    row.addView(txt(title.take(1).uppercase(), 22f, Color.WHITE, true).apply { gravity = Gravity.CENTER; background = box(accent, 28) }, LinearLayout.LayoutParams(dp(52), dp(52)))
                    val info = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0) }
                    info.addView(txt(title, 15f, Color.WHITE, true))
                    info.addView(txt(last?.optString("body") ?: "Начни общение", 12f, muted).apply { setPadding(0, dp(5), 0, 0); maxLines = 1 })
                    row.addView(info, LinearLayout.LayoutParams(0, -2, 1f))
                    row.setOnClickListener { openConversation(c.optLong("id"), peer) }
                    content.addView(row)
                    content.addView(View(this).apply { setBackgroundColor(Color.rgb(39, 48, 66)) }, LinearLayout.LayoutParams(-1, dp(1)))
                }
            }
        }
    }

    private fun showContacts() {
        shell("Найти людей", "Поиск по логину или имени")
        val search = field("Введи логин или имя")
        content.addView(search, LinearLayout.LayoutParams(-1, dp(50)))
        val results = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val scroll = ScrollView(this); scroll.addView(results)
        content.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        search.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                val q = s?.toString()?.trim() ?: ""
                if (q.length < 2) { results.removeAllViews(); return }
                onIo {
                    val arr = request("GET", "/api/users?q=" + java.net.URLEncoder.encode(q, "UTF-8")).optJSONArray("users") ?: JSONArray()
                    runOnUiThread {
                        results.removeAllViews()
                        for (i in 0 until arr.length()) {
                            val user = arr.getJSONObject(i)
                            val name = user.optString("display_name")
                            val row = button("$name  @${user.optString("username")}") {
                                onIo {
                                    val created = request("POST", "/api/conversations/direct", JSONObject().put("userId", user.optLong("id")))
                                    runOnUiThread { openConversation(created.optLong("conversationId"), user) }
                                }
                            }
                            results.addView(row, LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(8) })
                        }
                    }
                }
            }
            override fun afterTextChanged(s: android.text.Editable?) {}
        })
    }

    private fun openConversation(id: Long, peer: JSONObject) {
        activeConversation = id
        activeMessages.clear()
        socket?.emit("conversation:join", id)
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(14), dp(8), dp(14), dp(8)); setBackgroundColor(bg) }
        setContentView(root)
        val header = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        header.addView(txt("‹", 28f, Color.WHITE).apply { setPadding(dp(8), 0, dp(12), 0); setOnClickListener { socket?.emit("conversation:leave", id); showChats() } })
        val names = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        names.addView(txt(peer.optString("display_name", "Чат"), 17f, Color.WHITE, true))
        names.addView(txt("@${peer.optString("username")}", 11f, muted))
        header.addView(names)
        root.addView(header, LinearLayout.LayoutParams(-1, dp(54)))
        val scroll = ScrollView(this)
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, dp(12), 0, dp(12)) }
        scroll.addView(list)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        val composer = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(8), 0, 0) }
        val input = field("Сообщение")
        composer.addView(input, LinearLayout.LayoutParams(0, dp(48), 1f))
        val send = txt("➤", 18f).apply { gravity = Gravity.CENTER; background = box(accent, 22); setPadding(dp(15), dp(11), dp(15), dp(11)) }
        send.setOnClickListener {
            val body = input.text.toString().trim()
            if (body.isNotEmpty()) onIo {
                request("POST", "/api/conversations/$id/messages", JSONObject().put("body", body))
                runOnUiThread { input.setText(""); (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(input.windowToken, 0) }
            }
        }
        composer.addView(send, LinearLayout.LayoutParams(dp(52), dp(48)).apply { leftMargin = dp(8) })
        root.addView(composer)
        activeMessages.clear()
        onIo {
            val arr = request("GET", "/api/conversations/$id/messages").optJSONArray("messages") ?: JSONArray()
            runOnUiThread {
                for (i in 0 until arr.length()) activeMessages.add(arr.getJSONObject(i))
                renderMessages(list, scroll)
            }
        }
        list.tag = Pair(list, scroll)
    }

    private fun renderMessages() {
        val pair = (root.getChildAt(1) as? ScrollView)?.let { scroll -> Pair(scroll.getChildAt(0) as? LinearLayout, scroll) } ?: return
        val list = pair.first ?: return
        renderMessages(list, pair.second)
    }

    private fun renderMessages(list: LinearLayout, scroll: ScrollView) {
        list.removeAllViews()
        activeMessages.forEach { msg ->
            val mine = msg.optLong("sender_id") == me.optLong("id")
            val body = msg.optString("body")
            val time = try { SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(java.time.Instant.parse(msg.optString("created_at")).toEpochMilli())) } catch (_: Exception) { "" }
            val bubble = txt(body + if (time.isNotEmpty()) "\n$time" else "", 14f).apply { setPadding(dp(13), dp(10), dp(13), dp(7)); background = box(if (mine) Color.rgb(52, 76, 139) else panel, 16) }
            val line = LinearLayout(this).apply { gravity = if (mine) Gravity.RIGHT else Gravity.LEFT; setPadding(0, dp(4), 0, dp(4)); addView(bubble, LinearLayout.LayoutParams((resources.displayMetrics.widthPixels * .78).toInt(), -2)) }
            list.addView(line)
        }
        scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
    }


    private fun showEditProfile() {
        val form = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(8), dp(18), dp(4)) }
        val name = field("Имя").apply { setText(me.optString("display_name")) }
        val phone = field("Номер телефона").apply { setText(me.optString("phone")) }
        val birthday = field("Дата рождения YYYY-MM-DD").apply { setText(me.optString("birthday")) }
        val bio = EditText(this).apply {
            hint = "О себе (до 160 символов)"; setText(me.optString("bio")); setTextColor(Color.WHITE); setHintTextColor(muted)
            textSize = 14f; minLines = 3; maxLines = 4; gravity = Gravity.TOP
            background = box(panel, 14); setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        listOf(name, phone, birthday, bio).forEach { form.addView(it, LinearLayout.LayoutParams(-1, if (it === bio) dp(92) else dp(50)).apply { bottomMargin = dp(9) }) }
        android.app.AlertDialog.Builder(this)
            .setTitle("Редактировать профиль")
            .setView(form)
            .setNegativeButton("Отмена", null)
            .setPositiveButton("Сохранить") { _, _ ->
                val payload = JSONObject()
                    .put("displayName", name.text.toString().trim())
                    .put("phone", phone.text.toString().trim())
                    .put("birthday", birthday.text.toString().trim())
                    .put("bio", bio.text.toString().trim())
                onIo {
                    val result = request("PUT", "/api/me", payload)
                    me = result.optJSONObject("user") ?: me
                    runOnUiThread { showProfile(); toast("Профиль сохранён") }
                }
            }.show()
    }

    private fun showProfile() {
        shell("Профиль", "Твой аккаунт NEXUS")
        content.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        content.addView(txt(me.optString("display_name", "Пользователь").take(1).uppercase(), 42f, Color.WHITE, true).apply { gravity = Gravity.CENTER; background = box(accent, 60) }, LinearLayout.LayoutParams(dp(100), dp(100)))
        content.addView(txt(me.optString("display_name", "Пользователь"), 19f, Color.WHITE, true).apply { setPadding(0, dp(15), 0, dp(5)) })
        content.addView(txt("@${me.optString("username")}", 13f, muted))
        content.addView(txt(me.optString("bio", "Добавь информацию о себе"), 13f, muted).apply { setPadding(0, dp(12), 0, dp(4)) })
        content.addView(txt("Телефон: " + me.optString("phone", "не указан") + "\\nДень рождения: " + me.optString("birthday", "не указан"), 12f, muted).apply { setPadding(0, dp(4), 0, dp(12)) })
        content.addView(button("Редактировать профиль") { showEditProfile() }, LinearLayout.LayoutParams(-1, dp(50)).apply { topMargin = dp(10) })
        content.addView(button("Выйти из аккаунта") {
            socket?.disconnect(); token = null; me = JSONObject(); prefs.edit().remove("token").apply(); showAuth()
        }, LinearLayout.LayoutParams(-1, dp(50)).apply { topMargin = dp(28) })
    }
}
