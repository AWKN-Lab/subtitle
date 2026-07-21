$apiKey = $env:MINIMAX_API_KEY
if ([string]::IsNullOrWhiteSpace($apiKey)) {
    throw '请设置 MINIMAX_API_KEY 环境变量'
}

$body = @{
    model = 'music-2.6'
    prompt = 'Classical baroque, ornate palace, elegant minuet, harpsichord, Versailles royal court'
    is_instrumental = $true
    output_format = 'url'
} | ConvertTo-Json -Compress

$headers = @{ Authorization = "Bearer $apiKey" }

try {
    $response = Invoke-WebRequest `
        -Uri 'https://api.minimaxi.com/v1/music_generation' `
        -Method Post `
        -Headers $headers `
        -Body $body `
        -ContentType 'application/json' `
        -TimeoutSec 120

    Write-Host 'Status:' $response.StatusCode
    Write-Host 'Content:' $response.Content
} catch {
    Write-Host 'Error:' $_.Exception.Message
    throw
}
