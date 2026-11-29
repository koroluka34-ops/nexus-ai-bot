package com.nexus.phone

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.GridLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import android.content.res.ColorStateList
import android.graphics.drawable.GradientDrawable
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : Activity() {
    private lateinit var root: LinearLayout
    private lateinit var appGrid: GridLayout
    private lateinit var search: EditText
    private var allApps: List<android.content.pm.ResolveInfo> = emptyList()

    private val bg = Color.rgb(12, 17, 29)
    private val panel = Color.rgb(27, 35, 52)
    private val accent = Color.rgb(111, 140, 255)
    private val white = Color.WHITE
    private val muted = Color.rgb(164, 177, 199)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        window.decorView.systemUiVisibility = 0
        buildHome()
    }

    override fun onResume() {
        super.onResume()
        if (::appGrid.isInitialized) loadApps(search.text.toString())
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun rounded(color: Int, radius: Int = 22): GradientDrawable =
        GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }

    private fun text(value: String, size: Float, color: Int = white, bold: Boolean = false): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }

    private fun buildHome() {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(14), dp(20), dp(12))
            setBackgroundColor(bg)
        }
        setContentView(root)

        val status = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            orientation = LinearLayout.HORIZONTAL
        }
        status.addView(text("NEXUS", 15f, white, true), LinearLayout.LayoutParams(0, -2, 1f))
        status.addView(text("●  ●  ●   100%", 12f, muted))
        root.addView(status)

        val date = text(SimpleDateFormat("EEEE, d MMMM", Locale("ru")).format(Date()), 14f, muted)
        date.setPadding(0, dp(22), 0, dp(4))
        root.addView(date)
        val clock = text(SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date()), 42f, white, true)
        root.addView(clock)

        val title = text("Приложения", 23f, white, true)
        title.setPadding(0, dp(20), 0, dp(12))
        root.addView(title)

        search = EditText(this).apply {
            hint = "Поиск приложений"
            setHintTextColor(muted)
            setTextColor(white)
            textSize = 15f
            setSingleLine(true)
            background = rounded(panel, 18)
            setPadding(dp(16), 0, dp(16), 0)
        }
        root.addView(search, LinearLayout.LayoutParams(-1, dp(52)))
        search.addTextChangedListener(SimpleTextWatcher { loadApps(it) })

        val scroll = ScrollView(this)
        appGrid = GridLayout(this).apply { columnCount = 4; useDefaultMargins = false }
        scroll.addView(appGrid)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))

        val divider = View(this).apply { setBackgroundColor(Color.rgb(48, 58, 78)) }
        root.addView(divider, LinearLayout.LayoutParams(-1, dp(1)))

        val dock = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, 0)
        }
        dock.addView(actionButton("Google Play") { openPlayStore() }, LinearLayout.LayoutParams(0, dp(48), 1f))
        dock.addView(actionButton("Камера") { launchCamera() }, LinearLayout.LayoutParams(0, dp(48), 1f))
        dock.addView(actionButton("Галерея") { launchGallery() }, LinearLayout.LayoutParams(0, dp(48), 1f))
        dock.addView(actionButton("Настройки") { openSettings() }, LinearLayout.LayoutParams(0, dp(48), 1f))
        root.addView(dock)
        loadApps("")
    }

    private fun actionButton(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        textSize = 10f
        isAllCaps = false
        setTextColor(white)
        backgroundTintList = ColorStateList.valueOf(panel)
        setOnClickListener { action() }
    }

    private fun loadApps(filter: String) {
        if (!::appGrid.isInitialized) return
        appGrid.removeAllViews()
        val intent = Intent(Intent.ACTION_MAIN, null).addCategory(Intent.CATEGORY_LAUNCHER)
        allApps = packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL)
            .filter { it.activityInfo.packageName != packageName }
            .sortedBy { it.loadLabel(packageManager).toString().lowercase(Locale.getDefault()) }

        val visible = allApps.filter {
            it.loadLabel(packageManager).toString().contains(filter, true)
        }
        visible.forEach { info ->
            val item = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(dp(4), dp(14), dp(4), dp(10))
                isClickable = true
                isFocusable = true
                setOnClickListener { launchApp(info.activityInfo.packageName) }
            }
            val icon = ImageView(this).apply {
                setImageDrawable(info.loadIcon(packageManager))
                scaleType = ImageView.ScaleType.FIT_CENTER
                background = rounded(panel, 18)
                setPadding(dp(10), dp(10), dp(10), dp(10))
            }
            item.addView(icon, LinearLayout.LayoutParams(dp(54), dp(54)))
            val name = text(info.loadLabel(packageManager).toString(), 11f, white)
            name.gravity = Gravity.CENTER
            name.maxLines = 2
            name.setPadding(0, dp(6), 0, 0)
            item.addView(name)
            appGrid.addView(item, GridLayout.LayoutParams().apply {
                width = 0
                height = dp(100)
                columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f)
            })
        }
        if (visible.isEmpty()) {
            val empty = text("Приложения не найдены", 14f, muted)
            empty.setPadding(0, dp(24), 0, 0)
            appGrid.addView(empty)
        }
    }

    private fun launchApp(packageName: String) {
        val launch = packageManager.getLaunchIntentForPackage(packageName)
        if (launch != null) startActivity(launch)
        else Toast.makeText(this, "Не удалось открыть приложение", Toast.LENGTH_SHORT).show()
    }

    private fun openPlayStore() {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store")))
        } catch (_: Exception) {
            Toast.makeText(this, "Google Play недоступен", Toast.LENGTH_SHORT).show()
        }
    }

    private fun launchCamera() {
        try { startActivity(Intent("android.media.action.IMAGE_CAPTURE")) }
        catch (_: Exception) { Toast.makeText(this, "Камера не найдена", Toast.LENGTH_SHORT).show() }
    }

    private fun launchGallery() {
        try { startActivity(Intent(Intent.ACTION_PICK).setType("image/*")) }
        catch (_: Exception) { Toast.makeText(this, "Галерея не найдена", Toast.LENGTH_SHORT).show() }
    }

    private fun openSettings() {
        try { startActivity(Intent(android.provider.Settings.ACTION_SETTINGS)) }
        catch (_: Exception) { }
    }
}

private class SimpleTextWatcher(val changed: (String) -> Unit) : android.text.TextWatcher {
    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { changed(s?.toString() ?: "") }
    override fun afterTextChanged(s: android.text.Editable?) {}
}
