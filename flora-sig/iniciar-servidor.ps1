# FloraSIG — Servidor Local 1-Clique (sem precisar instalar Node ou Python)
# Execute clicando com o botão direito -> "Executar com o PowerShell"
param(
    [int]$Port = 8080
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$MimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'application/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.kml'  = 'application/vnd.google-earth.kml+xml'
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://localhost:$Port/")
try {
    $Listener.Start()
} catch {
    Write-Host "Erro ao iniciar na porta $Port. Tente outra porta: .\iniciar-servidor.ps1 -Port 8085" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  FloraSIG rodando localmente!" -ForegroundColor Green
Write-Host "  App Desktop : http://localhost:$Port/desktop/" -ForegroundColor Cyan
Write-Host "  App Mobile  : http://localhost:$Port/mobile/" -ForegroundColor Cyan
Write-Host "  Pressione Ctrl+C para encerrar." -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ""

Start-Process "http://localhost:$Port/desktop/"

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $RelPath = $Context.Request.Url.AbsolutePath.TrimStart('/')
        if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = 'desktop/index.html' }
        elseif ($RelPath.EndsWith('/')) { $RelPath += 'index.html' }

        $FullPath = Join-Path $Root ($RelPath -replace '/', '\')
        if ((Test-Path $FullPath) -and -not (Get-Item $FullPath).PSIsContainer) {
            $Ext = [System.IO.Path]::GetExtension($FullPath).ToLower()
            $Context.Response.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { 'application/octet-stream' }
            $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
            $Context.Response.ContentLength64 = $Bytes.Length
            $Context.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
        } else {
            $Context.Response.StatusCode = 404
            $Msg = [System.Text.Encoding]::UTF8.GetBytes("404 - Arquivo nao encontrado: $RelPath")
            $Context.Response.OutputStream.Write($Msg, 0, $Msg.Length)
        }
        $Context.Response.Close()
    }
} finally {
    $Listener.Stop()
}
