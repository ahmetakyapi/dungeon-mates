import type { ReactNode } from 'react';
import { RecordsFrame } from './RecordsFrame';

/** A page that is not there, or that broke: a dead end of the dungeon, with the way back. */
export function LostRoom({ title, text, art, children }: { title: string; text: string; art: string; children: ReactNode }) {
  return (
    <RecordsFrame>
      <section className="lost">
        <div className="lost-text">
          <h1 className="gu-title">{title}</h1>
          <p>{text}</p>
          <div className="lost-actions">{children}</div>
        </div>
        <div className="lost-fig" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" width={360} height={360} />
        </div>
      </section>
    </RecordsFrame>
  );
}
