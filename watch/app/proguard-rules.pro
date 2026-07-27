# kotlinx.serialization relies on generated serializers being reachable by
# reflection from the @Serializable classes' companions. R8 does not know that,
# and without these rules a minified release build parses every response into
# nothing — or crashes at the first decode. The debug build would look fine.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**

-keepclassmembers class dk.nexttrain.core.** {
    *** Companion;
}
-keepclasseswithmembers class dk.nexttrain.core.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class dk.nexttrain.core.**$$serializer { *; }

# OkHttp ships references to optional Conscrypt/BouncyCastle providers and to
# Animal Sniffer annotations that are absent at runtime.
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn org.codehaus.mojo.animal_sniffer.*
