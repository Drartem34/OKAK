package os.mg.launcher

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.NotificationManager
import android.bluetooth.BluetoothManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.StatFs
import android.os.SystemClock
import android.provider.Settings

/** Стан системи для топбару, доку й центру керування (аналог wpctl / nmcli / upower у mgOS) */
object Sys {
    private val ui = Handler(Looper.getMainLooper())
    private val listeners = LinkedHashSet<() -> Unit>()
    fun onChange(cb: () -> Unit) { listeners += cb }
    fun offChange(cb: () -> Unit) { listeners -= cb }
    private fun fire() = listeners.toList().forEach { it() }

    var battery = 100; private set
    var charging = false; private set
    /** "wifi" | "cell" | "eth" | "none" */
    var net = "none"; private set
    /** Wi-Fi увімкнено (навіть якщо не підключено) */
    var wifiOn = false; private set
    var wifiLevel = 0; private set
    var volume = 0; private set
    var muted = false; private set
    var ram = 0; private set
    var storage = 0; private set
    var torch = false; private set
    /** Енергозбереження системи — анімації тоді як в «Економ» */
    var saver = false; private set

    private var started = false
    private lateinit var app: Context
    private var torchId: String? = null

    fun start(ctx: Context) {
        if (started) return
        started = true
        app = ctx.applicationContext
        app.registerReceiver(object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                val lvl = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
                val sc = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
                if (lvl >= 0 && sc > 0) battery = lvl * 100 / sc
                val st = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
                charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL
                fire()
            }
        }, IntentFilter(Intent.ACTION_BATTERY_CHANGED))

        val pm = app.getSystemService(PowerManager::class.java)
        saver = pm.isPowerSaveMode
        app.registerReceiver(object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) { saver = pm.isPowerSaveMode; memo.clear(); fire() }
        }, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED))

        val cm = app.getSystemService(ConnectivityManager::class.java)
        cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                val n = when {
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cell"
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "eth"
                    else -> "none"
                }
                val ss = caps.signalStrength
                val lvl = when {
                    n != "wifi" -> 3
                    ss == NetworkCapabilities.SIGNAL_STRENGTH_UNSPECIFIED -> 3
                    ss >= -60 -> 3
                    ss >= -70 -> 2
                    ss >= -80 -> 1
                    else -> 0
                }
                ui.post { net = n; wifiLevel = lvl; fire() }
            }
            override fun onLost(network: Network) { ui.post { net = "none"; fire() } }
        })

        try {
            val cam = app.getSystemService(CameraManager::class.java)
            torchId = cam.cameraIdList.firstOrNull { cam.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
            cam.registerTorchCallback(object : CameraManager.TorchCallback() {
                override fun onTorchModeChanged(cameraId: String, enabled: Boolean) {
                    if (cameraId == torchId) { torch = enabled; fire() }
                }
            }, ui)
        } catch (_: Exception) {}
        poll()
    }

    /** Гучність, RAM і пам'ять — опитуємо (дешево), коли екран видно */
    fun poll() {
        if (!started) return
        memo.clear()
        val am = app.getSystemService(AudioManager::class.java)
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val v = am.getStreamVolume(AudioManager.STREAM_MUSIC)
        volume = v * 100 / max
        muted = v == 0 || am.isStreamMute(AudioManager.STREAM_MUSIC)
        wifiOn = try { app.getSystemService(WifiManager::class.java).isWifiEnabled } catch (_: Exception) { net == "wifi" }
        val mi = ActivityManager.MemoryInfo()
        app.getSystemService(ActivityManager::class.java).getMemoryInfo(mi)
        if (mi.totalMem > 0) ram = ((mi.totalMem - mi.availMem) * 100 / mi.totalMem).toInt()
        try {
            val st = StatFs(Environment.getDataDirectory().path)
            storage = ((st.totalBytes - st.availableBytes) * 100 / st.totalBytes.coerceAtLeast(1)).toInt()
        } catch (_: Exception) {}
        fire()
    }

    fun uptimeSec() = SystemClock.elapsedRealtime() / 1000

    // ---------------- дії ----------------
    fun setVolume(pct: Int) {
        val am = app.getSystemService(AudioManager::class.java)
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        am.setStreamVolume(AudioManager.STREAM_MUSIC, (pct.coerceIn(0, 100) * max + 50) / 100, 0)
        poll()
    }

    // Центр керування малює кожен кадр анімації — системні запити (IPC до system_server) кешуємо на секунду
    private val memo = HashMap<String, Pair<Long, Any>>()
    @Suppress("UNCHECKED_CAST")
    private inline fun <T : Any> cached(k: String, f: () -> T): T {
        val now = SystemClock.uptimeMillis()
        memo[k]?.let { if (now - it.first < 1000) return it.second as T }
        return f().also { memo[k] = now to it }
    }

    fun canWriteSettings(ctx: Context) = cached("write") { Settings.System.canWrite(ctx) }

    fun brightness(ctx: Context): Int = cached("bri") {
        val v = try { Settings.System.getInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS) } catch (_: Exception) { 128 }
        (v * 100 / 255).coerceIn(0, 100)
    }

    fun setBrightness(ctx: Context, pct: Int) {
        if (!canWriteSettings(ctx)) return
        try {
            Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL)
            Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS, (pct.coerceIn(1, 100) * 255 / 100))
        } catch (_: Exception) {}
        memo.remove("bri")
    }

    fun toggleTorch(): Boolean {
        val id = torchId ?: return false
        return try { app.getSystemService(CameraManager::class.java).setTorchMode(id, !torch); true } catch (_: Exception) { false }
    }

    @SuppressLint("MissingPermission")
    fun bluetoothOn(ctx: Context): Boolean = cached("bt") {
        try { ctx.getSystemService(BluetoothManager::class.java)?.adapter?.isEnabled == true } catch (_: Exception) { false }
    }

    fun dndOn(ctx: Context): Boolean = cached("dnd") {
        ctx.getSystemService(NotificationManager::class.java).currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL
    }

    /** true — перемкнули, false — треба дати доступ */
    fun toggleDnd(ctx: Context): Boolean {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (!nm.isNotificationPolicyAccessGranted) return false
        nm.setInterruptionFilter(if (dndOn(ctx)) NotificationManager.INTERRUPTION_FILTER_ALL else NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        memo.remove("dnd")
        return true
    }

    fun powerSave(ctx: Context) = if (started) saver else ctx.getSystemService(PowerManager::class.java).isPowerSaveMode

    /** Відкрити шторку сповіщень (як свайп униз у звичайних лаунчерах) */
    @SuppressLint("WrongConstant")
    fun expandNotifications(ctx: Context) {
        try {
            val sbm = ctx.getSystemService("statusbar")
            sbm.javaClass.getMethod("expandNotificationsPanel").invoke(sbm)
        } catch (_: Throwable) {}
    }

    @SuppressLint("WrongConstant")
    fun expandQuickSettings(ctx: Context) {
        try {
            val sbm = ctx.getSystemService("statusbar")
            sbm.javaClass.getMethod("expandSettingsPanel").invoke(sbm)
        } catch (_: Throwable) { expandNotifications(ctx) }
    }
}
