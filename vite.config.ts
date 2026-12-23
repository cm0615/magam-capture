import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * 빌드가 끝나면 dist/sw.js 에 앱 셸 파일 목록과 빌드 ID를 써 넣는다.
 * OCR 파일(tesseract/)은 용량이 커서 처음 사용할 때 캐시한다.
 */
function swPrecache(): Plugin {
  let outDir = 'dist';
  return {
    name: 'magam-sw-precache',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir).flatMap((name) => {
          const full = join(dir, name);
          return statSync(full).isDirectory() ? walk(full) : [full];
        });
      const files = walk(outDir)
        .map((f) => relative(outDir, f).split('\\').join('/'))
        .filter((f) => f !== 'sw.js' && !f.startsWith('tesseract/'))
        .sort();
      const hash = createHash('sha1');
      for (const f of files) {
        hash.update(f);
        hash.update(readFileSync(join(outDir, f)));
      }
      const swPath = join(outDir, 'sw.js');
      const sw = readFileSync(swPath, 'utf8')
        .replace(/\/\*__PRECACHE__\*\/\[\]/, JSON.stringify(['./', ...files.filter((f) => f !== 'index.html')]))
        .replace(/'__BUILD_ID__'/, JSON.stringify(hash.digest('hex').slice(0, 10)));
      writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({
  // 상대 경로로 빌드해서 도메인 루트가 아닌 하위 경로(예: GitHub Pages)에도 그대로 올릴 수 있다.
  base: './',
  plugins: [react(), swPrecache()],
  test: {
    include: ['src/**/*.test.ts'],
  },
} as Parameters<typeof defineConfig>[0]);
