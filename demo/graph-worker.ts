import {baseNodes} from '@cvprun/graph/engine';
import {startGraphWorker} from '@cvprun/graph/worker';

/** 병렬 맵(스레드)이 함수를 돌리는 작업자(`demo/host.ts` 의 `spawnWorker`). 같은 출처의 파일로 뜬다(CSP `worker-src 'self'`). */
startGraphWorker({nodes: baseNodes});
