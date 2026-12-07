import {lazy, Suspense, useCallback, useRef, useState} from 'react';

import {useTranslation} from 'react-i18next';
import {toast, Toaster} from 'sonner';

import type {GraphDocumentBody} from '@cvprun/graph/engine';

import ConfirmDialog from '~/chrome/ConfirmDialog';
import {downloadJson} from '~/chrome/download';
import DropOverlay from '~/chrome/DropOverlay';
import EmptyState from '~/chrome/EmptyState';
import {useIsDark} from '~/chrome/theme';
import TopBar from '~/chrome/TopBar';
import {useFileDrop} from '~/chrome/useFileDrop';
import {useLeaveGuard} from '~/chrome/useLeaveGuard';
import {fetchSample, type DemoSample} from '~/intake/demo-samples';
import {DEMO_SAMPLES} from '~/intake/samples';
import {
  exportFileName,
  graphStore,
  newGraphDocument,
  useGraphState,
} from '~/store/graph';

// 편집기(xyflow · 노드 · 자동 정렬)와 파일 읽기(문서 스키마)는 처음 쓸 때 읽는다. 빈 화면은 가볍게 뜬다.
const EditorScreen = lazy(() => import('~/EditorScreen'));
const loadIngest = () => import('~/intake/ingest');

/** 파일 고르기 창이 보여 주는 형식. 놓기는 형식을 가리지 않고 받은 뒤 모르는 것을 알린다. */
const GRAPH_FILE_ACCEPT = '.json,application/json';

/** 데모 앱: 그래프 하나를 브라우저 메모리에서 편집하고 실행한다(docs/guides/demo-app.md). */
export default function App() {
  const {t} = useTranslation();
  const {graph, dirty} = useGraphState();
  const isDark = useIsDark();
  const fileInput = useRef<HTMLInputElement>(null);
  /** 내보내지 않은 변경을 버리기 전에 묻는 동안 미뤄 둔 일. */
  const [pending, setPending] = useState<(() => void) | null>(null);

  useLeaveGuard(dirty);

  /** 지금 그래프를 바꾸는 일. 내보내지 않은 변경이 있으면 먼저 묻는다. */
  const replaceGraph = useCallback((action: () => void) => {
    if (graphStore.getState().dirty) {
      setPending(() => action);
    } else {
      action();
    }
  }, []);

  const openFiles = useCallback(
    async (files: File[]) => {
      if (files.length > 1) toast.message(t('intake.onlyFirst'));
      const {isGraphFileName, readGraphFile} = await loadIngest();
      const file = files.find(f => isGraphFileName(f.name)) ?? files[0];
      const result = await readGraphFile(file);
      if (!result.ok) {
        toast.error(
          t('intake.failed', {
            file: result.file,
            reason: t(`intake.reason.${result.reason}`),
          })
        );
        return;
      }
      replaceGraph(() => {
        graphStore.open(result.name, result.document);
        toast.success(t('intake.opened', {name: result.name}));
      });
    },
    [replaceGraph, t]
  );
  const onFiles = useCallback((files: File[]) => void openFiles(files), [openFiles]);
  const {dragging} = useFileDrop(onFiles);

  /** 견본을 받아 놓은 파일처럼 연다. 그래프 이름은 견본의 이름이다. */
  const pickSample = (sample: DemoSample) => {
    const name = t(`demoSamples.sets.${sample.id}.name`);
    return fetchSample(sample, `${name}.graph.json`)
      .then(file => openFiles([file]))
      .catch(() => {
        toast.error(t('demoSamples.failed', {name}));
      });
  };
  const openPicker = () => fileInput.current?.click();
  const newGraph = () =>
    replaceGraph(() => graphStore.open(t('graph.untitled'), newGraphDocument()));
  const onDocumentChange = useCallback(
    (document: GraphDocumentBody) => graphStore.update(document),
    []
  );
  const exportGraph = () => {
    const current = graphStore.getState().graph;
    if (!current) return;
    const file = exportFileName(current.name);
    downloadJson(file, current.document);
    graphStore.markExported();
    toast.success(t('export.done', {file}));
  };

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <TopBar
        name={graph?.name ?? null}
        onRename={name => graphStore.rename(name)}
        onOpen={openPicker}
        onNewGraph={newGraph}
        samples={DEMO_SAMPLES}
        onPickSample={sample => void pickSample(sample)}
      />
      <main className="flex min-h-0 flex-1 flex-col">
        {graph ? (
          <Suspense fallback={null}>
            <EditorScreen
              graph={graph}
              dirty={dirty}
              onDocumentChange={onDocumentChange}
              onExport={exportGraph}
            />
          </Suspense>
        ) : (
          <EmptyState
            onOpen={openPicker}
            onNewGraph={newGraph}
            samples={DEMO_SAMPLES}
            onPickSample={pickSample}
          />
        )}
      </main>
      <input
        ref={fileInput}
        type="file"
        hidden
        data-testid="file-input"
        accept={GRAPH_FILE_ACCEPT}
        onChange={e => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
      {dragging && <DropOverlay />}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={open => {
          if (!open) setPending(null);
        }}
        onConfirm={() => pending?.()}
      />
      <Toaster theme={isDark ? 'dark' : 'light'} position="bottom-right" richColors />
    </div>
  );
}
