package os.mg.launcher

import android.content.Context
import android.os.Build
import org.json.JSONObject
import java.io.InputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** Свій пристрій (ПК), з яким один раз з'єднались через QR. */
class ShareDevice(
    val id: String,
    @Volatile var name: String,
    val kind: String,
    val key: String,
    @Volatile var ip: String,
    @Volatile var port: Int,
) {
    @Volatile var online = false
}

/** Ідентичність телефону й список своїх пристроїв (окремо від налаштувань лаунчера). */
class ShareStore(ctx: Context) {
    private val sp = ctx.getSharedPreferences("mgshare", Context.MODE_PRIVATE)

    val myId: String = sp.getString("id", null) ?: hex(8).also { sp.edit().putString("id", it).apply() }
    val myName: String get() = sp.getString("name", null) ?: (Build.MODEL ?: "Телефон")

    var tileOffered: Boolean
        get() = sp.getBoolean("tile_offered", false)
        set(v) { sp.edit().putBoolean("tile_offered", v).apply() }

    fun devices(): MutableList<ShareDevice> {
        val o = runCatching { JSONObject(sp.getString("devices", "{}") ?: "{}") }.getOrDefault(JSONObject())
        val out = mutableListOf<ShareDevice>()
        for (id in o.keys()) {
            val d = o.getJSONObject(id)
            out += ShareDevice(id, d.optString("name", "ПК"), d.optString("kind", "laptop"), d.getString("key"),
                d.optString("ip", ""), d.optInt("port", ShareLink.PC_PORT))
        }
        return out
    }

    fun save(list: List<ShareDevice>) {
        val o = JSONObject()
        for (d in list) o.put(d.id, JSONObject().apply {
            put("name", d.name); put("kind", d.kind); put("key", d.key); put("ip", d.ip); put("port", d.port)
        })
        sp.edit().putString("devices", o.toString()).apply()
    }

    companion object {
        fun hex(n: Int): String {
            val b = ByteArray(n); SecureRandom().nextBytes(b)
            return b.joinToString("") { "%02x".format(it) }
        }
    }
}

/**
 * Протокол Mg Share — той самий, що в застосунку Mg Share і службі mgos-share на ПК:
 *  - пошук: UDP {"t":"hello","id":<мій id>} на :47811 (широкомовно) → ПК відповідає лише своїм {"t":"here",...}
 *  - запити підписані: X-Mg-From / X-Mg-Time / X-Mg-Sig = HMAC-SHA256(key, "from\ntime\nMETHOD\npath")
 *  - POST /hello {"port":47812} — «я відкритий, шли файли»; POST /bye — закрився; PUT /file?name= — файл
 */
object ShareLink {
    const val PC_PORT = 47811
    const val PHONE_PORT = 47812

    fun sign(key: String, from: String, t: String, method: String, path: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(unhex(key), "HmacSHA256"))
        return mac.doFinal("$from\n$t\n$method\n$path".toByteArray()).joinToString("") { "%02x".format(it) }
    }

    private fun unhex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

    private fun now() = (System.currentTimeMillis() / 1000).toString()

    private fun open(st: ShareStore, d: ShareDevice, method: String, path: String, timeout: Int = 4000): HttpURLConnection {
        val c = URL("http://${d.ip}:${d.port}$path").openConnection() as HttpURLConnection
        val t = now()
        c.requestMethod = method
        c.connectTimeout = timeout
        c.readTimeout = 20000
        c.useCaches = false
        c.setRequestProperty("X-Mg-From", st.myId)
        c.setRequestProperty("X-Mg-Time", t)
        c.setRequestProperty("X-Mg-Sig", sign(d.key, st.myId, t, method, path))
        return c
    }

    /** Широкомовний «привіт» на всі мережі телефону (Wi-Fi, власна роздача) + останні відомі IP. id → IP. */
    fun discover(st: ShareStore, devs: List<ShareDevice>, waitMs: Int = 1200): Map<String, String> {
        val found = HashMap<String, String>()
        val known = devs.map { it.id }.toSet()
        if (known.isEmpty()) return found
        try {
            DatagramSocket().use { s ->
                s.broadcast = true
                s.soTimeout = 250
                val msg = JSONObject().put("t", "hello").put("id", st.myId).toString().toByteArray()
                val targets = LinkedHashSet<InetAddress>()
                for (ni in NetworkInterface.getNetworkInterfaces()) {
                    if (!ni.isUp || ni.isLoopback) continue
                    for (ia in ni.interfaceAddresses) if (ia.address is Inet4Address) ia.broadcast?.let { targets += it }
                }
                targets += InetAddress.getByName("255.255.255.255")
                for (d in devs) if (d.ip.isNotEmpty()) runCatching { targets += InetAddress.getByName(d.ip) }
                for (a in targets) runCatching { s.send(DatagramPacket(msg, msg.size, a, PC_PORT)) }
                val buf = ByteArray(2048)
                val end = System.currentTimeMillis() + waitMs
                while (System.currentTimeMillis() < end && found.size < known.size) {
                    val p = DatagramPacket(buf, buf.size)
                    try { s.receive(p) } catch (_: SocketTimeoutException) { continue }
                    val j = runCatching { JSONObject(String(p.data, 0, p.length)) }.getOrNull() ?: continue
                    val id = j.optString("id")
                    if (j.optString("t") == "here" && id in known) found[id] = p.address.hostAddress ?: continue
                }
            }
        } catch (_: Exception) { }
        return found
    }

    /** «Я відкритий» — після цього ПК може надсилати файли й посилання на PHONE_PORT. */
    fun hello(st: ShareStore, d: ShareDevice): Boolean = runCatching {
        val c = open(st, d, "POST", "/hello")
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/json")
        val body = JSONObject().put("port", PHONE_PORT).put("name", st.myName).put("bg", false)
        c.outputStream.use { it.write(body.toString().toByteArray()) }
        val ok = c.responseCode == 200
        if (ok) JSONObject(c.inputStream.bufferedReader().readText()).optString("name").takeIf { it.isNotEmpty() }?.let { d.name = it }
        c.disconnect()
        ok
    }.getOrDefault(false)

    fun bye(st: ShareStore, d: ShareDevice) {
        runCatching { val c = open(st, d, "POST", "/bye", 1500); c.doOutput = true; c.outputStream.close(); c.responseCode; c.disconnect() }
    }

    /** Надсилає файл на ПК. progress(0..100). */
    fun upload(st: ShareStore, d: ShareDevice, name: String, size: Long, input: InputStream, progress: (Int) -> Unit): Boolean {
        val path = "/file?name=" + URLEncoder.encode(name, "UTF-8").replace("+", "%20")
        val c = open(st, d, "PUT", path, 6000)
        c.doOutput = true
        c.setFixedLengthStreamingMode(size)
        c.setRequestProperty("Content-Type", "application/octet-stream")
        var sent = 0L
        var last = -1
        c.outputStream.use { out ->
            input.use { inp ->
                val buf = ByteArray(1 shl 16)
                while (true) {
                    val n = inp.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    sent += n
                    val pct = if (size > 0) (sent * 100 / size).toInt() else 100
                    if (pct != last) { last = pct; progress(pct) }
                }
            }
        }
        val ok = c.responseCode == 200
        c.disconnect()
        return ok && sent == size
    }

    /** Посилання/текст на ПК: ПК покаже сповіщення «Відкрити» (посилання) або скопіює текст. */
    fun link(st: ShareStore, d: ShareDevice, text: String): Boolean = runCatching {
        val url = Regex("https?://[^\\s<>\"']+", RegexOption.IGNORE_CASE).find(text)?.value?.trimEnd('.', ',', ')', ';', '!', '?') ?: ""
        val c = open(st, d, "POST", "/link")
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/json")
        c.outputStream.use { it.write(JSONObject().put("url", url).put("text", text).toString().toByteArray()) }
        val ok = c.responseCode == 200
        c.disconnect()
        ok
    }.getOrDefault(false)

    /** З'єднання: QR з ПК містить http://<ip>:47811/pair/<token>. Повертає новий пристрій. */
    fun pair(st: ShareStore, url: String): ShareDevice {
        val u = runCatching { URL(url) }.getOrNull() ?: throw IllegalStateException("Це не QR з'єднання Mg Share")
        require(u.path.startsWith("/pair/")) { "Це не QR з'єднання Mg Share" }
        val c = u.openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.connectTimeout = 5000
        c.readTimeout = 8000
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/json")
        val body = JSONObject().put("id", st.myId).put("name", st.myName).put("kind", "phone").put("port", PHONE_PORT)
        c.outputStream.use { it.write(body.toString().toByteArray()) }
        val code = c.responseCode
        if (code == 410) throw IllegalStateException("QR застарів — натисни «Додати» на ПК ще раз")
        if (code != 200) throw IllegalStateException("ПК відповів $code")
        val j = JSONObject(c.inputStream.bufferedReader().readText())
        c.disconnect()
        return ShareDevice(j.getString("id"), j.optString("name", "ПК"), j.optString("kind", "laptop"), j.getString("key"),
            u.host, if (u.port > 0) u.port else PC_PORT)
    }
}
