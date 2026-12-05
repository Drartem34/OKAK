package os.mg.launcher

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.PendingIntent
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.view.View
import android.view.WindowInsets
import android.widget.Toast
import com.journeyapps.barcodescanner.ScanOptions
import java.util.concurrent.Executors
import kotlin.concurrent.thread

/**
 * Mg Share усередині mgOS-лаунчера: окреме прозоре вікно (іконка «Mg Share», «Поділитися», плитка в шторці,
 * центр керування). Поки воно відкрите — телефон видно ПК і він приймає файли.
 */
class ShareActivity : Activity(), ShareSheet.Host {
    private lateinit var sheet: ShareSheet
    private val pending = ArrayList<Uri>()
    private var pendingText: String? = null
    private var fromShare = false
    private var target: ShareDevice? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Mg.init(this)
        Share.init(this)
        sheet = ShareSheet(this, this)
        // від краю до краю: Android 11+ — новий API, Android 10 — старі прапорці
        if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false)
        else @Suppress("DEPRECATION") {
            sheet.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        }
        sheet.setOnApplyWindowInsetsListener { _, ins ->
            if (Build.VERSION.SDK_INT >= 30) {
                sheet.insetTop = ins.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()).top
                sheet.insetBottom = ins.getInsets(WindowInsets.Type.systemBars()).bottom
            } else @Suppress("DEPRECATION") {
                sheet.insetTop = ins.systemWindowInsetTop
                sheet.insetBottom = ins.systemWindowInsetBottom
            }
            sheet.invalidate()
            ins
        }
        setContentView(sheet)
        takeShare(intent)
        sheet.post { sheet.open() }
        offerTile()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        takeShare(intent)
        sheet.open()
    }

    override fun onStart() {
        super.onStart()
        Share.acquire()
    }

    override fun onStop() {
        super.onStop()
        Share.release()
    }

    override fun onResume() {
        super.onResume()
        Ticker.paused = false
    }

    override fun onPause() {
        super.onPause()
        Ticker.paused = true
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { if (!Share.sending) sheet.close() }

    override fun closed() {
        finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }

    // ---------- «Поділитися» з інших застосунків ----------
    private fun takeShare(i: Intent?) {
        i ?: return
        val uris = when (i.action) {
            Intent.ACTION_SEND -> listOfNotNull(
                if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                else @Suppress("DEPRECATION") i.getParcelableExtra(Intent.EXTRA_STREAM))
            Intent.ACTION_SEND_MULTIPLE ->
                (if (Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
                else @Suppress("DEPRECATION") i.getParcelableArrayListExtra(Intent.EXTRA_STREAM)) ?: emptyList()
            else -> emptyList()
        }
        if (uris.isEmpty()) {
            // поділились посиланням чи текстом (браузер, нотатки) — піде на ПК як «посилання з телефона»
            val txt = i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim()
            if (i.action == Intent.ACTION_SEND && !txt.isNullOrEmpty()) {
                pending.clear(); pendingText = txt; fromShare = true
                val one = txt.replace('\n', ' ')
                sheet.pendingLabel = "Надіслати: «" + (if (one.length > 60) one.take(60) + "…" else one) + "»"
            }
            return
        }
        pendingText = null
        pending.clear(); pending += uris; fromShare = true
        sheet.pendingLabel = "Надіслати: …"
        thread(isDaemon = true) {
            val first = runCatching { Share.nameOf(uris[0]).first }.getOrDefault("файл")
            val s = if (uris.size == 1) "Надіслати: $first" else "Надіслати: $first і ще ${uris.size - 1}"
            runOnUiThread { if (pending.isNotEmpty()) sheet.pendingLabel = s }
        }
    }

    override fun sendPending(d: ShareDevice) {
        val done: (Boolean) -> Unit = { ok ->
            if (ok && fromShare) {
                pending.clear(); pendingText = null; fromShare = false
                sheet.pendingLabel = null
                sheet.postDelayed({ if (!Share.sending) sheet.close() }, 1200)
            }
        }
        val txt = pendingText
        if (txt != null) Share.sendText(d, txt, done)
        else if (pending.isNotEmpty()) Share.send(d, pending.toList(), done)
    }

    // ---------- вибір файлів ----------
    override fun pickFiles(d: ShareDevice) {
        target = d
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        runCatching { @Suppress("DEPRECATION") startActivityForResult(i, REQ_PICK) }
            .onFailure { Toast.makeText(this, "Немає вибору файлів", Toast.LENGTH_SHORT).show() }
    }

    // ---------- з'єднання через QR ----------
    override fun scanQr() {
        val i = ScanOptions()
            .setPrompt("Наведи на QR «Додати пристрій» у топбарі ПК")
            .setBeepEnabled(false)
            .setOrientationLocked(false)
            .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
            .createScanIntent(this)
        runCatching { @Suppress("DEPRECATION") startActivityForResult(i, REQ_SCAN) }
            .onFailure { Toast.makeText(this, "Не вдалося відкрити камеру", Toast.LENGTH_SHORT).show() }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data == null) return
        when (requestCode) {
            REQ_PICK -> {
                val d = target ?: return
                val uris = ArrayList<Uri>()
                data.clipData?.let { cd -> for (k in 0 until cd.itemCount) cd.getItemAt(k).uri?.let { uris += it } }
                if (uris.isEmpty()) data.data?.let { uris += it }
                if (uris.isNotEmpty()) Share.send(d, uris)
            }
            REQ_SCAN -> {
                val txt = data.getStringExtra("SCAN_RESULT") ?: return
                Toast.makeText(this, "З'єднуюсь…", Toast.LENGTH_SHORT).show()
                Share.pair(txt) { err ->
                    if (err == null) { askNotifications(); Toast.makeText(this, "З'єднано", Toast.LENGTH_SHORT).show() }
                    else Toast.makeText(this, err, Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    override fun forget(d: ShareDevice) {
        AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("Забути ${d.name}?")
            .setMessage("Щоб знову обмінюватись файлами, треба буде з'єднатись через QR.")
            .setPositiveButton("Забути") { _, _ -> Share.forget(d) }
            .setNegativeButton("Ні", null)
            .show()
    }

    /** Сповіщення про отримані файли (Android 13+ питає дозвіл) */
    private fun askNotifications() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 7)
    }

    /** Плитка в шторці: Android 13+ вміє запропонувати її сам (один раз) */
    private fun offerTile() {
        if (Share.store.tileOffered || Build.VERSION.SDK_INT < 33 || Share.devices.isEmpty()) return
        Share.store.tileOffered = true
        runCatching {
            getSystemService(StatusBarManager::class.java).requestAddTileService(
                ComponentName(this, ShareTile::class.java), "Mg Share",
                Icon.createWithResource(this, R.drawable.ic_share_tile), Executors.newSingleThreadExecutor()) { }
        }
    }

    companion object {
        private const val REQ_PICK = 11
        private const val REQ_SCAN = 12
    }
}

/** Плитка в шторці: лише відкриває вікно Mg Share. Система будить її тільки на тап — без фону. */
class ShareTile : TileService() {
    override fun onStartListening() {
        qsTile?.apply { state = Tile.STATE_INACTIVE; label = "Mg Share"; updateTile() }
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    override fun onClick() {
        val i = Intent(this, ShareActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        } else {
            @Suppress("DEPRECATION") startActivityAndCollapse(i)
        }
    }
}
