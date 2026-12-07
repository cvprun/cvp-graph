import {FilePlus, FolderOpen} from 'lucide-react';
import {useTranslation} from 'react-i18next';

import CvpLogo from '~/chrome/CvpLogo';
import {
  GitHubIcon,
  ICON_LINK_CLASS,
  LanguageSwitcher,
  ThemeSwitcher,
} from '~/chrome/Switchers';
import {Button} from '~/ui/button';
import {Input} from '~/ui/input';

export const REPOSITORY_URL = 'https://github.com/cvprun/cvp-graph';
export const HOME_URL = 'https://www.cvp.run';

export interface TopBarProps {
  /** 지금 그래프의 이름. 그래프가 없으면 `null` 이다. */
  name: string | null;
  onRename: (name: string) => void;
  onOpen: () => void;
  onNewGraph: () => void;
}

/** 위 띠: CVP 로고(홈페이지) · 앱 이름 · 그래프 이름 · 열기 · 새 그래프 · 언어 · 테마 · 저장소. */
export default function TopBar({name, onRename, onOpen, onNewGraph}: TopBarProps) {
  const {t} = useTranslation();

  return (
    <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <a
        href={HOME_URL}
        target="_blank"
        rel="noreferrer"
        aria-label={t('app.home')}
        className="rounded-sm text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
      >
        <CvpLogo className="h-6 w-auto" />
      </a>
      <h1 className="mr-2 text-sm font-semibold">{t('app.title')}</h1>
      {name !== null && (
        <Input
          aria-label={t('topbar.name')}
          value={name}
          onChange={e => onRename(e.target.value)}
          className="w-56"
          spellCheck={false}
        />
      )}
      <Button variant="outline" size="sm" onClick={onOpen}>
        <FolderOpen />
        {t('topbar.open')}
      </Button>
      <Button variant="outline" size="sm" onClick={onNewGraph}>
        <FilePlus />
        {t('topbar.newGraph')}
      </Button>
      <div className="ml-auto flex items-center gap-2">
        <LanguageSwitcher />
        <ThemeSwitcher />
        <a
          href={REPOSITORY_URL}
          target="_blank"
          rel="noreferrer"
          aria-label={t('app.repository')}
          className={ICON_LINK_CLASS}
        >
          <GitHubIcon className="size-4" />
        </a>
      </div>
    </header>
  );
}
