import {readFileSync} from 'node:fs';
import {join} from 'node:path';

import type {Page} from '@playwright/test';

/**
 * E2E 준비물 폴더. `two-nodes.graph.json` 은 두 노드가 같은 자리에 겹친 정상 문서(버전 1)이고, `http.graph.json` 은 견본 응답과 바깥 주소를 요청하는 문서, `parallel-map.graph.json` 은 함수를 작업자 스레드로 돌리는 병렬 맵이다. 깨진 JSON 은 형식 검사(Prettier)가
 * 읽지 못하므로 파일로 두지 않고 시험이 내용으로 준다(`dropFiles`).
 */
export const FILES_DIR = join(import.meta.dirname, 'files');

export function fixture(name: string): string {
  return join(FILES_DIR, name);
}

interface DropFile {
  name: string;
  base64: string;
}

/**
 * 파일을 창에 끌어다 놓는다. 페이지 안에서 `DataTransfer` 를 만들어 `dragenter` · `drop` 을 보낸다. 파일은
 * 경로(준비물) 또는 이름과 내용으로 준다.
 */
export async function dropFiles(
  page: Page,
  files: readonly (string | {name: string; content: string})[]
) {
  const payload: DropFile[] = files.map(file =>
    typeof file === 'string'
      ? {
          name: file.split('/').pop() ?? file,
          base64: readFileSync(file).toString('base64'),
        }
      : {name: file.name, base64: Buffer.from(file.content).toString('base64')}
  );
  const data = await page.evaluateHandle((items: DropFile[]) => {
    const transfer = new DataTransfer();
    for (const item of items) {
      const bytes = Uint8Array.from(atob(item.base64), c => c.charCodeAt(0));
      transfer.items.add(new File([bytes], item.name));
    }
    return transfer;
  }, payload);
  await page.dispatchEvent('body', 'dragenter', {dataTransfer: data});
  await page.dispatchEvent('body', 'drop', {dataTransfer: data});
}
