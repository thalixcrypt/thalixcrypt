# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# R8 (10.12.2026, Google-Play-Pflicht ab 15.02.2027: mind. 25 % Code-Optimierung).
# Eigener Code bleibt ganz erhalten (klein, viel per Reflexion/JNI aus React Native aufgerufen) –
# geschrumpft werden vor allem die großen fremden Bausteine.
-keep class com.cipher.** { *; }
# Nitro + MMKV (Aufrufe aus C++ per JNI)
-keep class com.margelo.** { *; }
# Schlüsselbund, Zufall, Ansichten, Firebase-Brücke
-keep class com.oblador.keychain.** { *; }
-keep class org.linusu.** { *; }
-keep class com.swmansion.rnscreens.** { *; }
-keep class com.th3rdwave.safeareacontext.** { *; }
-keep class com.horcrux.svg.** { *; }
-keep class io.invertase.firebase.** { *; }
-keep class com.oney.WebRTCModule.** { *; }
# Glas-Leiste
-keep class eightbitlab.com.blurview.** { *; }
-dontwarn org.webrtc.**
