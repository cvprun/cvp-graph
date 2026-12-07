import {render} from '@testing-library/react';
import {ReactFlowProvider} from '@xyflow/react';
import type {ReactElement} from 'react';

import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import PortHandle from '@/components/nodes/PortHandle';

function renderWithProvider(ui: ReactElement) {
  return render(<ReactFlowProvider>{ui}</ReactFlowProvider>);
}

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('PortHandle', () => {
  it('renders exec input handle with correct data-port-type', () => {
    const {container} = renderWithProvider(
      <PortHandle port={{id: 'exec', label: '', type: 'exec'}} isInput={true} />
    );
    const handle = container.querySelector('[data-port-type="exec"]');
    expect(handle).toBeInTheDocument();
  });

  it('renders exec output handle with correct data-port-type', () => {
    const {container} = renderWithProvider(
      <PortHandle port={{id: 'exec', label: '', type: 'exec'}} isInput={false} />
    );
    const handle = container.querySelector('[data-port-type="exec"]');
    expect(handle).toBeInTheDocument();
  });

  it('renders float handle with correct data-port-type', () => {
    const {container} = renderWithProvider(
      <PortHandle port={{id: 'a', label: 'A', type: 'float'}} isInput={true} />
    );
    const handle = container.querySelector('[data-port-type="float"]');
    expect(handle).toBeInTheDocument();
  });

  it('renders boolean handle with correct data-port-type', () => {
    const {container} = renderWithProvider(
      <PortHandle
        port={{id: 'result', label: 'Result', type: 'boolean'}}
        isInput={false}
      />
    );
    const handle = container.querySelector('[data-port-type="boolean"]');
    expect(handle).toBeInTheDocument();
  });

  it('renders an SVG icon inside the exec pin', () => {
    const {container} = renderWithProvider(
      <PortHandle port={{id: 'exec', label: '', type: 'exec'}} isInput={true} />
    );
    const handle = container.querySelector('[data-port-type="exec"]') as HTMLElement;
    expect(handle.querySelector('svg')).toBeInTheDocument();
    expect(handle.style.color).toBe('var(--graph-exec-line)');
  });

  it('applies port color via CSS color for float data pin', () => {
    const {container} = renderWithProvider(
      <PortHandle port={{id: 'a', label: 'A', type: 'float'}} isInput={true} />
    );
    const handle = container.querySelector('[data-port-type="float"]') as HTMLElement;
    expect(handle.querySelector('svg')).toBeInTheDocument();
    expect(handle.style.color).toBe('rgb(163, 217, 119)');
  });

  it('applies port color via CSS color for string data pin', () => {
    const {container} = renderWithProvider(
      <PortHandle port={{id: 'msg', label: 'Message', type: 'string'}} isInput={true} />
    );
    const handle = container.querySelector('[data-port-type="string"]') as HTMLElement;
    expect(handle.style.color).toBe('rgb(240, 181, 61)');
  });
});
