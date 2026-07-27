package dk.nexttrain.core

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.DeserializationStrategy
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Thin HTTP wrapper for the Rejseplanen Labs API 2.0.
 *
 * A port of `mobile/services/rejseplanen/client.ts`: injects `accessId` and
 * `format=json`, and turns HAFAS `errorCode` responses — which arrive with
 * HTTP 200 — into thrown errors.
 */
class RejseplanenException(message: String, val code: String? = null) : IOException(message)

class RejseplanenClient(
    private val baseUrl: String,
    private val accessId: String,
    private val http: OkHttpClient = defaultHttpClient(),
    private val io: CoroutineDispatcher = Dispatchers.IO,
) {
    companion object {
        fun defaultHttpClient(): OkHttpClient =
            OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(15, TimeUnit.SECONDS)
                .build()
    }

    /**
     * Call an endpoint (e.g. "departureBoard") and parse the body as [T].
     *
     * Unlike the TypeScript, the query string is built with OkHttp's
     * [okhttp3.HttpUrl.Builder] rather than by hand — the original does it
     * manually only because Hermes' URL polyfill lacks `searchParams`.
     */
    suspend fun <T : HafasResponse> get(
        endpoint: String,
        params: Map<String, String>,
        deserializer: DeserializationStrategy<T>,
    ): T = withContext(io) {
        if (accessId.isEmpty()) {
            throw RejseplanenException(
                "Missing Rejseplanen access id. Set rejseplanen.accessId in watch/local.properties.",
            )
        }

        val url = baseUrl.toHttpUrl().newBuilder()
            .addPathSegment(endpoint)
            .addQueryParameter("accessId", accessId)
            .addQueryParameter("format", "json")
            .apply {
                params.forEach { (key, value) ->
                    if (value.isNotEmpty()) addQueryParameter(key, value)
                }
            }
            .build()

        val request = Request.Builder().url(url).header("Accept", "application/json").build()

        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw RejseplanenException("HTTP ${response.code} calling $endpoint")
            }
            val body = response.body.string()
            val parsed = hafasJson.decodeFromString(deserializer, body)

            // The failure that actually happens in production: quota exhaustion
            // arrives as HTTP 200 with errorCode API_QUOTA.
            parsed.errorCode?.let { code ->
                throw RejseplanenException(parsed.errorText ?: "API error $code", code)
            }
            parsed
        }
    }
}
