package dk.nexttrain.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.serializer
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody

/**
 * The network boundary is stubbed with an OkHttp interceptor rather than a mock
 * server: it needs no extra dependency, cannot bind a port, and still exercises
 * the real URL building and response handling. Nothing here mocks the client
 * itself — mocking the thing under test would mean no longer testing it.
 */
private class StubBackend(
    private val code: Int = 200,
    private val body: String = "{}",
) {
    var lastUrl: HttpUrl? = null
        private set

    var callCount: Int = 0
        private set

    val client: OkHttpClient =
        OkHttpClient.Builder()
            .addInterceptor { chain ->
                lastUrl = chain.request().url
                callCount++
                Response.Builder()
                    .request(chain.request())
                    .protocol(Protocol.HTTP_1_1)
                    .code(code)
                    .message(if (code == 200) "OK" else "Error")
                    .body(body.toResponseBody("application/json".toMediaType()))
                    .build()
            }
            .build()
}

private fun clientFor(
    backend: StubBackend,
    accessId: String = "test-key",
    baseUrl: String = "https://example.test/api",
) = RejseplanenClient(baseUrl = baseUrl, accessId = accessId, http = backend.client)

class RejseplanenClientTest {

    @Test
    fun `injects accessId and format on every request`() = runTest {
        val backend = StubBackend(body = """{"Departure":[]}""")
        clientFor(backend).get(
            "departureBoard",
            mapOf("id" to "8600858"),
            serializer<DepartureBoardResponse>(),
        )

        val url = assertNotNull(backend.lastUrl)
        assertEquals("test-key", url.queryParameter("accessId"))
        assertEquals("json", url.queryParameter("format"))
        assertEquals("8600858", url.queryParameter("id"))
        assertTrue(url.encodedPath.endsWith("/api/departureBoard"))
    }

    @Test
    fun `omits empty parameters rather than sending blanks`() = runTest {
        val backend = StubBackend(body = "{}")
        clientFor(backend).get(
            "location.name",
            mapOf("input" to "", "id" to "keep"),
            serializer<LocationResponse>(),
        )

        val url = assertNotNull(backend.lastUrl)
        assertNull(url.queryParameter("input"))
        assertEquals("keep", url.queryParameter("id"))
    }

    @Test
    fun `throws before any request when the access id is missing`() = runTest {
        val backend = StubBackend()
        val error = assertFailsWith<RejseplanenException> {
            clientFor(backend, accessId = "").get("departureBoard", emptyMap(), serializer<DepartureBoardResponse>())
        }
        assertTrue(error.message!!.contains("access id"))
        // The point of the guard: no quota is spent discovering the key is absent.
        assertEquals(0, backend.callCount)
    }

    @Test
    fun `turns a non-2xx status into a RejseplanenException`() = runTest {
        val backend = StubBackend(code = 500, body = "boom")
        val error = assertFailsWith<RejseplanenException> {
            clientFor(backend).get("departureBoard", emptyMap(), serializer<DepartureBoardResponse>())
        }
        assertTrue(error.message!!.contains("500"))
        assertNull(error.code)
    }

    @Test
    fun `treats HTTP 200 with an errorCode as a failure`() = runTest {
        // The real production failure: quota exhaustion arrives as a 200.
        val backend = StubBackend(
            code = 200,
            body = """{"errorCode":"API_QUOTA","errorText":"Quota exceeded for this access ID"}""",
        )
        val error = assertFailsWith<RejseplanenException> {
            clientFor(backend).get("departureBoard", emptyMap(), serializer<DepartureBoardResponse>())
        }
        assertEquals("API_QUOTA", error.code)
        assertEquals("Quota exceeded for this access ID", error.message)
    }

    @Test
    fun `falls back to a generic message when errorText is absent`() = runTest {
        val backend = StubBackend(body = """{"errorCode":"SVC_LOC"}""")
        val error = assertFailsWith<RejseplanenException> {
            clientFor(backend).get("location.name", emptyMap(), serializer<LocationResponse>())
        }
        assertEquals("SVC_LOC", error.code)
        assertTrue(error.message!!.contains("SVC_LOC"))
    }

    @Test
    fun `ignores unknown keys in the payload`() = runTest {
        // Real HAFAS responses carry far more than the models declare. Strict
        // parsing would throw here; JSON.parse on the phone never would.
        val backend = StubBackend(
            body = """{"Departure":[],"serverVersion":"2.53","dialectVersion":"1.29","unknown":{"a":1}}""",
        )
        val parsed = clientFor(backend)
            .get("departureBoard", emptyMap(), serializer<DepartureBoardResponse>())
        assertEquals(emptyList(), parsed.departure)
    }

    @Test
    fun `builds a valid URL when the base URL has a trailing slash`() = runTest {
        val backend = StubBackend(body = "{}")
        clientFor(backend, baseUrl = "http://localhost:8100/api/")
            .get("departureBoard", emptyMap(), serializer<DepartureBoardResponse>())

        assertEquals("/api/departureBoard", assertNotNull(backend.lastUrl).encodedPath)
    }
}
