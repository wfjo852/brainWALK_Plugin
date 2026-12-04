# brainWALK C#

Python 버전의 핵심 기능을 Windows Forms와 .NET 9로 구현한 Windows 앱입니다. LiDAR G4의 시리얼 스캔, 터치 좌표 계산, 마우스 클릭, ANT+ 장비 검색 및 BPM 수신, UDP 전송, JSON 설정 저장을 지원합니다.

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| 최상위 | brainWALK 런처 (이 문서) |
| `minigame/` | Femto Bolt 스켈레톤 에이전트 + 어르신 모션 웹 게임 (`minigame/README.md`, 게임 만들기 규칙은 `minigame/GAME_RULEBOOK.md`) |

- `minigame/`은 원래 별도 저장소(femtobolt-minigame)였고, 기록을 그대로 가지고 합쳤습니다 (`git log -- minigame/`).
- `BrainWalk.csproj`는 `minigame/`을 빌드에서 제외합니다 (`DefaultItemExcludes`). 미니게임은 `build.ps1`이 따로 게시해 런처 옆 `minigame\`에 넣습니다.

## 런처 첫 화면

런처를 열면 게임 선택 화면이 먼저 나옵니다.

- **brainWALK 걷기 게임** (Unity): 기존 화면 그대로입니다. 게스트 아이디 생성·직접 입력, 장치 설정(LiDAR/ANT, 게임 실행 파일 경로), 게임 실행(`-guestid` 전달)을 합니다.
- **미니게임** (Femto): 실행 파일을 고를 필요 없이 런처 옆 `minigame\FemtoSkeletonAgent.exe`를 바로 실행합니다. 실행 전에 확인하는 것:
  - Femto 카메라 USB 연결
  - 폴더 경로에 한글이 없는지 (Body Tracking 제약)
  - Orbbec 카메라 메타데이터 등록: 안 되어 있으면 처음 한 번 관리자 권한으로 등록 (`obsensor_metadata_win10.ps1`)
  - Windows 카메라 권한

선택 카드 아이콘은 `icon/game_unity.png`, `icon/game_minigame.png`입니다. 파일을 바꾸고 다시 빌드하면 교체됩니다. 배포 폴더에 `icon\game_unity.png` 같은 파일을 두면 다시 빌드하지 않아도 그 파일을 먼저 씁니다.

## 빌드 준비

다음 항목이 필요합니다.

- Windows
- .NET 9 SDK (미니게임의 .NET 8 대상도 이 SDK로 빌드됩니다)
- `ant-libs/ANT_Libraries.zip`
- `minigame/orbbec/`에 Orbbec K4A Wrapper `bin` 파일 (`k4a.dll`, `OrbbecSDK.dll`, `depthengine_2_0.dll`, `extensions\` 등). git에는 포함되지 않으며, 개발 PC에서 `minigame/FemtoSetup.exe`를 한 번 실행하면 채워집니다.
- 빌드 PC에 Visual C++ 재배포 패키지(x64). 미니게임 폴더에 DLL을 복사해 넣기 위해 필요합니다.

## 설치 없이 실행되는 배포 폴더

`build.ps1`은 미니게임을 `publish-pc\minigame\`에 다음과 함께 넣습니다. 배포 PC에서는 FemtoSetup.exe를 실행할 필요가 없습니다.

| FemtoSetup.exe가 하던 일 | 배포 폴더에서 |
|---|---|
| .NET 8 SDK 설치 | .NET 실행 환경 포함(self-contained) |
| Visual C++ 재배포 패키지 설치 | `vcruntime140*.dll`, `msvcp140*.dll` 포함 |
| Body Tracking SDK 1.1.2 설치 (1.6GB) | `k4abt.dll`, `onnxruntime.dll`, `directml.dll`, onnx 모델만 포함 |
| Orbbec K4A Wrapper 다운로드 | `minigame/orbbec/` 파일 포함 |
| 메타데이터 레지스트리 등록 | 런처가 처음 실행할 때 확인 후 등록 |
| 빌드, 바탕화면 바로가기 | 필요 없음 (런처에서 실행) |

GPU 모드는 DirectML을 쓰므로 CUDA·TensorRT 파일(약 245MB)은 넣지 않습니다. 미니게임 폴더는 약 360MB입니다.

출력 폴더를 바꾸려면 `build.ps1 -OutputDir <폴더>`를 사용합니다.

## BAT 파일로 빌드

탐색기에서 저장소 루트의 `build.bat`을 더블클릭하거나 터미널에서 실행하세요.

```bat
build.bat
```

BAT 파일은 다음 작업을 자동으로 수행합니다.

1. `icon/Run_icon.png`를 Windows 실행 파일 아이콘으로 변환
2. `ANT_Libraries.zip`에서 PC용 ANT DLL 추출
3. .NET 9 x86 단일 실행 파일 게시
4. 미니게임(Femto)을 `minigame\` 폴더에 게시 (위 "설치 없이 실행되는 배포 폴더" 참고)

빌드 결과:

```text
bin\Release\net9.0-windows\win-x86\publish-pc\brainWALK-run.exe
```

게시 폴더의 `brainWALK-run.exe`, `RUN.bat`, ANT DLL, `lidar_config.json`, `minigame\` 폴더를 함께 사용해야 합니다. 폴더 경로는 영문/숫자만 사용하세요.

## PowerShell로 빌드

BAT 파일 대신 저장소 루트에서 직접 실행할 수도 있습니다.

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

코드 컴파일만 확인하려면 다음 명령을 사용합니다.

```powershell
dotnet build BrainWalk.csproj -c Release
```

첫 실행 후 설정을 저장하면 게시 폴더의 `lidar_config.json`이 수정됩니다. Python 버전의 설정 파일을 덮어쓰지 않습니다.

## 실행

런처(설정/게임 실행)를 열려면:

```powershell
.\brainWALK-run.exe
```

저장된 설정으로 LiDAR 터치와 ANT를 바로 시작하려면:

```powershell
.\brainWALK-run.exe -console
```

빌드 결과 폴더의 `RUN.bat`을 더블클릭해도 같은 콘솔 모드로 실행됩니다.

콘솔 모드는 `Ctrl+C`로 종료합니다.

## 프리뷰 설정

설정 화면의 `표시 방식`에서 다음 모드를 선택할 수 있습니다. 선택값은 `lidar_config.json`에 저장됩니다.

- `터치 위치만 보기`: 터치 영역과 터치·드래그 위치를 표시하고 LiDAR 원시 포인트는 그리지 않습니다.
- `전체 프리뷰`: LiDAR 포인트, 기준 영역, 각도와 터치 위치를 모두 표시합니다.
- `프리뷰 없음`: 스캔 화면 갱신을 중단하여 렌더링 부하를 줄입니다.

`-console`과 `RUN.bat` 실행에서는 설정값과 관계없이 프리뷰 창을 만들지 않습니다.

## 장치

- LiDAR: Python 설정과 같은 COM 포트 및 baud rate를 선택하세요.
- ANT+: 이 버전은 PC SDK의 `ANT_NET.dll` (`ANT_Managed_Library` API)과 `ANT_WrappedLib.dll`을 사용합니다. 제공된 PC SDK 바이너리는 x86입니다. 이 빌드는 x64 Windows에서 x86 호환 모드로 실행됩니다. Windows on ARM에서도 x86 앱 에뮬레이션으로 실행할 수 있지만, ANT USB 드라이버는 ARM64 호환 버전이 필요합니다. `ARM/`과 `x64/`의 `ANT_NET_UWP.dll`은 UWP 전용이므로 이 WinForms 앱에 사용하지 않습니다.
- 심박수는 Python 버전과 같이 `127.0.0.1:5005`에 `{"bpm":숫자}` 형식으로 전송합니다.

GUI와 통신 코드는 C#으로 구현했습니다. 실제 장치 연결과 신호 수신은 해당 장비를 연결한 Windows PC에서 확인해야 합니다.
