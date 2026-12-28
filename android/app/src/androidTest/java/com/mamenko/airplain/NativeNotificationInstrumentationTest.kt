package com.mamenko.airplain

import android.app.Instrumentation
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeNotificationInstrumentationTest {
    private lateinit var context: Context
    private lateinit var notificationManager: NotificationManager
    private lateinit var instrumentation: Instrumentation

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        instrumentation = InstrumentationRegistry.getInstrumentation()
        notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            instrumentation.uiAutomation.adoptShellPermissionIdentity(android.Manifest.permission.POST_NOTIFICATIONS)
        }
        notificationManager.cancelAll()
    }

    @After
    fun tearDown() {
        notificationManager.cancelAll()
        instrumentation.uiAutomation.dropShellPermissionIdentity()
    }

    @Test
    fun posted_notification_pending_intent_cold_starts_main_activity_with_deep_link() {
        val flightId = 37
        val flight = JSONObject()
            .put("flightId", flightId)
            .put("airline", "AA")
            .put("flightNumber", "123")
        val monitor = instrumentation.addMonitor(MainActivity::class.java.name, null, false)

        try {
            NativeBackgroundProcessor.showNotification(
                context,
                flight,
                "Departure gate was changed to C4.",
                false,
            )
            val posted = waitForNotification(100000 + flightId)
            assertNotNull("Expected the native flight notification to be posted", posted)

            posted.notification.contentIntent.send()

            val activity = monitor.waitForActivityWithTimeout(15_000)
            assertNotNull("Expected the PendingIntent to launch MainActivity", activity)
            assertTrue(activity is MainActivity)
            assertEquals(Intent.ACTION_VIEW, activity.intent.action)
            assertEquals(
                Uri.parse("airplain:///flights/actual?flightId=$flightId"),
                activity.intent.data,
            )
            assertTrue(activity.intent.hasCategory(Intent.CATEGORY_BROWSABLE))
            activity.finish()
        } finally {
            instrumentation.removeMonitor(monitor)
        }
    }

    private fun waitForNotification(notificationId: Int): android.service.notification.StatusBarNotification {
        val deadline = System.currentTimeMillis() + 10_000
        while (System.currentTimeMillis() < deadline) {
            val notification = notificationManager.activeNotifications.firstOrNull { it.id == notificationId }
            if (notification != null) {
                return notification
            }
            Thread.sleep(100)
        }
        error("Notification $notificationId was not posted within 10 seconds")
    }
}
