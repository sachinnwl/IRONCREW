# Add project specific ProGuard rules here.
# Keep Capacitor, Health Connect, Firebase Authentication & Android Credential Manager classes intact.
-keepattributes *Annotation*,Signature,InnerClasses,SourceFile,LineNumberTable
-keep class com.getcapacitor.** { *; }
-dontwarn com.getcapacitor.**
-keep class app.capgo.plugin.health.** { *; }
-keep class androidx.health.connect.client.** { *; }
-keep class io.capawesome.capacitorjs.plugins.firebase.authentication.** { *; }
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
