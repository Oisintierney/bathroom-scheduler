$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

docker compose up -d

if (-not (Test-Path "backend\.env")) {
  Copy-Item "backend\.env.example" "backend\.env"
  Write-Host "Created backend\.env from .env.example"
}

Set-Location "backend"
npm install
npx prisma generate
npm run db:push
npm run dev
