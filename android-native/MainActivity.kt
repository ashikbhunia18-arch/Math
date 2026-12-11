package com.nextstep.edu

import android.os.Bundle
import android.view.WindowManager
import com.getcapacitor.BridgeActivity
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "ScreenProtection")
class ScreenProtectionPlugin : Plugin() {
    @PluginMethod
    fun enableSecure(call: PluginCall) {
        activity.runOnUiThread {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            call.resolve()
        }
    }

    @PluginMethod
    fun disableSecure(call: PluginCall) {
        activity.runOnUiThread {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            call.resolve()
        }
    }
}

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ScreenProtectionPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
