namespace BrainWalk;

static class Program
{
    // Main을 async로 만들면 [STAThread]가 적용되지 않아 UI가 MTA 스레드에서 돈다.
    // 그러면 클립보드·WebView2 같은 COM 기능이 실패하므로 Main은 동기로 둔다.
    [STAThread]
    static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args.Any(arg => arg.Equals("-console", StringComparison.OrdinalIgnoreCase) ||
                            arg.Equals("--console", StringComparison.OrdinalIgnoreCase)))
            return ConsoleRunner.RunAsync().GetAwaiter().GetResult();

        // UI 스레드에서 처리되지 않은 예외가 보이지 않는 모달 창 뒤에 숨어
        // 앱이 멈춘 것처럼 보이는 상황을 막기 위해 명시적으로 메시지를 띄운다.
        Application.ThreadException += (_, e) =>
            MessageBox.Show($"예상치 못한 오류가 발생했습니다:\n{e.Exception.Message}", "brainWALK", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);

        Application.Run(new LauncherForm());
        return 0;
    }
}
