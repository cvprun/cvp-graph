import type {DemoSample} from '~/intake/demo-samples';

/**
 * 견본 그래프(`public/samples/`, 문서 형식 v2). 이 저장소에서 데모로 열어 내보낸 것이다(CC0 1.0). "주석과 정리" 는
 * 자동 정렬 전후를 보도록 손으로 놓은 배치 그대로 두었고, 나머지는 자동 정렬한 뒤 내보냈다.
 */
export const DEMO_SAMPLES: readonly DemoSample[] = [
  {
    id: 'hello',
    file: 'hello.graph.json',
    thumb: 'hello.png',
    nodes: 3,
    bytes: 1_358,
  },
  {
    id: 'loopAndVariables',
    file: 'loop-and-variables.graph.json',
    thumb: 'loop-and-variables.png',
    nodes: 15,
    bytes: 7_729,
  },
  {
    id: 'arrays',
    file: 'arrays.graph.json',
    thumb: 'arrays.png',
    nodes: 13,
    bytes: 6_405,
  },
  {
    id: 'commentsAndLayout',
    file: 'comments-and-layout.graph.json',
    thumb: 'comments-and-layout.png',
    nodes: 16,
    bytes: 7_341,
  },
  {
    id: 'functions',
    file: 'functions.graph.json',
    thumb: 'functions.png',
    nodes: 7,
    bytes: 6_984,
  },
  {
    id: 'httpRequest',
    file: 'http-request.graph.json',
    thumb: 'http-request.png',
    nodes: 10,
    bytes: 5_223,
  },
  {
    id: 'parallel',
    file: 'parallel.graph.json',
    thumb: 'parallel.png',
    nodes: 6,
    bytes: 5_059,
  },
  {
    id: 'debug',
    file: 'debug.graph.json',
    thumb: 'debug.png',
    nodes: 10,
    bytes: 5_213,
  },
];
