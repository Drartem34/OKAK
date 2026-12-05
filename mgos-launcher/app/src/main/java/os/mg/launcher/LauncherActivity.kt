package os.mg.launcher

import android.Manifest
import android.app.Activity
import android.app.WallpaperManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.Shader
import android.net.Uri
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.view.Display
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.Toast
import kotlin.math.max
import kotlin.math.roundToInt

class LauncherActivity : Activity(), Host {
    private lateinit var root: FrameLayout
    private lateinit var home: FrameLayout
    private lateinit var col: LinearLayout
    private lateinit var topBar: TopBar
    private lateinit var spacer: View
    private lateinit var grid: HomeGrid
    private lateinit var dock: Dock
    private lateinit var card: ClockCard
    private lateinit var drawer: Drawer
    private lateinit var cc: ControlCenter
    private lateinit var menu: MgMenu
    private lateinit var dragLayer: DragLayer
    private var welcome: Welcome? = null

    override lateinit var drag: DragController
    private val ui = Handler(Looper.getMainLooper())
    private var insetTop = 0
    private var insetBottom = 0
    private var drawerP = 0f
    private var drawerAnim: android.animation.ValueAnimator? = null
    private var vTarget = 0          // 1 — список застосунків, 2 — центр керування, 3 — шторка
    private var shadeFired = false
    private var lastBlur = -1

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Mg.init(this)
        Apps.init(this)
        Sys.start(this)
        Share.init(this)

        root = FrameLayout(this).apply { clipChildren = false }
        home = FrameLayout(this)
        col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        topBar = TopBar(this)
        spacer = View(this)
        grid = HomeGrid(this, this)
        dock = Dock(this, this)
        col.addView(topBar, LinearLayout.LayoutParams(-1, -2))
        col.addView(spacer, LinearLayout.LayoutParams(-1, 0))
        col.addView(grid, LinearLayout.LayoutParams(-1, 0, 1f))
        col.addView(dock, LinearLayout.LayoutParams(-1, -2))
        home.addView(col, FrameLayout.LayoutParams(-1, -1))
        root.addView(home, FrameLayout.LayoutParams(-1, -1))

        card = ClockCard(this, topBar)
        root.addView(card, FrameLayout.LayoutParams(-1, -2, Gravity.TOP))
        drawer = Drawer(this, this).apply { visibility = View.GONE }
        root.addView(drawer, FrameLayout.LayoutParams(-1, -1))
        cc = ControlCenter(this)
        root.addView(cc, FrameLayout.LayoutParams(-1, -1))
        dragLayer = DragLayer(this).apply { visibility = View.GONE }
        root.addView(dragLayer, FrameLayout.LayoutParams(-1, -1))
        menu = MgMenu(this)
        root.addView(menu, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)

        drag = DragController(this, { grid }, { dock }, { dragLayer }, { src -> if (src == "drawer") setDrawer(false) }, ::saveLayout)

        setupWindow()
        wire()

        grid.cols = Prefs.cols
        dock.items.addAll(Prefs.dock)
        grid.setItems(Prefs.home)
        Apps.onChange(appsChanged)
        Mg.onLook(lookChanged)
        Prefs.register(prefsListener)

        if (!Prefs.welcomed) showWelcome()
        root.post {
            card.popover = !Prefs.cardPinned
            // спливаючий блок завжди стартує схованим — виїжджає по тапу на бульбашку годинника
            if (Prefs.cardOpen && Prefs.cardPinned) card.setOpenNow(true)
        }
    }

    // ---------------- вікно та відступи ----------------
    private fun setupWindow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
        } else {
            @Suppress("DEPRECATION")
            root.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        }
        root.setOnApplyWindowInsetsListener { _, ins -> applyInsets(ins); ins }
        applyBars()
    }

    private fun applyBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val c = window.insetsController ?: return
            if (Prefs.statusBar) c.show(WindowInsets.Type.statusBars()) else {
                c.hide(WindowInsets.Type.statusBars())
                c.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
            val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            c.setSystemBarsAppearance(if (Mg.light) light else 0, light)
        } else {
            @Suppress("DEPRECATION")
            var f = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            @Suppress("DEPRECATION")
            if (!Prefs.statusBar) f = f or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            @Suppress("DEPRECATION")
            if (Mg.light) f = f or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            @Suppress("DEPRECATION")
            root.systemUiVisibility = f
        }
        root.requestApplyInsets()
    }

    private fun applyInsets(ins: WindowInsets) {
        val top: Int
        val bottom: Int
        var ime = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val sb = ins.getInsetsIgnoringVisibility(WindowInsets.Type.statusBars()).top
            val cut = ins.getInsets(WindowInsets.Type.displayCutout()).top
            top = if (Prefs.statusBar) max(sb, cut) else max(cut, Mg.dp(6).toInt())
            bottom = ins.getInsetsIgnoringVisibility(WindowInsets.Type.navigationBars()).bottom
            ime = ins.getInsets(WindowInsets.Type.ime()).bottom
        } else {
            @Suppress("DEPRECATION")
            top = if (Prefs.statusBar) ins.stableInsetTop else max(ins.displayCutout?.safeInsetTop ?: 0, Mg.dp(6).toInt())
            @Suppress("DEPRECATION")
            bottom = ins.stableInsetBottom
        }
        if (top != insetTop || bottom != insetBottom) {
            insetTop = top
            insetBottom = bottom
            col.setPadding(0, top, 0, bottom)
            card.cardTop = top + Mg.dp(38f) + Mg.dp(4f)
            card.requestCardLayout()
            drawer.insetTop = top
            cc.insetTop = top
            cc.insetBottom = bottom
        }
        drawer.insetBottom = max(bottom, ime)
        drawer.requestLayout()
    }

    // ---------------- зв'язки ----------------
    private fun wire() {
        topBar.onClock = { menu.dismiss(); card.toggle(); if (!card.popover) Prefs.cardOpen = card.open }
        topBar.onRight = { openCC() }
        topBar.onShare = { openShare() }
        topBar.onRightLong = { Sys.expandQuickSettings(this) }
        topBar.onPage = { grid.goTo(it) }

        card.onMorph = { v ->
            val h = if (!card.popover) ((card.cardH + Mg.dp(6f)) * v).roundToInt() else 0
            val lp = spacer.layoutParams
            if (lp.height != h) { lp.height = h; spacer.layoutParams = lp }
        }
        card.onNeedAccess = { openNotifAccess() }
        card.onOpenCalendarApp = {
            try { startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_CALENDAR).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
        }
        card.onFocusStarted = { askPostNotifications() }
        grid.addOnLayoutChangeListener { _, _, t, _, b, _, ot, _, ob -> if (b - t != ob - ot) grid.relayout() }

        dock.onStats = { trySettings(Settings.ACTION_INTERNAL_STORAGE_SETTINGS) }
        dock.onWorkspace = { grid.goTo(if (grid.page + 1 < grid.pages) grid.page + 1 else 0) }

        drawer.onPull = { dy -> setDrawerP(1f - dy / (root.height * 0.6f)) }
        drawer.onPullEnd = { vy -> setDrawer(drawerP > 0.7f && vy < 1200) }
        drawer.onClose = { setDrawer(false) }

        cc.onAction = ::ccAction
        cc.onClosed = { }
    }

    // ---------------- Host ----------------
    override fun launch(app: App, v: View, r: RectF) {
        Apps.launchViewRect(this, app, v, r)
        if (drawerP > 0f) ui.postDelayed({ setDrawer(false, false); drawer.reset() }, 350)
    }

    override fun appMenu(app: App, v: View, r: RectF, source: String) {
        val loc = IntArray(2)
        v.getLocationOnScreen(loc)
        val scr = RectF(r).apply { offset(loc[0].toFloat(), loc[1].toFloat()) }
        val items = ArrayList<MgMenu.Item>()
        val sc = Apps.shortcuts(app)
        val la = getSystemService(android.content.pm.LauncherApps::class.java)
        for (s in sc) {
            val d = try { la.getShortcutIconDrawable(s, resources.displayMetrics.densityDpi) } catch (_: Exception) { null }
            items += MgMenu.Item("shortcut", (s.shortLabel ?: s.longLabel ?: "").toString(), false, d) { Apps.startShortcut(s) }
        }
        val nShort = items.size
        val inHome = app.key in grid.items
        val inDock = app.key in dock.items
        when (source) {
            "home" -> {
                if (!inDock) items += MgMenu.Item("dock", "Перенести в док") { moveToDock(app.key) }
                items += MgMenu.Item("minus", "Прибрати з головного") { grid.items.remove(app.key); grid.setItems(grid.items.toList()); saveLayout() }
            }
            "dock" -> {
                items += MgMenu.Item("minus", "Прибрати з доку") { dock.items.remove(app.key); dock.invalidate(); saveLayout() }
                if (!inHome) items += MgMenu.Item("home", "На головний екран") { dock.items.remove(app.key); addHome(app.key) }
            }
            "drawer" -> {
                if (!inHome && !inDock) items += MgMenu.Item("home", "На головний екран") { addHome(app.key); Toast.makeText(this, "Додано на головний екран", Toast.LENGTH_SHORT).show() }
                if (!inDock) items += MgMenu.Item("dock", "Додати в док") { moveToDock(app.key) }
            }
        }
        items += MgMenu.Item("info", "Про застосунок") { Apps.info(this, app) }
        if (!Apps.isSystem(app)) items += MgMenu.Item("trash", "Видалити", true) { Apps.uninstall(this, app) }
        menu.show(app.label, scr, items, nShort)
    }

    override fun dismissMenu() = menu.dismiss()

    override fun homeMenu(v: View, x: Float, y: Float) {
        val loc = IntArray(2)
        v.getLocationOnScreen(loc)
        val r = RectF(loc[0] + x - 1, loc[1] + y - 1, loc[0] + x + 1, loc[1] + y + 1)
        val items = listOf(
            MgMenu.Item("image", "Шпалери") { pickWallpaper() },
            MgMenu.Item("star", "Живі шпалери mgOS Pixel") { setLiveWallpaper() },
            MgMenu.Item(if (Mg.light) "moon" else "sun", if (Mg.light) "Темна тема" else "Світла тема") { toggleTheme() },
            MgMenu.Item("clock", if (card.open) "Сховати блок годинника" else "Показати блок годинника") { card.toggle(); if (!card.popover) Prefs.cardOpen = card.open },
            MgMenu.Item("gear", "Налаштування mgOS") { openSettings() })
        menu.show("mgOS", r, items)
    }

    override fun vDrag(dy: Float, x0: Float) {
        if (vTarget == 0) {
            vTarget = if (dy < 0) 1 else if (x0 > root.width / 2f) 2 else 3
            shadeFired = false
        }
        when (vTarget) {
            1 -> setDrawerP((-dy / (root.height * 0.55f)).coerceIn(0f, 1f))
            2 -> cc.setDrag((dy / Mg.dp(300f)).coerceIn(0f, 1f))
            3 -> if (!shadeFired && dy > Mg.dp(48f)) { shadeFired = true; Sys.expandNotifications(this) }
        }
    }

    override fun vEnd(vy: Float, x0: Float) {
        when (vTarget) {
            1 -> setDrawer(drawerP > 0.28f || vy < -1000)
            2 -> if (cc.progress > 0.32f || vy > 900) openCC() else cc.close()
        }
        vTarget = 0
    }

    override fun pageChanged(pageF: Float, pages: Int) {
        topBar.pages = pages
        topBar.pageF = pageF
        dock.page = pageF.roundToInt() + 1
        val token = root.windowToken ?: return
        val wm = WallpaperManager.getInstance(this)
        if (pages > 1) {
            wm.setWallpaperOffsetSteps(1f / (pages - 1), 1f)
            wm.setWallpaperOffsets(token, (pageF / (pages - 1)).coerceIn(0f, 1f), 0.5f)
        } else {
            wm.setWallpaperOffsetSteps(1f, 1f)
            wm.setWallpaperOffsets(token, 0.5f, 0.5f)
        }
    }

    // ---------------- список застосунків ----------------
    private fun setDrawerP(p: Float) {
        drawerAnim?.cancel()
        applyDrawer(p)
    }

    private fun applyDrawer(p: Float) {
        drawerP = p.coerceIn(0f, 1f)
        drawer.visibility = if (drawerP > 0f) View.VISIBLE else View.GONE
        drawer.translationY = (1f - drawerP) * root.height
        home.alpha = 1f - 0.55f * drawerP
        val s = 1f - 0.05f * drawerP
        home.scaleX = s; home.scaleY = s
        card.alpha = 1f - drawerP
        card.scaleX = s; card.scaleY = s
        // блюр під шухлядою — лише там, де GPU тягне (на слабкому залізі тільки в «Макс»)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val r = if (Perf.blur) (drawerP * 24).roundToInt() else 0
            if (r != lastBlur) {
                lastBlur = r
                home.setRenderEffect(if (r > 0) RenderEffect.createBlurEffect(r * Mg.density / 2, r * Mg.density / 2, Shader.TileMode.CLAMP) else null)
            }
        }
        // під час руху шухляди головний екран — у GPU-шарі: прозорість і масштаб без перемальовування
        val layer = if (drawerP > 0f && drawerP < 1f) View.LAYER_TYPE_HARDWARE else View.LAYER_TYPE_NONE
        if (home.layerType != layer) home.setLayerType(layer, null)
        Ticker.covered = if (drawerP > 0f) card else null
    }

    private fun setDrawer(open: Boolean, animate: Boolean = true) {
        drawerAnim?.cancel()
        if (!open) drawer.hideKeyboard()
        if (!animate) { applyDrawer(if (open) 1f else 0f); if (!open) drawer.reset(); return }
        drawerAnim = android.animation.ValueAnimator.ofFloat(drawerP, if (open) 1f else 0f).apply {
            duration = if (open) 300 else 240
            interpolator = DecelerateInterpolator(1.7f)
            addUpdateListener { applyDrawer(it.animatedValue as Float) }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) { if (!open) drawer.reset() }
            })
            start()
        }
    }

    // ---------------- центр керування ----------------
    private fun openCC() {
        menu.dismiss()
        if (card.popover) card.close()
        cc.open()
    }

    private fun ccAction(a: String) {
        when {
            a == "notif" -> if (NotifListener.granted(this)) { cc.close(); Sys.expandNotifications(this) } else openNotifAccess()
            a == "wifi" -> panel(Settings.Panel.ACTION_WIFI)
            a == "bt" -> trySettings(Settings.ACTION_BLUETOOTH_SETTINGS)
            a == "net" -> panel(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
            a == "theme" -> toggleTheme()
            a == "dnd" -> if (!Sys.toggleDnd(this)) trySettings(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
            a.startsWith("eff") -> { Prefs.effects = a.substring(3).toInt(); Toast.makeText(this, effName(), Toast.LENGTH_SHORT).show() }
            a == "bri" -> if (!Sys.canWriteSettings(this)) {
                try { startActivity(Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:$packageName"))) } catch (_: Exception) {}
            }
            a == "torch" -> if (!Sys.toggleTorch()) Toast.makeText(this, "Ліхтарик недоступний", Toast.LENGTH_SHORT).show()
            a == "wall" -> { cc.close(); pickWallpaper() }
            a == "mgos" -> { cc.close(); openSettings() }
            a == "system" -> { cc.close(); trySettings(Settings.ACTION_SETTINGS) }
            a == "share" -> openShare()
            a.startsWith("media:") -> {
                val parts = a.split(':')
                val list = Media.players.filter { it.hasContent }
                val p = list.getOrNull(parts[1].toInt()) ?: return
                when (parts[2]) {
                    "prev" -> p.prev()
                    "next" -> p.next()
                    "play" -> p.toggle()
                    "open" -> packageManager.getLaunchIntentForPackage(p.pkg)?.let { cc.close(); startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                }
            }
        }
    }

    /** Вікно Mg Share (окреме прозоре вікно поверх головного) */
    fun openShare() {
        cc.close()
        try { startActivity(Intent(this, ShareActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
    }

    private fun effName() = when (Prefs.effects) {
        0 -> "Ефекти: економ (${Ticker.fps} кадрів/с)"
        1 -> "Ефекти: баланс (${Ticker.fps} кадрів/с)"
        else -> "Ефекти: максимум (${Ticker.fps} кадрів/с)"
    }

    // ---------------- дії ----------------
    private fun panel(action: String) {
        try { startActivity(Intent(action)) } catch (_: Exception) { trySettings(Settings.ACTION_WIRELESS_SETTINGS) }
    }

    private fun trySettings(action: String) {
        try { startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {
            try { startActivity(Intent(Settings.ACTION_SETTINGS)) } catch (_: Exception) {}
        }
    }

    fun openNotifAccess() {
        val i = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, NotifListener.component(this).flattenToString())
        else Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        try { startActivity(i) } catch (_: Exception) { trySettings(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS) }
        Toast.makeText(this, "Увімкни «mgOS: музика та сповіщення». Якщо перемикач сірий — Про застосунок → ⋮ → Дозволити обмежені налаштування", Toast.LENGTH_LONG).show()
    }

    private fun askPostNotifications() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 3)
        }
    }

    fun isDefaultHome(): Boolean {
        val rm = getSystemService(RoleManager::class.java)
        return rm != null && rm.isRoleAvailable(RoleManager.ROLE_HOME) && rm.isRoleHeld(RoleManager.ROLE_HOME)
    }

    fun requestDefaultHome() {
        val rm = getSystemService(RoleManager::class.java)
        if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_HOME) && !rm.isRoleHeld(RoleManager.ROLE_HOME)) {
            @Suppress("DEPRECATION")
            startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_HOME), 1)
        } else trySettings(Settings.ACTION_HOME_SETTINGS)
    }

    private fun pickWallpaper() {
        try { startActivity(Intent.createChooser(Intent(Intent.ACTION_SET_WALLPAPER), "Шпалери")) } catch (_: Exception) {}
    }

    private fun setLiveWallpaper() {
        val i = Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
            .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, ComponentName(this, PixelWallpaperService::class.java))
        try { startActivity(i) } catch (_: Exception) {
            try { startActivity(Intent(WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER)) } catch (_: Exception) {}
        }
    }

    private fun openSettings() = startActivity(Intent(this, SettingsActivity::class.java))

    private fun toggleTheme() {
        Prefs.theme = if (Mg.light) "dark" else "light"
    }

    private fun addHome(key: String) {
        if (key !in grid.items) grid.items.add(key)
        grid.setItems(grid.items.toList())
        saveLayout()
    }

    private fun moveToDock(key: String) {
        if (dock.items.size >= dock.maxItems) { Toast.makeText(this, "Док заповнений (максимум ${dock.maxItems})", Toast.LENGTH_SHORT).show(); return }
        grid.items.remove(key)
        grid.setItems(grid.items.toList())
        if (key !in dock.items) dock.items.add(key)
        dock.invalidate()
        saveLayout()
    }

    private fun saveLayout() {
        Prefs.home = grid.items.toList()
        Prefs.dock = dock.items.toList()
    }

    // ---------------- початкова розкладка ----------------
    private val appsChanged: () -> Unit = {
        if (Apps.list.isNotEmpty()) {
            if (!Prefs.seeded) seed()
            val valid = Apps.list.mapTo(HashSet()) { it.key }
            val h = grid.items.filter { it in valid }
            val d = dock.items.filter { it in valid }
            if (h.size != grid.items.size || d.size != dock.items.size) {
                dock.items.clear(); dock.items.addAll(d)
                grid.setItems(h)
                saveLayout()
            }
        }
        grid.invalidate(); dock.invalidate(); drawer.grid.filter(drawer.search.text?.toString() ?: ""); drawer.invalidate()
    }

    private fun seed() {
        Prefs.seeded = true
        val d = ArrayList<String>()
        val intents = listOf(
            Intent(Intent.ACTION_DIAL),
            Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")),
            Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE),
            Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA))
        for (i in intents) Apps.resolve(this, i)?.let { if (it.key !in d) d += it.key }
        val prefer = listOf("com.android.settings", "com.android.vending", "com.google.android.apps.photos", "com.spotify.music",
            "org.telegram.messenger", "com.google.android.youtube", "com.google.android.gm", "com.google.android.apps.maps",
            "com.google.android.calendar", "com.google.android.deskclock", "com.google.android.calculator", "com.google.android.apps.nbu.files",
            "com.whatsapp", "com.instagram.android", "com.discord", "org.mozilla.firefox")
        val h = ArrayList<String>()
        for (pkg in prefer) Apps.list.firstOrNull { it.pkg == pkg && !it.work }?.let { if (it.key !in d && it.key !in h) h += it.key }
        for (a in Apps.list) { if (h.size >= 12) break; if (a.key !in d && a.key !in h && !a.work) h += a.key }
        dock.items.clear(); dock.items.addAll(d.take(dock.maxItems))
        grid.setItems(h.take(12))
        saveLayout()
    }

    // ---------------- зміни вигляду ----------------
    private val lookChanged: () -> Unit = {
        Apps.clearIcons()
        root.invalidate()
        topBar.invalidate(); grid.invalidate(); dock.invalidate(); card.invalidate(); cc.invalidate()
        drawer.refreshColors()
    }

    private val prefsListener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
        when (key) {
            "theme" -> { Mg.light = Prefs.theme == "light"; applyBars(); Mg.lookChanged() }
            "accent_mode", "custom_hue" -> Accent.refresh(this)
            "icon_style" -> { Apps.clearIcons(); grid.invalidate(); dock.invalidate(); drawer.invalidate() }
            "cols", "labels" -> { grid.cols = Prefs.cols; grid.relayout(); drawer.grid.filter(drawer.search.text?.toString() ?: "") }
            "status_bar" -> { insetTop = -1; applyBars() }
            "dock_border", "dock_stats" -> dock.invalidate()
            "card_pinned" -> {
                card.popover = !Prefs.cardPinned
                if (card.popover) card.setOpenNow(false) else card.setOpenNow(Prefs.cardOpen)
            }
            "effects" -> { lastBlur = -1; cc.invalidate() }
        }
    }

    // ---------------- життєвий цикл ----------------
    private val tick = object : Runnable {
        var n = 0
        override fun run() {
            topBar.invalidate()
            if (card.open) card.invalidate()
            if (n++ % 5 == 0) Sys.poll()
            ui.postDelayed(this, 1000)
        }
    }

    private var shareHeld = false

    // частота екрана (60/90/120 Гц) — щоб кадри анімацій лягали рівно на vsync
    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(id: Int) {}
        override fun onDisplayRemoved(id: Int) {}
        override fun onDisplayChanged(id: Int) { if (id == Display.DEFAULT_DISPLAY) updateRefresh() }
    }

    private fun updateRefresh() {
        val d = if (Build.VERSION.SDK_INT >= 30) display else @Suppress("DEPRECATION") windowManager.defaultDisplay
        d?.let { Ticker.setRefresh(it.refreshRate) }
    }

    override fun onResume() {
        super.onResume()
        updateRefresh()
        getSystemService(DisplayManager::class.java).registerDisplayListener(displayListener, ui)
        Ticker.paused = false
        // Mg Share: поки головний екран на екрані — ПК бачить телефон (якщо є свої пристрої й увімкнено в налаштуваннях)
        if (Prefs.shareHome && Share.devices.isNotEmpty() && !shareHeld) { shareHeld = true; Share.acquire() }
        NotifListener.recheck()
        Sys.poll()
        Media.refresh(this)
        Accent.refresh(this)
        ui.removeCallbacks(tick)
        ui.post(tick)
        welcome?.invalidate()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        // після повернення із застосунку статус-бар знову ховаємо (якщо так налаштовано)
        if (hasFocus && !Prefs.statusBar) applyBars()
    }

    override fun onStop() {
        super.onStop()
        // відкрили застосунок — повертаємось на чистий головний екран
        if (card.popover && card.open) card.setOpenNow(false)
    }

    override fun onPause() {
        super.onPause()
        if (shareHeld) { shareHeld = false; Share.release() }
        getSystemService(DisplayManager::class.java).unregisterDisplayListener(displayListener)
        Ticker.paused = true
        ui.removeCallbacks(tick)
        menu.dismiss()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // кнопка «Додому», коли ми вже вдома: закрити все, інакше — на першу сторінку
        if (Intent.ACTION_MAIN == intent.action && hasWindowFocus()) {
            var closed = false
            if (menu.showing) { menu.dismiss(); closed = true }
            if (card.popover && card.open) { card.close(); closed = true }
            if (cc.isOpen || cc.progress > 0f) { cc.close(); closed = true }
            if (drawerP > 0f) { setDrawer(false); closed = true }
            if (!closed) grid.goTo(0)
        } else {
            menu.dismiss(); cc.close(); setDrawer(false, false)
            if (card.popover) card.setOpenNow(false)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        when {
            welcome != null -> {}
            menu.showing -> menu.dismiss()
            cc.isOpen || cc.progress > 0f -> cc.close()
            drawerP > 0f -> setDrawer(false)
            card.popover && card.open -> card.close()
            else -> grid.goTo(0)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        Apps.offChange(appsChanged)
        Mg.offLook(lookChanged)
        Prefs.unregister(prefsListener)
    }

    private fun showWelcome() {
        val w = Welcome(this)
        w.onDefault = { requestDefaultHome() }
        w.onAccess = { openNotifAccess() }
        w.onDone = {
            Prefs.welcomed = true
            w.animate().alpha(0f).setDuration(220).withEndAction { root.removeView(w); welcome = null }.start()
        }
        welcome = w
        root.addView(w, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
}
