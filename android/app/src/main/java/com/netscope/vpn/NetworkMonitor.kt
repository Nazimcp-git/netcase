package com.netscope.vpn

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest

/**
 * Detects Wi-Fi <-> Cellular <-> Ethernet <-> Offline switches so the Go engine
 * marks in-flight flows as interrupted instead of dropping them silently.
 */
class NetworkMonitor(
    context: Context,
    private val onNetworkTypeChanged: (String) -> Unit
) {
    private val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private var lastType: String = currentNetworkType()

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = emitIfChanged()
        override fun onLost(network: Network) = emitIfChanged()
        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) = emitIfChanged()
    }

    fun start() {
        val req = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        cm.registerNetworkCallback(req, callback)
    }

    fun stop() {
        try {
            cm.unregisterNetworkCallback(callback)
        } catch (_: IllegalArgumentException) {
            // Already unregistered
        }
    }

    fun currentNetworkType(): String {
        val active = cm.activeNetwork ?: return "Offline"
        val caps = cm.getNetworkCapabilities(active) ?: return "Offline"
        return when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "Cellular"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "Ethernet"
            else -> "Offline"
        }
    }

    private fun emitIfChanged() {
        val next = currentNetworkType()
        if (next != lastType) {
            lastType = next
            onNetworkTypeChanged(next)
        }
    }
}
