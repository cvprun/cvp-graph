import {Download} from 'lucide-react';
import {useTranslation} from 'react-i18next';

import {GraphEditor, GraphEditorNext, type GraphDocumentBody} from '@cvprun/graph';

import {useTheme} from '~/chrome/theme';
import {createDemoHost} from '~/host';
import type {OpenGraph} from '~/store/graph';
import {Button} from '~/ui/button';
import {cn} from '~/ui/cn';

/** HTTP 요청 노드가 같은 출처의 견본 응답만 받는 호스트(`demo/host.ts`). */
const DEMO_HOST = createDemoHost(window.location.origin);

/** 패널 크기는 이 탭을 닫아도 기억한다. 저장소를 쓸 수 없으면 기억하지 않는다. */
function layoutStorage(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export interface EditorScreenProps {
  graph: OpenGraph;
  dirty: boolean;
  onDocumentChange: (document: GraphDocumentBody) => void;
  onExport: () => void;
}

/**
 * 편집 화면: 라이브러리의 `GraphEditor` 를 그대로 쓰고, 도구 줄 끝(`toolbarEnd`)에 바뀜 표시와 내보내기 단추를
 * 둔다. 처음 쓸 때 읽는다(`App` 의 `lazy`).
 */
export default function EditorScreen({
  graph,
  dirty,
  onDocumentChange,
  onExport,
}: EditorScreenProps) {
  const {t} = useTranslation();
  const theme = useTheme();
  // 만드는 중인 새 편집기는 `?editor=next` 로 연다(phase 22 에서 지운다).
  if (new URLSearchParams(window.location.search).get('editor') === 'next') {
    return (
      <GraphEditorNext
        graphKey={graph.key}
        initialDocument={graph.document}
        onDocumentChange={onDocumentChange}
      />
    );
  }
  return (
    <GraphEditor
      graphKey={graph.key}
      initialDocument={graph.document}
      onDocumentChange={onDocumentChange}
      host={DEMO_HOST}
      colorMode={theme}
      layoutStorage={layoutStorage()}
      toolbarEnd={
        <>
          <span
            data-testid="dirty-indicator"
            data-dirty={dirty}
            className={cn(
              'flex items-center gap-1.5 text-xs',
              dirty ? 'text-foreground' : 'text-muted-foreground'
            )}
          >
            <span
              aria-hidden
              className={cn(
                'size-1.5 rounded-full',
                dirty ? 'bg-amber-500' : 'bg-muted-foreground/40'
              )}
            />
            {dirty ? t('editor.dirty') : t('editor.clean')}
          </span>
          <Button variant="outline" size="sm" onClick={onExport}>
            <Download />
            {t('editor.export')}
          </Button>
        </>
      }
    />
  );
}
