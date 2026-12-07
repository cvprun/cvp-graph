import {useTranslation} from 'react-i18next';

/** 그래프 편집기의 i18next 네임스페이스. host 가 `graphI18n` 으로 등록한다. */
export const I18N_NS = 'cvpGraph';

/** 그래프 편집기의 문구. 키는 graph.cvp.run 의 `graph.…` 그대로이고 문구는 이 편집기의 `locales/*.json` 에 있다. */
export function useGraphI18n() {
  const {t} = useTranslation(I18N_NS);
  return {t};
}
