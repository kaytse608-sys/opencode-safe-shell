plugins{id("com.android.application");id("org.jetbrains.kotlin.android");id("org.jetbrains.kotlin.plugin.compose");id("com.google.devtools.ksp")}
android{namespace="com.yuri.hungary";compileSdk=34
defaultConfig{applicationId="com.yuri.hungary";minSdk=26;targetSdk=34;versionCode=8;versionName="5.0"}
buildTypes{release{isMinifyEnabled=false}}
compileOptions{sourceCompatibility=JavaVersion.VERSION_17;targetCompatibility=JavaVersion.VERSION_17}
kotlinOptions{jvmTarget="17"}
buildFeatures{compose=true}}
dependencies{
val bom=platform("androidx.compose:compose-bom:2024.09.00");implementation(bom)
implementation("androidx.activity:activity-compose:1.9.2")
implementation("androidx.compose.material3:material3")
implementation("androidx.compose.material:material-icons-extended")
implementation("androidx.navigation:navigation-compose:2.7.7")
implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.4")
implementation("androidx.room:room-runtime:2.6.1");implementation("androidx.room:room-ktx:2.6.1");ksp("androidx.room:room-compiler:2.6.1")
implementation("com.squareup.retrofit2:retrofit:2.11.0");implementation("com.squareup.retrofit2:converter-gson:2.11.0")
implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")}
