using System.Drawing.Drawing2D;

namespace BrainWalk;

// 결과 보기 창의 게스트 목록 표. 런처 테마에 맞춰 머리글·행·배지를 직접 그린다.
internal sealed class GuestListView : ListView
{
    private static readonly Color HeaderFill = Color.FromArgb(240, 245, 234);
    private static readonly Color HeaderLine = Color.FromArgb(214, 226, 204);
    private static readonly Color Divider = Color.FromArgb(234, 239, 228);
    private static readonly Color StripeFill = Color.FromArgb(250, 252, 248);
    private static readonly Color HoverFill = Color.FromArgb(241, 246, 235);
    private static readonly Color SelectedFill = Color.FromArgb(226, 238, 217);
    // 열 너비 비율: 만든 시각, 이름, 생년월일, 심박수, 게스트 ID
    private static readonly float[] Weights = [1.35f, 1.1f, 1f, 1f, 1.1f];

    private readonly Font _headerFont = new("맑은 고딕", 9F, FontStyle.Bold);
    private readonly Font _boldFont = new("맑은 고딕", 10F, FontStyle.Bold);
    private readonly Font _smallFont = new("맑은 고딕", 9F);
    private readonly Font _badgeFont = new("맑은 고딕", 9F, FontStyle.Bold);
    private readonly Font _monoFont = new("Consolas", 9.5F);
    private int _hotIndex = -1;
    private bool _fitting;

    public GuestListView()
    {
        View = View.Details;
        FullRowSelect = true;
        MultiSelect = false;
        HideSelection = false;
        BorderStyle = BorderStyle.None;
        HeaderStyle = ColumnHeaderStyle.Nonclickable;
        OwnerDraw = true;
        DoubleBuffered = true;
        BackColor = Color.White;
        ForeColor = LauncherTheme.Ink;
        Font = new Font("맑은 고딕", 10F);
    }

    private float Dpi => DeviceDpi / 96f;
    private int Px(float value) => (int)Math.Round(value * Dpi);

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        // 상세 보기의 행 높이는 작은 이미지 목록의 높이를 따른다.
        SmallImageList = new ImageList { ImageSize = new Size(1, Px(46)) };
        FitColumns();
    }

    protected override void OnClientSizeChanged(EventArgs e)
    {
        base.OnClientSizeChanged(e);
        FitColumns();
    }

    // 열을 표 너비에 꽉 차게 나눠 오른쪽에 빈 머리글이 남지 않게 한다.
    // 각 열은 머리글(심박수 열은 배지까지)이 말줄임 없이 들어가는 최소 너비를 먼저 받고,
    // 남는 너비를 비율대로 나눠 갖는다.
    private void FitColumns()
    {
        if (Columns.Count != Weights.Length || ClientSize.Width <= 0) return;
        _fitting = true;
        int total = ClientSize.Width - 1;
        var mins = Enumerable.Range(0, Columns.Count).Select(MinColumnWidth).ToArray();
        int spare = Math.Max(0, total - mins.Sum()), used = 0;
        float sum = Weights.Sum();
        for (int i = 0; i < Columns.Count; i++)
        {
            int width = i == Columns.Count - 1
                ? Math.Max(mins[i], total - used)
                : mins[i] + (int)(spare * Weights[i] / sum);
            Columns[i].Width = width;
            used += width;
        }
        _fitting = false;
    }

    // 머리글과 모든 행의 내용(이름 동그라미·배지 포함)이 말줄임 없이 들어가는 너비.
    private int MinColumnWidth(int index)
    {
        int padding = Px(14) * 2 + Px(6);
        int width = Measure(Columns[index].Text, _headerFont);
        foreach (ListViewItem item in Items)
        {
            if (item.SubItems.Count <= index) continue;
            string text = item.SubItems[index].Text;
            int content = index switch
            {
                0 when item.Tag is GuestRecord guest =>
                    Measure(guest.CreatedAt.ToString("yyyy-MM-dd"), Font) + Px(8) + Measure(guest.CreatedAt.ToString("HH:mm"), _smallFont),
                1 => Px(26) + Px(10) + Measure(text, _boldFont),
                3 => Measure(HeartText(text), _badgeFont) + BadgePadding,
                4 => Measure(text, _monoFont) + BadgePadding,
                _ => Measure(text, Font)
            };
            width = Math.Max(width, content);
        }
        return width + padding;
    }

    private int BadgePadding => Px(22);
    private static string HeartText(string text) => "♥  " + text;

    // 말줄임 플래그 없이 재야 실제 글자 너비가 나온다.
    private static int Measure(string text, Font font) =>
        TextRenderer.MeasureText(text, font, Size.Empty, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;

    // 사용자가 열 경계를 끌어 레이아웃을 흐트러뜨리지 않게 막는다.
    protected override void OnColumnWidthChanging(ColumnWidthChangingEventArgs e)
    {
        if (!_fitting)
        {
            e.Cancel = true;
            e.NewWidth = Columns[e.ColumnIndex].Width;
        }
        base.OnColumnWidthChanging(e);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        SetHot(GetItemAt(Px(4), e.Y)?.Index ?? -1);
    }

    protected override void OnMouseLeave(EventArgs e)
    {
        base.OnMouseLeave(e);
        SetHot(-1);
    }

    private void SetHot(int index)
    {
        if (index == _hotIndex) return;
        int old = _hotIndex;
        _hotIndex = index;
        if (old >= 0 && old < Items.Count) Invalidate(Items[old].Bounds);
        if (index >= 0) Invalidate(Items[index].Bounds);
        Cursor = index >= 0 ? Cursors.Hand : Cursors.Default;
    }

    protected override void OnDrawColumnHeader(DrawListViewColumnHeaderEventArgs e)
    {
        var g = e.Graphics;
        using (var fill = new SolidBrush(HeaderFill)) g.FillRectangle(fill, e.Bounds);
        using (var line = new Pen(HeaderLine, Dpi))
            g.DrawLine(line, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Right, e.Bounds.Bottom - 1);
        var text = Rectangle.Inflate(e.Bounds, -Px(14), 0);
        TextRenderer.DrawText(g, e.Header?.Text, _headerFont, text, LauncherTheme.Green,
            Align(e.Header?.TextAlign ?? HorizontalAlignment.Left) | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
    }

    protected override void OnDrawItem(DrawListViewItemEventArgs e) => e.DrawDefault = false;

    protected override void OnDrawSubItem(DrawListViewSubItemEventArgs e)
    {
        if (e.Item is null || e.SubItem is null) return;
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        var row = e.Item.Bounds;
        // 0번 열의 Bounds는 행 전체를 돌려줄 때가 있어 직접 계산한다.
        var cell = e.ColumnIndex == 0 ? new Rectangle(row.Left, row.Top, Columns[0].Width, row.Height) : e.Bounds;

        var state = g.Save();
        g.SetClip(cell);
        using (var background = new SolidBrush(e.ItemIndex % 2 == 1 ? StripeFill : Color.White))
            g.FillRectangle(background, cell);
        if (e.Item.Selected || e.ItemIndex == _hotIndex)
        {
            // 행 전체에 걸친 둥근 강조를 칸마다 잘라 그려서 한 덩어리로 보이게 한다.
            var highlight = new RectangleF(row.Left + Px(2), row.Top + Px(3), row.Width - Px(4), row.Height - Px(6));
            using var path = LauncherTheme.Rounded(highlight, 10 * Dpi);
            using var fill = new SolidBrush(e.Item.Selected ? SelectedFill : HoverFill);
            g.FillPath(fill, path);
            if (e.Item.Selected)
            {
                using var accent = LauncherTheme.Rounded(
                    new RectangleF(highlight.Left, highlight.Top + Px(8), Px(4), highlight.Height - Px(16)), 2 * Dpi);
                using var green = new SolidBrush(LauncherTheme.Green);
                g.FillPath(green, accent);
            }
        }
        else
        {
            using var line = new Pen(Divider, Dpi);
            g.DrawLine(line, cell.Left, cell.Bottom - 1, cell.Right, cell.Bottom - 1);
        }

        var content = Rectangle.Inflate(cell, -Px(14), 0);
        switch (e.ColumnIndex)
        {
            case 0:
                DrawCreatedAt(g, e.Item, content);
                break;
            case 1:
                DrawName(g, e.SubItem.Text, content);
                break;
            case 3:
                DrawBadge(g, HeartText(e.SubItem.Text), content, _badgeFont,
                    Color.FromArgb(253, 235, 233), Color.FromArgb(186, 72, 64));
                break;
            case 4:
                DrawBadge(g, e.SubItem.Text, content, _monoFont,
                    Color.FromArgb(240, 243, 237), LauncherTheme.Muted);
                break;
            default:
                TextRenderer.DrawText(g, e.SubItem.Text, Font, content, LauncherTheme.Ink,
                    TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
                break;
        }
        g.Restore(state);
    }

    // 날짜는 진하게, 시각은 옅게 나눠 그린다.
    private void DrawCreatedAt(Graphics g, ListViewItem item, Rectangle bounds)
    {
        const TextFormatFlags flags = TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis;
        if (item.Tag is not GuestRecord guest)
        {
            TextRenderer.DrawText(g, item.Text, Font, bounds, LauncherTheme.Ink, flags);
            return;
        }
        string date = guest.CreatedAt.ToString("yyyy-MM-dd");
        TextRenderer.DrawText(g, date, Font, bounds, LauncherTheme.Ink, flags);
        int offset = TextRenderer.MeasureText(g, date, Font, bounds.Size, flags).Width + Px(8);
        var rest = new Rectangle(bounds.Left + offset, bounds.Top, Math.Max(0, bounds.Width - offset), bounds.Height);
        TextRenderer.DrawText(g, guest.CreatedAt.ToString("HH:mm"), _smallFont, rest, LauncherTheme.Muted, flags);
    }

    // 이름 앞에 첫 글자 동그라미를 둬서 목록을 훑어보기 쉽게 한다.
    private void DrawName(Graphics g, string name, Rectangle bounds)
    {
        int size = Px(26);
        var circle = new Rectangle(bounds.Left, bounds.Top + (bounds.Height - size) / 2, size, size);
        using (var fill = new SolidBrush(Color.FromArgb(221, 234, 210))) g.FillEllipse(fill, circle);
        string initial = string.IsNullOrEmpty(name) ? "?" : name[..1];
        TextRenderer.DrawText(g, initial, _badgeFont, circle, LauncherTheme.Green,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
        int left = circle.Right + Px(10);
        var text = new Rectangle(left, bounds.Top, Math.Max(0, bounds.Right - left), bounds.Height);
        TextRenderer.DrawText(g, name, _boldFont, text, LauncherTheme.Ink,
            TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
    }

    private void DrawBadge(Graphics g, string text, Rectangle bounds, Font font, Color fill, Color ink)
    {
        const TextFormatFlags flags = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter |
                                      TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis;
        int width = Math.Min(bounds.Width, Measure(text, font) + BadgePadding), height = Px(26);
        var pill = new Rectangle(bounds.Left + (bounds.Width - width) / 2, bounds.Top + (bounds.Height - height) / 2, width, height);
        using (var path = LauncherTheme.Rounded(pill, height / 2f))
        using (var brush = new SolidBrush(fill))
            g.FillPath(brush, path);
        TextRenderer.DrawText(g, text, font, pill, ink, flags);
    }

    private static TextFormatFlags Align(HorizontalAlignment alignment) => alignment switch
    {
        HorizontalAlignment.Center => TextFormatFlags.HorizontalCenter,
        HorizontalAlignment.Right => TextFormatFlags.Right,
        _ => TextFormatFlags.Left
    };

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _headerFont.Dispose();
            _boldFont.Dispose();
            _smallFont.Dispose();
            _badgeFont.Dispose();
            _monoFont.Dispose();
            SmallImageList?.Dispose();
        }
        base.Dispose(disposing);
    }
}
