/**
 * 작업자 스레드의 공개 진입점(`@cvprun/graph/worker`, docs/guides/custom-nodes.md 의 "작업자 스레드"). 작업자 파일에서
 * `startGraphWorker` 를 한 번 부른다. 주 스레드는 `host.spawnWorker` 로 그 파일을 띄운다. React · DOM 없이 돈다.
 */
export {
  startGraphWorker,
  type GraphWorkerOptions,
  type WorkerPort,
} from '@/runtime/worker';
export {
  isMainToWorker,
  isWorkerToMain,
  WORKER_PROTOCOL_VERSION,
  type MainToWorker,
  type WorkerError,
  type WorkerProgram,
  type WorkerToMain,
} from '@/runtime/worker-protocol';
