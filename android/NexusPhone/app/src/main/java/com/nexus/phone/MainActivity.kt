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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : Activity() {
    private val bg = Color.rgb(10, 15, 27)
    private val panel = Color.rgb(25, 35, 54)
    private val accent = Color.rgb(100, 132, 255)
    private val muted = Color.rgb(151, 166, 191)
    private lateinit var root: LinearLayout
    private lateinit var content: LinearLayout
    private var activeChat: Chat? = null
    private val chats = mutableListOf(
        Chat("NEXUS", "Добро пожаловать в NEXUS Chat", "N", "официальный чат", true),
        Chat("Александр", "Привет! Как дела?", "А", "был недавно", false),
        Chat("Друзья", "Кто сегодня играет?", "Д", "3 участника", false),
        Chat("Мария", "Отправила фотографию", "М", "в сети", false)
    )
    private val messages = mutableMapOf<String, MutableList<Message>>()
    data class Chat(val name: String, var last: String, val avatar: String, val status: String, val official: Boolean)
    data class Message(val body: String, val mine: Boolean, val time: String)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        chats.forEach { messages[it.name] = mutableListOf() }
        messages["NEXUS"]?.add(Message("Это демонстрация NEXUS Chat. Настоящие переписки подключим через сервер.", false, "20:39"))
        messages["Александр"]?.add(Message("Привет! Как дела?", false, "20:35"))
        messages["Друзья"]?.add(Message("Кто сегодня играет?", false, "19:58"))
        messages["Мария"]?.add(Message("Отправила фотографию", false, "19:21"))
        showChats()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun box(color: Int, radius: Int = 18) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }
    private fun txt(value: String, size: Float, color: Int = Color.WHITE, bold: Boolean = false) =
        TextView(this).apply { text = value; textSize = size; setTextColor(color); if (bold) setTypeface(typeface, Typeface.BOLD) }

    private fun shell(title: String, subtitle: String) {
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(12), dp(18), dp(8)); setBackgroundColor(bg) }
        setContentView(root)
        val heading = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, 0, 0, dp(18)) }
        heading.addView(txt("NEXUS", 13f, accent, true))
        heading.addView(txt(title, 27f, Color.WHITE, true).apply { setPadding(0, dp(3), 0, 0) })
        heading.addView(txt(subtitle, 12f, muted).apply { setPadding(0, dp(3), 0, 0) })
        root.addView(heading)
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(content, LinearLayout.LayoutParams(-1, 0, 1f))
        val nav = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER; setPadding(0, dp(8), 0, 0) }
        listOf("💬\nЧаты", "👥\nКонтакты", "⚙\nПрофиль").forEachIndexed { index, name ->
            nav.addView(txt(name, 11f, if (index == 0) accent else muted).apply {
                gravity = Gravity.CENTER; setPadding(0, dp(8), 0, dp(5))
                setOnClickListener { when (index) { 0 -> showChats(); 1 -> showContacts(); else -> showProfile() } }
            }, LinearLayout.LayoutParams(0, dp(50), 1f))
        }
        root.addView(nav)
    }

    private fun button(title: String, action: () -> Unit): TextView =
        txt(title, 13f).apply { gravity = Gravity.CENTER; setPadding(dp(14), dp(13), dp(14), dp(13)); background = box(accent, 14); setOnClickListener { action() } }

    private fun showChats() {
        activeChat = null
        shell("Сообщения", "Твои личные чаты и группы")
        val search = EditText(this).apply { hint = "Поиск"; setHintTextColor(muted); setTextColor(Color.WHITE); textSize = 14f; setSingleLine(true); background = box(panel, 15); setPadding(dp(14), 0, dp(14), 0) }
        content.addView(search, LinearLayout.LayoutParams(-1, dp(48)))
        val scroll = ScrollView(this)
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        scroll.addView(list)
        content.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        fun render(filter: String) {
            list.removeAllViews()
            chats.filter { it.name.contains(filter, true) || it.last.contains(filter, true) }.forEach { chat ->
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(12), 0, dp(12)); setOnClickListener { openChat(chat) } }
                row.addView(txt(chat.avatar, 22f, Color.WHITE, true).apply { gravity = Gravity.CENTER; background = box(if (chat.official) accent else panel, 28) }, LinearLayout.LayoutParams(dp(52), dp(52)))
                val info = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0) }
                info.addView(txt(chat.name + if (chat.official) "  ✓" else "", 15f, Color.WHITE, true))
                info.addView(txt(chat.last, 12f, muted).apply { setPadding(0, dp(5), 0, 0); maxLines = 1 })
                row.addView(info, LinearLayout.LayoutParams(0, -2, 1f))
                row.addView(txt(chat.status, 10f, muted))
                list.addView(row)
                list.addView(View(this).apply { setBackgroundColor(Color.rgb(39, 48, 66)) }, LinearLayout.LayoutParams(-1, dp(1)))
            }
        }
        search.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { render(s?.toString() ?: "") }
            override fun afterTextChanged(s: android.text.Editable?) {}
        })
        render("")
        content.addView(button("＋  Новое сообщение") { showContacts() }, LinearLayout.LayoutParams(-1, dp(48)))
    }

    private fun openChat(chat: Chat) {
        activeChat = chat
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(14), dp(8), dp(14), dp(8)); setBackgroundColor(bg) }
        setContentView(root)
        val header = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        header.addView(txt("‹", 28f, Color.WHITE).apply { setPadding(dp(8), 0, dp(12), 0); setOnClickListener { showChats() } })
        val names = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        names.addView(txt(chat.name, 17f, Color.WHITE, true))
        names.addView(txt(chat.status, 11f, muted))
        header.addView(names)
        root.addView(header, LinearLayout.LayoutParams(-1, dp(54)))
        val scroll = ScrollView(this)
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, dp(12), 0, dp(12)) }
        scroll.addView(list)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        fun draw() {
            list.removeAllViews()
            messages[chat.name]?.forEach { msg ->
                val bubble = txt(msg.body + "\n" + msg.time, 14f).apply { setPadding(dp(13), dp(10), dp(13), dp(7)); background = box(if (msg.mine) Color.rgb(52, 76, 139) else panel, 16) }
                val line = LinearLayout(this).apply { gravity = if (msg.mine) Gravity.RIGHT else Gravity.LEFT; setPadding(0, dp(4), 0, dp(4)); addView(bubble, LinearLayout.LayoutParams((resources.displayMetrics.widthPixels * .78).toInt(), -2)) }
                list.addView(line)
            }
            scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
        }
        draw()
        val composer = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(8), 0, 0) }
        val input = EditText(this).apply { hint = "Сообщение"; setHintTextColor(muted); setTextColor(Color.WHITE); textSize = 14f; setSingleLine(true); background = box(panel, 22); setPadding(dp(14), 0, dp(14), 0) }
        composer.addView(input, LinearLayout.LayoutParams(0, dp(48), 1f))
        val send = txt("➤", 18f).apply { gravity = Gravity.CENTER; background = box(accent, 22); setPadding(dp(15), dp(11), dp(15), dp(11)) }
        send.setOnClickListener {
            val body = input.text.toString().trim()
            if (body.isNotEmpty()) {
                messages.getOrPut(chat.name) { mutableListOf() }.add(Message(body, true, SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())))
                chat.last = body
                input.setText("")
                draw()
                (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(input.windowToken, 0)
            }
        }
        composer.addView(send, LinearLayout.LayoutParams(dp(52), dp(48)).apply { leftMargin = dp(8) })
        root.addView(composer)
    }

    private fun showContacts() {
        shell("Контакты", "Пользователи NEXUS Chat")
        content.addView(txt("Это пока демонстрационные контакты. После подключения сервера здесь появятся реальные пользователи.", 13f, muted).apply { setPadding(0, 0, 0, dp(16)) })
        chats.forEach { chat ->
            content.addView(txt("●   " + chat.name + "     " + chat.status, 14f).apply {
                gravity = Gravity.CENTER_VERTICAL; setPadding(dp(14), 0, dp(14), 0); background = box(panel, 14)
                setOnClickListener { openChat(chat) }
            }, LinearLayout.LayoutParams(-1, dp(54)).apply { bottomMargin = dp(8) })
        }
    }

    private fun showProfile() {
        shell("Профиль", "Твой аккаунт NEXUS")
        content.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        content.addView(txt("N", 42f, Color.WHITE, true).apply { gravity = Gravity.CENTER; background = box(accent, 60) }, LinearLayout.LayoutParams(dp(100), dp(100)))
        content.addView(txt("Новый пользователь", 19f, Color.WHITE, true).apply { setPadding(0, dp(15), 0, dp(5)) })
        content.addView(txt("@nexus_user", 13f, muted))
        content.addView(txt("Вход по номеру телефона, синхронизацию сообщений и реальные аккаунты подключим на следующем этапе.", 13f, muted).apply { setPadding(0, dp(24), 0, 0) })
    }
}
