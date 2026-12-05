package os.mg.launcher

import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock

/**
 * Плеєри (MediaSession) — аналог MPRIS у clock_popover.h: назва, виконавець, обкладинка,
 * позиція, керування. Потрібен доступ до сповіщень (NotifListener).
 */
object Media {
    class Player(val c: MediaController) {
        val pkg: String get() = c.packageName
        var source = ""
        val meta: MediaMetadata? get() = c.metadata
        val state: PlaybackState? get() = c.playbackState
        val playing: Boolean get() = state?.state == PlaybackState.STATE_PLAYING || state?.state == PlaybackState.STATE_BUFFERING
        val title: String get() = meta?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE) ?: ""
        val artist: String get() = meta?.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
            ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE) ?: ""
        val art: Bitmap? get() = meta?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART) ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_ART)
            ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
        /** Тривалість, мс (0 — невідома: стріми, браузер без position state) */
        val length: Long get() = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION)?.coerceAtLeast(0) ?: 0
        /** Поточна позиція з урахуванням часу, що минув від останнього оновлення */
        val position: Long get() {
            val s = state ?: return 0
            var p = s.position
            if (s.state == PlaybackState.STATE_PLAYING && s.lastPositionUpdateTime > 0) {
                p += ((SystemClock.elapsedRealtime() - s.lastPositionUpdateTime) * s.playbackSpeed).toLong()
            }
            val len = length
            return if (len > 0) p.coerceIn(0, len) else p.coerceAtLeast(0)
        }
        val hasContent: Boolean get() = title.isNotBlank()

        fun toggle() { val tc = c.transportControls; if (playing) tc.pause() else tc.play() }
        fun prev() = c.transportControls.skipToPrevious()
        fun next() = c.transportControls.skipToNext()
        fun seek(ms: Long) = c.transportControls.seekTo(ms)
    }

    private val ui = Handler(Looper.getMainLooper())
    var players: List<Player> = emptyList()
        private set
    private var msm: MediaSessionManager? = null
    private var listening = false
    private val listeners = LinkedHashSet<() -> Unit>()
    private val callbacks = HashMap<MediaController, MediaController.Callback>()

    fun onChange(cb: () -> Unit) { listeners += cb }
    fun offChange(cb: () -> Unit) { listeners -= cb }
    private fun fire() = listeners.toList().forEach { it() }

    /** Головний плеєр: той, що грає, інакше — останній з вмістом */
    val current: Player? get() = players.firstOrNull { it.playing && it.hasContent } ?: players.firstOrNull { it.hasContent }

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { list -> ui.post { set(list ?: emptyList()) } }

    fun refresh(ctx: Context) {
        val app = ctx.applicationContext
        if (!NotifListener.granted(app)) { set(emptyList()); return }
        val m = msm ?: app.getSystemService(MediaSessionManager::class.java).also { msm = it }
        try {
            if (!listening) {
                m.addOnActiveSessionsChangedListener(sessionsListener, NotifListener.component(app), ui)
                listening = true
            }
            set(m.getActiveSessions(NotifListener.component(app)))
        } catch (_: SecurityException) {
            set(emptyList())
        }
    }

    private fun set(list: List<MediaController>) {
        for ((c, cb) in callbacks) c.unregisterCallback(cb)
        callbacks.clear()
        val pm = Mg.app.packageManager
        players = list.map { c ->
            Player(c).also { p ->
                p.source = try { pm.getApplicationLabel(pm.getApplicationInfo(c.packageName, 0)).toString() } catch (_: PackageManager.NameNotFoundException) { c.packageName }
                val cb = object : MediaController.Callback() {
                    override fun onPlaybackStateChanged(state: PlaybackState?) = fire()
                    override fun onMetadataChanged(metadata: MediaMetadata?) = fire()
                    override fun onSessionDestroyed() { ui.post { refresh(Mg.app) } }
                }
                c.registerCallback(cb, ui)
                callbacks[c] = cb
            }
        }
        fire()
    }

    fun mmss(ms: Long): String {
        val s = (ms / 1000).coerceAtLeast(0)
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }
}
