import java.util.Properties
plugins { id("com.android.application") }
val localAppData = providers.environmentVariable("LOCALAPPDATA").orElse("${rootDir.path}/build").get()
// An isolated test installation never overwrites the user's signed app or its data.
val pennyVerification = providers.gradleProperty("pennyVerification").orNull == "true"
val pennyStandalone = providers.gradleProperty("pennyStandalone").orNull == "true"
val releaseSigningFile = file(providers.environmentVariable("PENNY_SIGNING_PROPERTIES")
    .orElse("$localAppData/PennyChartSigning/signing.properties").get())
val pennyRelay = providers.environmentVariable("PENNY_RELAY_URL").orElse("").get()
check(pennyRelay.isEmpty() || Regex("https://[A-Za-z0-9.-]+").matches(pennyRelay)) { "PENNY_RELAY_URL must look like https://host" }
layout.buildDirectory.set(file("$localAppData/PennyChartBuild/2.9.0/${if (pennyVerification) "verify" else if (pennyStandalone) "standalone" else "app"}"))
android {
    namespace = "com.penny.chart"
    buildFeatures { buildConfig = true }
    compileSdk = 36
    defaultConfig {
        applicationId = if (pennyVerification) "com.penny.chart.verify" else if (pennyStandalone) "com.penny.chart.independent" else "com.penny.chart"
        minSdk = 26
        targetSdk = 36
        versionCode = 20871
        versionName = "2.9.0"
        // The relay server between a phone and a PC outside the same Wi-Fi. Empty = no relay in this build.
        buildConfigField("String", "RELAY_URL", "\"${pennyRelay}\"")
        // standalone label follows the version (was a fixed "Penny Chart 2.8.59")
        manifestPlaceholders["pennyAppLabel"] = if (pennyStandalone) "Penny Chart $versionName" else "Penny Chart"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes {
        release { isMinifyEnabled = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro") }
    }
    if (releaseSigningFile.isFile) {
        val secrets = Properties().apply { releaseSigningFile.inputStream().use { load(it) } }
        signingConfigs.create("pennyRelease") {
            storeFile = file(secrets.getProperty("storeFile"))
            storePassword = secrets.getProperty("storePassword")
            keyAlias = secrets.getProperty("keyAlias")
            keyPassword = secrets.getProperty("keyPassword")
        }
        buildTypes.getByName("release").signingConfig = signingConfigs.getByName("pennyRelease")
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    if (pennyVerification) {
        buildTypes.getByName("release").isDebuggable = true
        buildTypes.getByName("release").signingConfig = signingConfigs.getByName("debug")
    }
    lint {
        abortOnError = true
        disable += "PropertyEscape"
    }
}
val releaseSigningConfigured = android.buildTypes.getByName("release").signingConfig?.storeFile?.isFile == true
val signingDiagnostic = "settingsPath=${releaseSigningFile.canonicalPath}, settings=${releaseSigningFile.isFile}, config=${android.buildTypes.getByName("release").signingConfig?.name}, keystore=$releaseSigningConfigured"
tasks.matching { it.name == "preReleaseBuild" }.configureEach {
    doFirst { check(releaseSigningConfigured) { "Release signing is required ($signingDiagnostic). Configure the local PennyChartSigning/signing.properties file." } }
}
// Push (FCM) is compiled in only when the Firebase config of the project is present: app/google-services.json (never committed or shared).
val fcmConfigured = !pennyVerification && !pennyStandalone && file("google-services.json").isFile
if (fcmConfigured) {
    apply(plugin = "com.google.gms.google-services")
    android.sourceSets.getByName("main").java.srcDir("src/fcm/java")
}
dependencies {
    implementation("org.nanohttpd:nanohttpd:2.3.1")
    if (fcmConfigured) {
        implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
        implementation("com.google.firebase:firebase-messaging")
    }
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    implementation("androidx.activity:activity:1.10.1")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.fragment:fragment:1.8.5")
    implementation("com.google.crypto.tink:tink-android:1.15.0")
}
