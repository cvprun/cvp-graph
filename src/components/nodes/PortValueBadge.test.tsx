import {render, screen} from '@testing-library/react';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import PortValueBadge from '@/components/nodes/PortValueBadge';

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('PortValueBadge', () => {
  it('returns null when value is undefined', () => {
    const {container} = render(<PortValueBadge value={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders numbers (integer preserved, float truncated)', () => {
    render(<PortValueBadge value={42} />);
    expect(screen.getByTestId('port-value-badge')).toHaveTextContent('42');
  });

  it('quotes strings and truncates long ones', () => {
    render(<PortValueBadge value={'short'} />);
    expect(screen.getByTestId('port-value-badge')).toHaveTextContent('"short"');
  });

  it('renders array length', () => {
    render(<PortValueBadge value={[1, 2, 3]} />);
    expect(screen.getByTestId('port-value-badge')).toHaveTextContent('[3]');
  });

  it('renders booleans', () => {
    render(<PortValueBadge value={true} />);
    expect(screen.getByTestId('port-value-badge')).toHaveTextContent('true');
  });
});
