const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

if (process.platform !== 'darwin') return;

const root = path.join(__dirname, '..');
const binary = path.join(root, 'native', 'fetch-calendar-events');
const source = path.join(root, 'native', 'fetch-calendar-events.swift');
const buildScript = path.join(root, 'scripts', 'build-calendar-bridge.sh');

if (fs.existsSync(binary)) {
  const sourceStat = fs.statSync(source);
  const binaryStat = fs.statSync(binary);
  if (binaryStat.mtimeMs >= sourceStat.mtimeMs) return;
}

try {
  execFileSync('bash', [buildScript], { stdio: 'inherit' });
} catch {
  console.warn('[project-manager] Mac カレンダー連携バイナリのビルドに失敗しました。npm run build:calendar-bridge を手動実行してください。');
}
