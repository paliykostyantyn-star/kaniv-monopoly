import { useMemo, useState } from 'react';
import Menu from './Menu';
import GameScreen from './GameScreen';
import OnlineApp from './OnlineApp';
import type { Controller } from './ctx';
import { codeFromUrl, createRoom, normCode, savedRoom, setUrlCode } from './online';
import { HUMAN, loadSaved, useSession } from './useSession';

export default function App() {
  const s = useSession();
  const [room, setRoom] = useState<string | null>(codeFromUrl);
  const [creator, setCreator] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const saved = useMemo(loadSaved, [s.session === null]);

  const enter = (code: string, created = false) => { setUrlCode(code); setCreator(created); setRoom(code); };

  if (room) return <OnlineApp code={room} creator={creator} onExit={() => { setRoom(null); setUrlCode(null); }} />;

  if (!s.game || !s.session) {
    return (
      <Menu
        saved={saved} onStart={s.start} onResume={s.resume}
        online={{
          busy, error: err, savedRoom: savedRoom(),
          onInvite: async () => {
            setBusy(true); setErr(null);
            try { enter(await createRoom(), true); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
          },
          onJoin: (c) => { const n = normCode(c); if (n.length === 5) enter(n); else setErr('Код складається з 5 символів, наприклад K7M2P'); },
          onContinue: enter,
        }}
      />
    );
  }

  const c: Controller = {
    game: s.game, who: s.who, me: HUMAN, online: false,
    drag: s.session.settings.drag !== false,
    apply: s.apply, getGame: s.getGame,
    secondsLeft: s.secondsLeft, quickLeft: s.quickLeft,
    toast: s.toast, showToast: s.showToast, setPaused: s.setPaused, quit: s.quit,
  };
  return <GameScreen c={c} />;
}
