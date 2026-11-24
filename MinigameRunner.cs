using System.ComponentModel;
using System.Diagnostics;
using Microsoft.Win32;

namespace BrainWalk;

// Femto 미니게임(minigame/agent, FemtoSkeletonAgent.exe) 실행.
// 배포 폴더에는 build.ps1이 미니게임을 .NET·Body Tracking·Orbbec 파일과 함께 minigame\ 에 넣어 두므로
// FemtoSetup.exe 없이 바로 실행된다. 설치 프로그램이 하던 일 중 PC마다 필요한 것만 여기서 확인한다.
//   - Orbbec UVC 메타데이터 레지스트리 등록 (관리자 권한, 처음 한 번)
//   - Windows 카메라 권한
internal static class MinigameRunner
{
    public const string AgentExeName = "FemtoSkeletonAgent.exe";
    private const string MetadataScriptName = "obsensor_metadata_win10.ps1";

    // 배포 폴더: <런처 폴더>\minigame\FemtoSkeletonAgent.exe
    // 개발 중: 저장소의 minigame\agent 빌드 결과
    public static string? FindAgentExe()
    {
        string packaged = Path.Combine(AppContext.BaseDirectory, "minigame", AgentExeName);
        if (File.Exists(packaged)) return packaged;

        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            string agentBin = Path.Combine(dir.FullName, "minigame", "agent", "bin");
            if (!Directory.Exists(agentBin)) continue;
            return Directory.EnumerateFiles(agentBin, AgentExeName, SearchOption.AllDirectories)
                .OrderByDescending(File.GetLastWriteTimeUtc)
                .FirstOrDefault();
        }
        return null;
    }

    public static string? FindMetadataScript(string agentExe)
    {
        string packaged = Path.Combine(Path.GetDirectoryName(agentExe)!, MetadataScriptName);
        if (File.Exists(packaged)) return packaged;
        for (var dir = new DirectoryInfo(Path.GetDirectoryName(agentExe)!); dir is not null; dir = dir.Parent)
        {
            string source = Path.Combine(dir.FullName, "tools", "setup-src", MetadataScriptName);
            if (File.Exists(source)) return source;
        }
        return null;
    }

    // Body Tracking은 경로에 한글 등 ASCII가 아닌 문자가 있으면 실패한다.
    public static bool HasNonAsciiPath(string path) => path.Any(c => c > 127);

    // Orbbec 카메라 인터페이스마다 "#GLOBAL\Device Parameters"에 MetadataBufferSizeInKB0 값이 있어야
    // 프레임 타임스탬프 등 메타데이터를 받을 수 있다. 카메라가 한 번도 등록되지 않았으면 판단하지 않는다.
    public static bool IsMetadataRegistered(string vendorId)
    {
        const string cameraClass = @"SYSTEM\CurrentControlSet\Control\DeviceClasses\{e5323777-f976-4f5b-9b55-b94699c46e44}";
        try
        {
            using var hklm = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var devices = hklm.OpenSubKey(cameraClass);
            if (devices is null) return true;
            var orbbec = devices.GetSubKeyNames()
                .Where(name => name.Contains($"VID_{vendorId}", StringComparison.OrdinalIgnoreCase))
                .ToList();
            if (orbbec.Count == 0) return true;
            return orbbec.Any(name =>
            {
                using var parameters = devices.OpenSubKey($@"{name}\#GLOBAL\Device Parameters");
                return parameters?.GetValue("MetadataBufferSizeInKB0") is not null;
            });
        }
        catch
        {
            return true; // 읽을 수 없으면 막지 않는다.
        }
    }

    // 관리자 권한으로 Orbbec 메타데이터 등록 스크립트를 실행한다. 사용자가 UAC 창을 취소하면 false.
    public static async Task<bool> RegisterMetadataAsync(string scriptPath)
    {
        try
        {
            using var process = Process.Start(new ProcessStartInfo("powershell.exe",
                $"-NoProfile -ExecutionPolicy Bypass -File \"{scriptPath}\" -op install_all")
            {
                UseShellExecute = true,
                Verb = "runas",
                WindowStyle = ProcessWindowStyle.Hidden
            });
            if (process is null) return false;
            await process.WaitForExitAsync();
            return process.ExitCode == 0;
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 1223) // ERROR_CANCELLED: UAC 취소
        {
            return false;
        }
    }

    // Windows 설정 > 개인정보 > 카메라에서 데스크톱 앱 접근이 꺼져 있으면 Orbbec SDK가 센서를 열지 못한다.
    public static bool IsCameraAccessDenied()
    {
        const string consent = @"SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam";
        static bool Denied(RegistryKey root, string path)
        {
            try
            {
                using var key = root.OpenSubKey(path);
                return string.Equals(key?.GetValue("Value") as string, "Deny", StringComparison.OrdinalIgnoreCase);
            }
            catch { return false; }
        }
        using var hklm = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
        using var hkcu = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64);
        return Denied(hklm, consent) || Denied(hkcu, consent) || Denied(hkcu, consent + @"\NonPackaged");
    }

    public static void OpenCameraPrivacySettings()
    {
        try { Process.Start(new ProcessStartInfo("ms-settings:privacy-webcam") { UseShellExecute = true }); } catch { }
    }

    // 이전에 띄운 미니게임 에이전트가 남아 있으면 포트(5000)와 카메라를 붙잡고 있으므로 먼저 종료한다.
    public static async Task<int> KillRunningAgentsAsync()
    {
        int killed = 0;
        foreach (var process in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(AgentExeName)))
        {
            using (process)
            {
                try
                {
                    if (process.HasExited) continue;
                    process.Kill(entireProcessTree: true);
                    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                    await process.WaitForExitAsync(timeout.Token);
                    killed++;
                }
                catch { /* 이미 종료되었거나 권한이 없음 */ }
            }
        }
        return killed;
    }

    public static Process? Start(string agentExe) =>
        Process.Start(new ProcessStartInfo(agentExe)
        {
            UseShellExecute = true,
            WorkingDirectory = Path.GetDirectoryName(agentExe) ?? ""
        });
}
