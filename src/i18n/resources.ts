import en from '@/i18n/locales/en.json';
import ko from '@/i18n/locales/ko.json';
import {I18N_NS} from '@/i18n/useGraphI18n';

/** host 가 i18next 에 등록할 그래프 편집기의 문구 묶음(docs/guides/api.md 의 "문구"). */
export const graphI18n = {ns: I18N_NS, resources: {ko, en}} as const;
