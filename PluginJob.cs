using System.Diagnostics;
using System.Runtime.InteropServices;

namespace BrainWalk;

// 런처가 띄운 콘솔 플러그인(LiDAR/ANT)이 런처보다 오래 살아남지 않게 묶어 두는 Windows 작업 개체(Job Object).
// "작업 핸들이 닫히면 안의 프로세스를 모두 종료"(KILL_ON_JOB_CLOSE)로 만들고, 핸들은 런처가 끝날 때까지 쥐고 있는다.
// 런처가 정상 종료·오류·작업 관리자 강제 종료 등 어떻게 끝나든 Windows가 핸들을 닫으므로 플러그인도 함께 종료된다.
// 게임(Unity)·미니게임 에이전트는 여기에 넣지 않는다.
internal static class PluginJob
{
    private const int JobObjectExtendedLimitInformation = 9;
    private const uint JobObjectLimitKillOnJobClose = 0x2000;

    private static readonly object Gate = new();
    private static IntPtr _job;   // 런처가 끝날 때까지 일부러 닫지 않는다 (닫는 순간 안의 프로세스가 종료됨)

    // 프로세스를 작업에 넣는다. 실패하면 false (그때는 런처를 닫을 때 직접 종료하는 것만 남는다).
    public static bool Track(Process process)
    {
        try
        {
            lock (Gate)
            {
                if (_job == IntPtr.Zero) _job = CreateKillOnCloseJob();
                return _job != IntPtr.Zero && AssignProcessToJobObject(_job, process.Handle);
            }
        }
        catch { return false; }
    }

    private static IntPtr CreateKillOnCloseJob()
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return IntPtr.Zero;

        var info = new JobObjectExtendedLimit { Basic = { LimitFlags = JobObjectLimitKillOnJobClose } };
        int size = Marshal.SizeOf<JobObjectExtendedLimit>();
        IntPtr buffer = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(info, buffer, false);
            if (SetInformationJobObject(job, JobObjectExtendedLimitInformation, buffer, (uint)size)) return job;
        }
        finally { Marshal.FreeHGlobal(buffer); }

        CloseHandle(job);
        return IntPtr.Zero;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JobObjectBasicLimit
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounters
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
        public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JobObjectExtendedLimit
    {
        public JobObjectBasicLimit Basic;
        public IoCounters IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string? name);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
}
