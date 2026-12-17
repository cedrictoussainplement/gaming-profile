# Envoie les clips Medal et les captures Steam vers la galerie du site (/galerie).
# (Enregistré en UTF-8 avec BOM : sans lui, Windows PowerShell 5.1 abîme les accents.)
#
# - Vidéos : réencodées en 720p 60 i/s (H.264, environ 2,2 Mbit/s) pour rester sous 100 Mo par envoi,
#   avec une miniature jpg prise à 2 s. Son du jeu seulement (ni Discord ni micro).
# - Images : envoyées telles quelles.
# - Déjà en ligne : sautées (comparaison avec GET /api/media). On peut donc relancer le script
#   après de nouveaux clips, seuls les nouveaux partent.
#
# Exemple :
#   powershell -ExecutionPolicy Bypass -File envoyer-galerie.ps1 -Clips "D:\A    CLIP" -DryRun
#
# La clé INGEST_KEY est lue dans la config de l'extension Playnite ProfilGamer (jamais affichée).

param(
  [string]$Site = "https://gaming-profile.cedric-toussaint8.workers.dev",
  [string]$Clips = "",
  [string]$Steam = "C:\Program Files (x86)\Steam\userdata",
  [string]$KeyConfig = "$env:APPDATA\Playnite\Extensions\ProfilGamer\config.json",
  [string]$Work = "$env:TEMP\galerie-envoi",
  [int]$Bitrate = 2200,
  # Sous-dossiers Medal envoyés : Edits = les extraits coupés à la main. Clips = les enregistrements bruts (non triés).
  [string[]]$Folders = @("Edits"),
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$MaxBytes = 95MB

# Noms des jeux : dossiers Medal sans espaces et AppID Steam.
$medalNames = @{
  "RobRun" = "Rob Run"; "DirtTown" = "Dirt Town"; "GrandTheftAutoIV" = "Grand Theft Auto IV"
  "EscapeFromTarkov" = "Escape from Tarkov"; "DeltaForce" = "Delta Force"
}
$steamNames = @{
  "730" = "Counter-Strike 2"; "8500" = "EVE Online"; "588430" = "Fallout Shelter"
  "1546970" = "GTA III – The Definitive Edition"; "4262460" = "Rob Run"; "5275590" = "Dirt Town"
  "2807960" = "Battlefield 6"; "2507950" = "Delta Force"
}

function Slug([string]$s) {
  $n = $s.Normalize([Text.NormalizationForm]::FormD) -replace '\p{Mn}', ''
  ($n.ToLower() -replace '[^a-z0-9]+', '-').Trim('-')
}

function SafeName([string]$s) { ($s -replace '[^A-Za-z0-9._-]+', '-').Trim('-') }

# MedalTVRobRun20261130202125754 -> 2026-11-30T20:21:25 ; 20261130202125_1.jpg (Steam) idem.
function DateFromName([string]$name) {
  if ($name -match '(20\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})') {
    return "$($Matches[1])-$($Matches[2])-$($Matches[3])T$($Matches[4]):$($Matches[5]):$($Matches[6])"
  }
  return $null
}

function SteamName([string]$appId) {
  if ($steamNames.ContainsKey($appId)) { return $steamNames[$appId] }
  try {
    $r = Invoke-RestMethod "https://store.steampowered.com/api/appdetails?appids=$appId&l=french"
    $name = $r.$appId.data.name
    if ($name) { $steamNames[$appId] = $name; return $name }
  } catch {}
  return "Jeu Steam $appId"
}

# --- Liste des fichiers à envoyer ---------------------------------------------------------------
$items = @()

if ($Clips -and (Test-Path -LiteralPath $Clips)) {
  foreach ($sub in $Folders) {
    $dir = Join-Path $Clips $sub
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    foreach ($f in Get-ChildItem -LiteralPath $dir -Recurse -File -Filter *.mp4) {
      if ($f.BaseName -notmatch '^MedalTV([A-Za-z0-9]+?)(20\d{15})') { continue }
      $game = if ($medalNames.ContainsKey($Matches[1])) { $medalNames[$Matches[1]] } else { $Matches[1] }
      $base = SafeName $f.BaseName
      $items += [pscustomobject]@{
        Path = $f.FullName; Kind = "video"; Game = $game; TakenAt = DateFromName $f.BaseName
        Key = "clips/$(Slug $game)/$base.mp4"; Poster = "posters/$(Slug $game)/$base.jpg"
        Source = "medal/$sub/$($f.Name)"
      }
    }
  }
  $shots = Join-Path $Clips "Screenshots"
  if (Test-Path -LiteralPath $shots) {
    foreach ($f in Get-ChildItem -LiteralPath $shots -Recurse -File | Where-Object { $_.Extension -match '^\.(png|jpe?g)$' }) {
      $game = if ($f.BaseName -match '^MedalTV([A-Za-z0-9]+?)20\d{15}' -and $medalNames.ContainsKey($Matches[1])) { $medalNames[$Matches[1]] } else { $f.Directory.Name }
      $items += [pscustomobject]@{
        Path = $f.FullName; Kind = "image"; Game = $game; TakenAt = DateFromName $f.BaseName
        Key = "captures/$(Slug $game)/$(SafeName $f.Name)"; Poster = $null; Source = "medal/Screenshots/$($f.Name)"
      }
    }
  }
}

if ($Steam -and (Test-Path -LiteralPath $Steam)) {
  foreach ($dir in Get-ChildItem -LiteralPath $Steam -Directory) {
    $remote = Join-Path $dir.FullName "760\remote"
    if (-not (Test-Path -LiteralPath $remote)) { continue }
    foreach ($app in Get-ChildItem -LiteralPath $remote -Directory) {
      $shotDir = Join-Path $app.FullName "screenshots"
      if (-not (Test-Path -LiteralPath $shotDir)) { continue }
      $files = Get-ChildItem -LiteralPath $shotDir -File -Filter *.jpg
      if (-not $files) { continue }
      $game = SteamName $app.Name
      foreach ($f in $files) {
        $items += [pscustomobject]@{
          Path = $f.FullName; Kind = "image"; Game = $game; TakenAt = DateFromName $f.BaseName
          Key = "captures/$(Slug $game)/steam-$($app.Name)-$(SafeName $f.Name)"; Poster = $null; Source = "steam/$($app.Name)/$($f.Name)"
        }
      }
    }
  }
}

# --- Ce qui est déjà en ligne -------------------------------------------------------------------
$online = @{}
try {
  foreach ($m in (Invoke-RestMethod "$Site/api/media").items) { $online[$m.key] = $true }
} catch { Write-Warning "Impossible de lire $Site/api/media : $($_.Exception.Message)" }

$todo = @($items | Where-Object { -not $online.ContainsKey($_.Key) })
$videos = @($todo | Where-Object Kind -eq "video").Count
Write-Host "$($items.Count) fichiers trouvés, $($items.Count - $todo.Count) déjà en ligne, $($todo.Count) à envoyer ($videos vidéos)."
if ($DryRun) {
  $todo | Group-Object Game, Kind | Sort-Object Count -Descending | ForEach-Object { Write-Host ("  {0,4}  {1}" -f $_.Count, $_.Name) }
  return
}
if (-not $todo.Count) { return }

$key = (Get-Content -LiteralPath $KeyConfig -Raw | ConvertFrom-Json).key
if (-not $key) { throw "INGEST_KEY introuvable dans $KeyConfig" }
$auth = "authorization: Bearer $($key.Trim())"
New-Item -ItemType Directory -Force -Path $Work | Out-Null

function Put([string]$file, [string]$k, [string]$type) {
  $out = & curl.exe -sS --fail-with-body -X PUT -H $auth -H "content-type: $type" --data-binary "@$file" "$Site/api/media/file?key=$([uri]::EscapeDataString($k))"
  if ($LASTEXITCODE -ne 0) { throw "Envoi de $k refusé : $out" }
}

# Medal enregistre plusieurs pistes audio (All Audio, le jeu, MedalEncoder, Discord, steam, Microphone).
# On ne garde que le son du jeu : jamais Discord ni le micro (la voix des amis n'a rien à faire en ligne).
$voiceTracks = '^(all audio|medalencoder|discord(\.exe)?|steam(\.exe)?|microphone|micro.*|mic)$'
function GameAudio([string]$src) {
  $tracks = @((& ffprobe -v error -select_streams a -show_entries stream_tags -of json $src | ConvertFrom-Json).streams)
  if ($tracks.Count -le 1) { return "0:a:0?" }
  for ($i = 0; $i -lt $tracks.Count; $i++) {
    # Medal met le nom de la piste dans le tag « name », pas « title ».
    $title = "$($tracks[$i].tags.title)".Trim()
    if (-not $title) { $title = "$($tracks[$i].tags.name)".Trim() }
    if ($title -and $title -notmatch $voiceTracks) { return "0:a:$i" }
  }
  return $null # aucune piste « jeu » reconnue : clip muet plutôt que des voix
}

function Encode([string]$src, [string]$dst, [int]$kbps) {
  $audio = GameAudio $src
  $map = if ($audio) { @("-map", $audio, "-c:a", "aac", "-b:a", "128k") } else { @("-an") }
  & ffmpeg -hide_banner -loglevel error -y -i $src -map 0:v:0 @map -vf "scale=-2:720,fps=60" `
    -c:v libx264 -preset medium -profile:v high -pix_fmt yuv420p -b:v "$($kbps)k" -maxrate "$([int]($kbps * 1.3))k" -bufsize "$($kbps * 2)k" `
    -movflags +faststart $dst
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg a échoué sur $src" }
}

$n = 0
foreach ($it in $todo) {
  $n++
  Write-Host "[$n/$($todo.Count)] $($it.Game) · $(Split-Path $it.Path -Leaf)"
  try {
    $meta = @{ key = $it.Key; kind = $it.Kind; game = $it.Game; takenAt = $it.TakenAt; source = $it.Source }
    $probe = & ffprobe -v error -select_streams v:0 -show_entries stream=width,height:format=duration -of json $it.Path | ConvertFrom-Json
    if ($it.Kind -eq "video") {
      $tmp = Join-Path $Work "clip.mp4"
      $poster = Join-Path $Work "poster.jpg"
      $kbps = $Bitrate
      Encode $it.Path $tmp $kbps
      # Trop gros pour un envoi : on recommence moins fort, jusqu'à passer sous la limite.
      while ((Get-Item $tmp).Length -gt $MaxBytes -and $kbps -gt 800) {
        $kbps = [int]($kbps * 0.7)
        Encode $it.Path $tmp $kbps
      }
      $duration = [double]$probe.format.duration
      $at = [math]::Min(2, [math]::Max(0, $duration / 2))
      & ffmpeg -hide_banner -loglevel error -y -ss $at -i $tmp -frames:v 1 -vf "scale=640:-2" -q:v 4 $poster
      Put $tmp $it.Key "video/mp4"
      Put $poster $it.Poster "image/jpeg"
      $meta.poster = $it.Poster
      $meta.duration = [math]::Round($duration, 1)
      $meta.width = 1280; $meta.height = 720
    } else {
      $type = if ($it.Path -match '\.png$') { "image/png" } else { "image/jpeg" }
      Put $it.Path $it.Key $type
      if ($probe.streams) { $meta.width = $probe.streams[0].width; $meta.height = $probe.streams[0].height }
    }
    $body = Join-Path $Work "meta.json"
    [IO.File]::WriteAllText($body, (ConvertTo-Json @($meta) -Compress), (New-Object Text.UTF8Encoding $false))
    $res = & curl.exe -sS --fail-with-body -X POST -H $auth -H "content-type: application/json" --data-binary "@$body" "$Site/api/media"
    if ($LASTEXITCODE -ne 0) { throw "Fiche refusée : $res" }
    $r = $res | ConvertFrom-Json
    if ($r.errors.Count) { throw "Fiche refusée : $($r.errors[0].error)" }
  } catch {
    Write-Warning "  échec : $($_.Exception.Message)"
  }
}
Remove-Item -Recurse -Force $Work -ErrorAction SilentlyContinue
Write-Host "Terminé. Galerie : $Site/galerie"
