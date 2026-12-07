import type {DemoSample} from '~/intake/demo-samples';

/**
 * 견본 그래프(`public/samples/`). 이 저장소에서 데모로 그려 내보낸 것이다(CC0 1.0). "주석과 정리" 는 자동 정렬
 * 전후를 보도록 손으로 놓은 배치 그대로 두었고, 나머지는 자동 정렬한 뒤 내보냈다.
 */
export const DEMO_SAMPLES: readonly DemoSample[] = [
  {
    id: 'hello',
    file: 'hello.graph.json',
    thumb: 'hello.png',
    nodes: 3,
    bytes: 1_049,
  },
  {
    id: 'loopAndVariables',
    file: 'loop-and-variables.graph.json',
    thumb: 'loop-and-variables.png',
    nodes: 15,
    bytes: 6_345,
  },
  {
    id: 'arrays',
    file: 'arrays.graph.json',
    thumb: 'arrays.png',
    nodes: 13,
    bytes: 5_213,
  },
  {
    id: 'commentsAndLayout',
    file: 'comments-and-layout.graph.json',
    thumb: 'comments-and-layout.png',
    nodes: 16,
    bytes: 5_996,
  },
];
