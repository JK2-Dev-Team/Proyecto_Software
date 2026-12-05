# Ejecuta la prueba de carga o de estrés con Locust contra la API desplegada en la nube.
#
# Uso (desde la carpeta pruebas-carga, en PowerShell):
#   .\ejecutar-pruebas.ps1 -Escenario carga  -Url https://TU-BACKEND.onrender.com
#   .\ejecutar-pruebas.ps1 -Escenario estres -Url https://TU-BACKEND.onrender.com -MaxVus 100
#   .\ejecutar-pruebas.ps1 -Escenario carga  -Url https://TU-BACKEND.onrender.com -Interfaz   # panel web en http://localhost:8089
#
# La contraseña del usuario de carga se pide oculta en pantalla: no queda en el historial ni en archivos.
param(
  [ValidateSet('carga', 'estres')] [string] $Escenario = 'carga',
  [Parameter(Mandatory = $true)] [string] $Url,
  [int] $Vus = 25,
  [int] $MaxVus = 100,
  [int] $EscalonSeg = 60,
  [int] $DuracionSeg = 300,
  [string] $Email = 'carga@labdental.test',
  [switch] $Interfaz
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$Url = $Url.TrimEnd('/') -replace '/api$', ''
if ($Url -match 'TU-BACKEND') {
  throw 'Cambia TU-BACKEND por la URL real de tu servicio en Render (por ejemplo https://lab-dental-api.onrender.com).'
}
if ($Url -match 'localhost|127\.0\.0\.1') {
  Write-Warning 'La sustentación exige la URL pública de la nube. Para el informe usa la URL de Render.'
}

# 1. Entorno de Python con Locust (solo la primera vez)
if (-not (Test-Path '.venv\Scripts\python.exe')) {
  Write-Host 'Creando el entorno de Python e instalando Locust (solo la primera vez)...'
  python -m venv .venv
  & .venv\Scripts\python.exe -m pip install --quiet --upgrade pip
  & .venv\Scripts\python.exe -m pip install --quiet -r requirements.txt
}

# 2. Contraseña del usuario de carga (oculta)
if (-not $env:CARGA_PASSWORD) {
  $segura = Read-Host "Contraseña de $Email" -AsSecureString
  $env:CARGA_PASSWORD = [System.Net.NetworkCredential]::new('', $segura).Password
}
$env:CARGA_EMAIL = $Email
$env:ESCENARIO = $Escenario
$env:VUS_CARGA = "$Vus"
$env:MAX_VUS = "$MaxVus"
$env:ESCALON_SEG = "$EscalonSeg"
$env:DURACION_SEG = "$DuracionSeg"

# 3. Despertar el backend (Render Free se duerme por inactividad; el arranque en frío no debe contar)
Write-Host "Despertando la API en $Url/api/health ..."
$despierta = $false
for ($i = 1; $i -le 12; $i++) {
  try {
    $r = Invoke-RestMethod -Uri "$Url/api/health" -TimeoutSec 20
    if ($r.status -eq 'ok') { $despierta = $true; break }
  } catch { Write-Host "  intento $i/12: aún no responde, espero 10 s..." }
  Start-Sleep -Seconds 10
}
if (-not $despierta) { throw "La API no respondió en $Url/api/health. Revisa la URL o el panel de Render." }
Write-Host 'API despierta.'

# 4. Carpeta de resultados con fecha y hora
$carpeta = Join-Path 'resultados' ("{0}-{1}" -f $Escenario, (Get-Date -Format 'yyyy-MM-dd_HHmm'))
New-Item -ItemType Directory -Force -Path $carpeta | Out-Null
$prefijo = Join-Path $carpeta $Escenario

# 5. Ejecutar Locust
if ($Interfaz) {
  Write-Host 'Abre http://localhost:8089 en el navegador y pulsa Start (la curva de usuarios ya está definida).'
  & .venv\Scripts\locust.exe -f locustfile.py --host $Url --csv $prefijo --csv-full-history --html "$prefijo.html"
} else {
  & .venv\Scripts\locust.exe -f locustfile.py --host $Url --headless --csv $prefijo --csv-full-history --html "$prefijo.html" --only-summary
}
$codigo = $LASTEXITCODE

# 6. Resumen en tabla para las diapositivas
& .venv\Scripts\python.exe resumir_resultados.py $prefijo
Write-Host ''
Write-Host "Reporte HTML: $prefijo.html"
Write-Host "Resumen:      ${prefijo}_resumen.md"
if (Test-Path "$prefijo.html") { Start-Process "$prefijo.html" }
exit $codigo
