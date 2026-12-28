package com.mamenko.airplain

import android.content.Context
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.junit.After
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate
import java.util.regex.Pattern

@RunWith(AndroidJUnit4::class)
class AirPlainUiE2ETest {
    companion object {
        private var stateReset = false
    }

    private lateinit var context: Context
    private lateinit var device: UiDevice
    private val packageName = "com.mamenko.airplain"
    private val timeout = 15_000L

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        if (!stateReset) {
            resetApplicationState()
            stateReset = true
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            device.executeShellCommand(
                "pm grant $packageName android.permission.POST_NOTIFICATIONS",
            )
        }
        device.executeShellCommand("input keyevent KEYCODE_HOME")
        launchApp()
        assertVisible("flights-tab-button")
    }

    @After
    fun tearDown() {
        device.pressHome()
    }

    @Test
    fun navigation_reaches_all_primary_tabs_and_add_flight_screen() {
        clickByResource("stats-tab-button")
        assertVisible("stats-capture-card")

        clickByResource("profile-tab-button")
        assertTextVisible("Profile")

        clickByResource("settings-tab-button")
        assertTextVisible("Settings")

        clickByResource("flights-tab-button")
        clickByResource("flights-add-button")
        assertVisible("add-manually-button")
    }

    @Test
    fun manual_flight_can_be_added_archived_and_opened_from_achievement_notification() {
        clickByResource("flights-add-button")
        clickByResource("add-manually-button")

        inputText("add-airline-code-input", "ZZ")
        inputText("add-airline-name-input", "UI E2E Airline")
        inputText("add-flight-number-input", "9999")
        selectAirport("add-departure-airport-select", "JFK")
        selectTomorrow()
        selectAirport("add-arrival-airport-select", "LAX")
        dismissDateTimePicker()
        dismissDateTimePicker()

        scrollToResource("add-submit-button")
        val submit = waitFor(By.res("add-submit-button"), timeout)
        assertNotNull("Missing add submit button", submit)
        assertTrue("Add button is still disabled", submit!!.isEnabled)
        submit.click()
        assertTextVisible("ZZ 9999")
        val flightCard = waitFor(By.res(Pattern.compile("flight-card-\\d+")), timeout)
        assertNotNull("Expected the manually added flight card", flightCard)

        archiveFlight(flightCard!!)
        assertTrue(
            "Expected the flight to be removed from Actual flights",
            device.wait(Until.gone(By.res(Pattern.compile("flight-card-\\d+"))), timeout),
        )

        launchRoute("/flights/past")
        assertNotNull(
            "Expected the archived flight card in Past flights",
            waitFor(By.res(Pattern.compile("flight-card-\\d+")), timeout),
        )
        clickByResource("stats-tab-button")
        assertVisible("stats-capture-card")

        clickByResource("profile-tab-button")
        assertTextVisible("Profile")
        device.openNotification()
        val notification = device.wait(
            Until.findObject(By.text("New achievement!")),
            timeout,
        )
        assertNotNull("Expected a new achievement notification", notification)
        notification.click()
        assertVisible("achievement-modal")
    }

    private fun launchApp() {
        launchRoute("/flights/actual")
    }

    private fun launchRoute(route: String) {
        device.executeShellCommand(
            "am start -W -a android.intent.action.VIEW " +
                "-c android.intent.category.BROWSABLE " +
                "-d airplain://$route " +
                "-n $packageName/.MainActivity",
        )
        assertNotNull(
            "App did not finish cold start on $route",
            waitFor(By.res("flights-tab-button"), 60_000),
        )
    }

    private fun resetApplicationState() {
        context.databaseList().forEach(context::deleteDatabase)
        context.cacheDir.listFiles()?.forEach { file -> file.deleteRecursively() }
        context.filesDir.listFiles()?.forEach { file -> file.deleteRecursively() }
    }

    private fun clickByResource(resourceId: String) {
        val target = waitFor(By.res(resourceId), timeout)
        assertNotNull("Missing UI element: $resourceId", target)
        target!!.click()
        device.waitForIdle()
    }

    private fun assertVisible(resourceId: String) {
        assertNotNull("Missing UI element: $resourceId", waitFor(By.res(resourceId), timeout))
    }

    private fun assertTextVisible(text: String) {
        assertNotNull("Missing text: $text", waitFor(By.text(text), timeout))
    }

    private fun inputText(resourceId: String, value: String) {
        val input = waitFor(By.res(resourceId), timeout)
        assertNotNull("Missing input: $resourceId", input)
        input!!.text = value
        device.waitForIdle()
    }

    private fun selectAirport(resourceId: String, airportCode: String) {
        var search = waitFor(By.res("$resourceId input"), 1_000)
        if (search == null) {
            clickByResource(resourceId)
            search = waitFor(By.res("$resourceId input"), 10_000)
        }
        assertNotNull("Missing airport search input", search)
        search!!.text = airportCode
        device.waitForIdle()
        var option = waitFor(By.res("select-option-$airportCode"), 5_000)
        if (option == null) {
            val airportList = device.findObject(
                By.clazz("android.widget.ScrollView").scrollable(true),
            )
            repeat(5) {
                option = waitFor(By.res("select-option-$airportCode"), 1_000)
                if (option != null) {
                    return@repeat
                }
                airportList?.scroll(Direction.DOWN, 1.0f)
                device.waitForIdle()
            }
        }
        assertNotNull("Missing airport option: $airportCode", option)
        var clickable = option
        while (clickable != null && !clickable.isClickable) {
            clickable = clickable.parent
        }
        assertNotNull("Airport option is not clickable: $airportCode", clickable)
        clickable!!.click()
        device.waitForIdle()
    }

    private fun dismissDateTimePicker() {
        val button = waitFor(By.res("android:id/button1"), timeout)
        assertNotNull("Expected the arrival date picker", button)
        button!!.click()
        device.waitForIdle()
    }

    private fun selectTomorrow() {
        var picker = waitFor(By.res("android:id/datePicker"), timeout)
        if (picker == null) {
            scrollToResource("add-departure-date-input")
            clickByResource("add-departure-date-input")
            picker = waitFor(By.res("android:id/datePicker"), timeout)
        }
        assertNotNull("Expected departure date picker", picker)
        val today = LocalDate.now()
        val tomorrow = today.plusDays(1)
        if (today.month != tomorrow.month) {
            clickByResource("android:id/next")
        }
        val day = waitFor(By.text(tomorrow.dayOfMonth.toString()), timeout)
        assertNotNull("Missing tomorrow in the date picker", day)
        day!!.click()
        dismissDateTimePicker()
        dismissDateTimePicker()
    }

    private fun archiveFlight(card: UiObject2) {
        card.swipe(Direction.RIGHT, 1.0f)
        device.waitForIdle(timeout.toInt().toLong())
    }

    private fun scrollToResource(resourceId: String) {
        device.executeShellCommand("input keyevent KEYCODE_HIDE_KEYBOARD")
        device.waitForIdle()
        if (device.hasObject(By.res(resourceId))) {
            return
        }
        repeat(10) {
            if (device.hasObject(By.res(resourceId))) {
                return
            }
            val formScroll = device.findObject(
                By.clazz("android.widget.ScrollView").scrollable(true),
            )
            assertNotNull("Missing scrollable add-flight form", formScroll)
            formScroll!!.scroll(Direction.DOWN, 1.0f)
            device.waitForIdle()
        }
        assertVisible(resourceId)
    }

    private fun waitFor(selector: androidx.test.uiautomator.BySelector, duration: Long): UiObject2? {
        device.wait(Until.findObject(selector), duration)
        return device.findObject(selector)
    }
}
