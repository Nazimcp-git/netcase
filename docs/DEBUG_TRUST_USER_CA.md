# Trusting the NetScope User CA in Your Own Apps (Debug Builds Only)

NetScope **never** bypasses certificate pinning or modifies third-party apps.
Since Android 7.0 (API 24), apps ignore user-installed CA certificates by default.
To inspect HTTPS traffic from **your own Android app during development**, add a debug-only network security configuration.

> **Never place this config in `src/main/` or `src/release/`.** Put it strictly under `src/debug/`.

## 1. Create `app/src/debug/res/xml/network_security_config.xml`

```xml
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <debug-overrides>
        <trust-anchors>
            <certificates src="system" />
            <certificates src="user" />
        </trust-anchors>
    </debug-overrides>
    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
            <certificates src="user" />
        </trust-anchors>
    </base-config>
</network-security-config>
```

## 2. Create `app/src/debug/AndroidManifest.xml`

```xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
    <application
        android:networkSecurityConfig="@xml/network_security_config"
        tools:replace="android:networkSecurityConfig" />
</manifest>
```

## 3. Verify Release Builds Are Safe
Run a release manifest merge check before shipping your app to confirm `network_security_config.xml` from `src/debug/` is excluded.
