# Penny Chart Android 2.9.0 (소스)

주식·코인 차트 앱의 안드로이드용 소스입니다. Java와 JavaScript(WebView)로 만들었습니다. Android 8.0 이상에서 돕니다.

> **오픈소스 · AGPL-3.0.** 범위별 라이선스는 [LICENSING.md](LICENSING.md)에 있습니다.

## 빌드

준비물: JDK 17 이상(Android Studio에 든 것도 됩니다), Android SDK Platform 36

```powershell
# Windows
.\tools\build-android.ps1 -Tasks assembleDebug
```

```bash
# macOS / Linux
export ANDROID_HOME=~/Android/Sdk
./gradlew assembleDebug
```

APK는 Windows에서 `%LOCALAPPDATA%\PennyChartBuild\2.9.0\app\outputs\apk\debug\`에, 그 밖에서는 `build/PennyChartBuild/2.9.0/app/outputs/apk/debug/`에 생깁니다.

배포용(`assembleRelease`)은 자기 서명 키가 있어야 합니다. `storeFile`, `storePassword`, `keyAlias`, `keyPassword`를 적은 파일을 만들고 `PENNY_SIGNING_PROPERTIES` 환경 변수에 그 경로를 넣습니다. 키와 이 파일은 저장소에 올리지 마세요.

직접 묶은 APK는 서명이 달라서 공식 APK 위에 덮어 설치할 수 없습니다. 함께 쓰려면 `-PpennyStandalone=true`를 붙입니다(다른 앱으로 설치됩니다).

## 시험

```bash
node --test tools/*.test.mjs
./gradlew testDebugUnitTest
```

화면 시험은 `tools/test-runtime`에서 `npm ci`를 한 뒤에 돌고, 없으면 건너뜁니다.

## 폴더

| 폴더 | 내용 |
|---|---|
| `app/src/main/java` | 앱 본체(시세·증권사 연결, 저장, 보안, PC 연결) |
| `app/src/main/assets` | 화면 |
| `app/src/main/assets/vendor` | 차트 엔진(OpenAlgo Charts) |
| `tools` | 빌드와 시험 |

## 알아두실 점

- 이동평균, RSI, MACD 같은 기본 지표만 들어 있습니다. PC에서 만든 지표는 PC와 연결하면 옮겨집니다.
- 휴대폰 연결용 중계 서버 주소가 비어 있습니다. 같은 와이파이에서는 그대로 연결되고, 밖에서도 연결하려면 직접 운영하는 서버 주소를 `PENNY_RELAY_URL` 환경 변수에 넣고 빌드합니다. 공식 APK는 이 소스에 공식 중계 주소만 넣어 묶은 것입니다.
- 앱 안 업데이트는 공식 배포 파일을 확인합니다. 직접 묶은 앱에는 서명이 달라 설치되지 않습니다.
- 홈의 종목은 AI와 자동 규칙이 골라 올립니다. AI를 그대로 믿지 마세요.
- API 키는 들어 있지 않습니다. 앱 설정에서 각자 넣습니다.

## 라이선스

- 앱 코드: [AGPL-3.0](LICENSE). 누구나 쓰고, 고치고, 나눌 수 있습니다. 고친 앱을 나눠 주거나 웹 서비스로 운영하면 고친 소스도 AGPL-3.0으로 공개해야 합니다.
- 저작자 표시: 나눠 주거나 고쳐서 운영할 때 저작권 표시와 정보 화면의 "Based on Penny Chart" 한 줄을 남겨야 합니다. 자세한 내용은 [LICENSING.md](LICENSING.md)에 있습니다.
- `app/src/main/assets/pcscript/pine/libraries.mjs`에 담긴 Pine 라이브러리 원본 2개: MPL 2.0
- 차트 엔진(`app/src/main/assets/vendor`, OpenAlgo Charts): Apache 2.0

그 밖의 타사 코드와 라이선스는 `NOTICE`와 `app/src/main/assets/pcscript/pine/THIRD-PARTY.md`에 있습니다.
