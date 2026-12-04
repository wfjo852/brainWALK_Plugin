using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace BrainWalk;

// 게스트 결과 화면을 런처 안의 웹 창(WebView2)으로 연다.
// 로그인 페이지(/villages/guests/login)를 열고 guestid 입력칸에 ID를 넣은 뒤 로그인 버튼을 자동으로 누른다.
internal sealed class GuestResultWindow : Form
{
    private static readonly string UserDataFolder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "brainWALK", "WebView2");

    private readonly WebView2 _web = new() { Dock = DockStyle.Fill };
    private readonly Uri _loginUrl;
    private readonly string _guestId;
    private bool _submitted;

    private GuestResultWindow(string serverUrl, string guestId, string displayName, Icon? icon)
    {
        _loginUrl = GuestApi.GuestLoginUrl(serverUrl);
        _guestId = guestId;
        Text = $"brainWALK — {displayName} 결과";
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(1100, 780);
        MinimumSize = new Size(640, 480);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.White;
        Icon = icon;
        Controls.Add(_web);
    }

    // 게스트 결과 화면을 연다. 런처 안 웹 창이 안 되면 클립보드 복사 + 기본 브라우저로 대신 연다.
    // 상태 표시줄에 보여줄 안내 문구를 돌려준다.
    public static async Task<string> OpenAsync(IWin32Window owner, string serverUrl, string guestId, string displayName, Icon? icon)
    {
        try
        {
            if (await TryShowAsync(owner, serverUrl, guestId, displayName, icon))
                return $"{displayName}님 결과 화면을 열었어요.";
            return OpenInBrowser(owner, serverUrl, guestId);
        }
        catch (Exception ex)
        {
            string status = OpenInBrowser(owner, serverUrl, guestId);
            MessageBox.Show(owner, $"런처 안 웹 창을 열지 못해 기본 브라우저로 열었습니다.\n{ex.Message}", "brainWALK",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return status;
        }
    }

    // WebView2 런타임이 없는 PC용 대안: 게스트 ID를 클립보드에 넣고 기본 브라우저로 로그인 페이지를 연다.
    private static string OpenInBrowser(IWin32Window owner, string serverUrl, string guestId)
    {
        var url = GuestApi.GuestLoginUrl(serverUrl);
        string status;
        try
        {
            Clipboard.SetText(guestId);
            status = $"게스트 ID '{guestId}'를 복사했어요. 로그인 칸에 Ctrl+V로 붙여넣으세요.";
        }
        catch (Exception ex)
        {
            status = $"게스트 ID를 복사하지 못했어요({ex.Message}). 직접 입력해주세요: {guestId}";
        }
        try
        {
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            MessageBox.Show(owner, $"브라우저를 열지 못했습니다: {ex.Message}\n{url}", "brainWALK", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        return status;
    }

    // 웹 창을 띄운다. WebView2 런타임이 없는 PC면 false를 돌려준다.
    private static async Task<bool> TryShowAsync(IWin32Window owner, string serverUrl, string guestId, string displayName, Icon? icon)
    {
        var window = new GuestResultWindow(serverUrl, guestId, displayName, icon);
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(null, UserDataFolder);
            await window._web.EnsureCoreWebView2Async(environment);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            window.Dispose();
            return false;
        }
        catch
        {
            window.Dispose();
            throw;
        }

        var core = window._web.CoreWebView2;
        // 앞서 로그인한 게스트의 세션이 남아 있으면 다른 사람 결과가 보이므로 매번 비우고 시작한다.
        core.CookieManager.DeleteAllCookies();
        core.NavigationCompleted += window.OnNavigationCompleted;
        // 결과 페이지의 새 창 링크도 같은 창 안에서 연다.
        core.NewWindowRequested += (_, e) => { e.Handled = true; core.Navigate(e.Uri); };
        core.Navigate(window._loginUrl.AbsoluteUri);
        window.Show(owner);
        return true;
    }

    private async void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        var core = _web.CoreWebView2;
        if (core is null || !e.IsSuccess) return;
        if (!Uri.TryCreate(core.Source, UriKind.Absolute, out var current) ||
            !current.AbsolutePath.TrimEnd('/').EndsWith("/villages/guests/login", StringComparison.OrdinalIgnoreCase))
            return;

        // 로그인이 실패해 로그인 페이지로 돌아오면 ID만 다시 넣고, 버튼은 한 번만 누른다(무한 반복 방지).
        bool submit = !_submitted;
        _submitted = true;
        string script = $$"""
            (() => {
              const field = document.getElementById('guestid');
              if (!field) return 'nofield';
              field.value = {{JsonSerializer.Serialize(_guestId)}};
              field.dispatchEvent(new Event('input', { bubbles: true }));
              field.dispatchEvent(new Event('change', { bubbles: true }));
              if (!{{(submit ? "true" : "false")}}) return 'filled';
              const button = field.form && field.form.querySelector('button[type=submit], input[type=submit]');
              if (button) button.click();
              else if (field.form) field.form.submit();
              return 'submitted';
            })()
            """;
        try
        {
            await core.ExecuteScriptAsync(script);
        }
        catch (Exception)
        {
            // 창이 닫히는 중이면 스크립트 실행이 실패할 수 있다. 무시한다.
        }
    }
}
