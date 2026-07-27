package dk.nexttrain.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody

private class Backend(private val body: String) {
    var lastUrl: HttpUrl? = null
        private set

    var callCount: Int = 0
        private set

    val api: RejseplanenApi =
        RejseplanenApi(
            RejseplanenClient(
                baseUrl = "https://example.test/api",
                accessId = "test-key",
                http = OkHttpClient.Builder()
                    .addInterceptor { chain ->
                        lastUrl = chain.request().url
                        callCount++
                        Response.Builder()
                            .request(chain.request())
                            .protocol(Protocol.HTTP_1_1)
                            .code(200)
                            .message("OK")
                            .body(body.toResponseBody("application/json".toMediaType()))
                            .build()
                    }
                    .build(),
            ),
        )
}

class ExtractStopsTest {

    @Test
    fun `reads a flat StopLocation array`() {
        val response = LocationResponse(
            stopLocation = listOf(
                StopLocation(extId = "1", name = "One"),
                StopLocation(extId = "2", name = "Two"),
            ),
        )
        assertEquals(listOf("1", "2"), extractStops(response).map { it.extId })
    }

    @Test
    fun `unwraps stopLocationOrCoordLocation and drops non-stop entries`() {
        val response = LocationResponse(
            stopLocationOrCoordLocation = listOf(
                StopLocationEntry(StopLocation(extId = "1")),
                // A CoordLocation entry, which carries no StopLocation.
                StopLocationEntry(),
                StopLocationEntry(StopLocation(extId = "2")),
            ),
        )
        assertEquals(listOf("1", "2"), extractStops(response).map { it.extId })
    }

    @Test
    fun `returns empty when neither shape is present`() {
        assertEquals(emptyList(), extractStops(LocationResponse()))
    }
}

class SearchStopsTest {

    @Test
    fun `returns empty for blank input without hitting the network`() = runTest {
        val backend = Backend("{}")
        assertEquals(emptyList(), backend.api.searchStops("   "))
        assertEquals(0, backend.callCount)
    }

    @Test
    fun `parses stops out of a wrapped location response`() = runTest {
        val backend = Backend(
            """
            {"stopLocationOrCoordLocation":[
              {"StopLocation":{"id":"A=1@O=Sorgenfri St.","extId":"8600858","name":"Sorgenfri St."}},
              {"CoordLocation":{"name":"Somewhere"}},
              {"StopLocation":{"id":"A=1@O=Sorgenfri St. (Bus)","extId":"000047222","name":"Sorgenfri St. (Bus)"}}
            ]}
            """.trimIndent(),
        )
        val stops = backend.api.searchStops("sorgenfri")
        assertEquals(listOf("Sorgenfri St.", "Sorgenfri St. (Bus)"), stops.map { it.name })
    }

    @Test
    fun `trims the query before sending it`() = runTest {
        val backend = Backend("{}")
        backend.api.searchStops("  sorgenfri  ")
        assertEquals("sorgenfri", assertNotNull(backend.lastUrl).queryParameter("input"))
    }
}

class DepartureBoardTest {

    @Test
    fun `requests a watch-sized board`() = runTest {
        val backend = Backend("""{"Departure":[]}""")
        backend.api.departureBoard("8600858")

        val url = assertNotNull(backend.lastUrl)
        assertEquals("8600858", url.queryParameter("id"))
        assertEquals("120", url.queryParameter("duration"))
        assertEquals("10", url.queryParameter("maxJourneys"))
    }

    @Test
    fun `returns empty when the Departure key is absent entirely`() = runTest {
        // HAFAS omits empty collections rather than sending [].
        assertEquals(emptyList(), Backend("{}").api.departureBoard("8600858"))
    }

    @Test
    fun `returns empty for a board with no departures`() = runTest {
        assertEquals(emptyList(), Backend("""{"Departure":[]}""").api.departureBoard("8600858"))
    }

    @Test
    fun `normalises and orders a realistic board by effective time`() = runTest {
        val backend = Backend(
            """
            {"Departure":[
              {"name":"Re 4250","type":"ST","stop":"Sorgenfri St.","direction":"København H",
               "date":"2026-07-26","time":"14:33:00","track":"1"},
              {"name":"Bus 190","type":"ST","stop":"Sorgenfri St.","direction":"Holte St.",
               "date":"2026-07-26","time":"14:37:00","rtDate":"2026-07-26","rtTime":"14:39:00"}
            ]}
            """.trimIndent(),
        )
        val board = backend.api.departureBoardNormalised("8600858")

        assertEquals(listOf("Re 4250", "Bus 190"), board.map { it.name })
        assertEquals(0, board[0].delayMinutes)
        assertEquals(2, board[1].delayMinutes)
        assertTrue(board[0].whenAt < board[1].whenAt)
    }
}
