'use client';

import { runLine, type ActiveRun } from '@/lib/active-run';
import { Button, Icon, Panel, Screen } from './ui';

type ResumeRunPromptProps = {
  run: ActiveRun;
  onResume: () => void;
  onNew: () => void;
};

/**
 * [rejoin] Yeni bir giriş (Tek Oyna, Oda Kur, davet) cihazda yarım kalmış bir sefer bulunca: önce sorulur.
 * Aynı sekmenin yenilemesi ve aynı odanın adresi sormadan döner (GameClient).
 */
export function ResumeRunPrompt({ run, onResume, onNew }: ResumeRunPromptProps) {
  return (
    <Screen>
      <Panel size="lg" tone="ember" className="flex w-full max-w-[520px] flex-col items-center gap-5 p-5 text-center sm:p-8">
        <div className="flex flex-col items-center gap-2.5">
          <Icon name="door" size={34} color="var(--gu-torch)" />
          <h1 className="gu-title gu-title--lg">Yarım Kalan Seferin</h1>
          <p className="gu-lede max-w-[40ch]">
            {run.cp
              ? 'Kahramanın seferde. Dönersen kaldığın yerden, oda kapandıysa bu katın başından seviyen, tılsımların ve altınınla sürer.'
              : 'Kahramanın seferde seni bekliyor. Dönersen kaldığın yerden sürer.'}
          </p>
          <p className="gu-label">{runLine(run, Date.now())}</p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <Button variant="ember" block onClick={onResume}>
            <Icon name="play" size={16} /> Seferine Dön
          </Button>
          <Button variant="stone" block onClick={onNew}>
            Yeni Sefer Başlat
          </Button>
        </div>
      </Panel>
    </Screen>
  );
}
