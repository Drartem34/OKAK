plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "os.mg.launcher"
    compileSdk = 35
    defaultConfig {
        applicationId = "os.mg.launcher"
        minSdk = 29
        targetSdk = 35
        versionCode = 4
        versionName = "1.3"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("debug")   // особистий застосунок — без Play Store
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

// Інтерфейс — лише фреймворк Android; єдина залежність — сканер QR для з'єднання Mg Share з ПК
dependencies {
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")   // тягне лише com.google.zxing:core, без androidx
}
