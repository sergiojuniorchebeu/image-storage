<!doctype html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>{{ $heading }}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:32px 16px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
                    <tr>
                        <td style="padding:0 4px 16px;font-size:14px;font-weight:600;color:#374151;">
                            {{ $projectName }}
                        </td>
                    </tr>
                    <tr>
                        <td style="background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:32px 28px;">
                            <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;font-weight:650;color:#111827;">{{ $heading }}</h1>
                            @foreach ($lines as $line)
                                <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#374151;">{{ $line }}</p>
                            @endforeach
                            @if ($code)
                                <div style="margin:24px 0 8px;padding:18px 12px;background:#eff4ff;border:1px solid #c7d7fe;border-radius:10px;text-align:center;">
                                    <span style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:#1d4ed8;">{{ $code }}</span>
                                </div>
                            @endif
                            @if ($footnote)
                                <p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#6b7280;">{{ $footnote }}</p>
                            @endif
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:16px 4px 0;font-size:12px;color:#9ca3af;">
                            E-mail automatique envoyé par {{ $projectName }}, merci de ne pas y répondre.
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
