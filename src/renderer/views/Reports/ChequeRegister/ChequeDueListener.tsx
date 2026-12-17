import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from '@/renderer/shad/ui/use-toast';
import { getUnreadDueChequeIds, markDueChequesRead } from './dueReminderStore';

const showWebNotification = (count: number): void => {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission === 'denied') return;
  const show = () => {
    try {
      const n = new Notification('Cheques due', {
        body: `${count} cheque(s) due or overdue`,
      });
      void n;
    } catch {
      // ignore permission / unsupported errors
    }
  };
  if (Notification.permission === 'granted') {
    show();
    return;
  }
  Notification.requestPermission().then((perm) => {
    if (perm === 'granted') show();
  });
};

const ChequeDueListener = () => {
  const navigate = useNavigate();
  const ranRef = useRef(false);

  const run = useCallback(async () => {
    if (typeof window.electron?.listDueCheques !== 'function') return;
    try {
      const due = await window.electron.listDueCheques();
      const ids = (due ?? [])
        .map((c) => c.id)
        .filter((id): id is number => typeof id === 'number');
      const unread = getUnreadDueChequeIds(ids);
      if (unread.length === 0) return;

      const goRegister = () => navigate('/reports/cheque-register?filter=due');
      const markRead = () => markDueChequesRead(unread);

      toast({
        title: `${unread.length} cheque(s) due`,
        description: (
          <span className="flex flex-col gap-2">
            <span>Expected clearance is today or earlier.</span>
            <span className="flex gap-2">
              <button
                type="button"
                className="underline font-medium"
                onClick={goRegister}
              >
                View
              </button>
              <button
                type="button"
                className="underline font-medium"
                onClick={markRead}
              >
                Mark as read
              </button>
            </span>
          </span>
        ),
        duration: 60_000,
      });

      if (typeof window.electron.showChequeDueNotification === 'function') {
        await window.electron.showChequeDueNotification(unread.length);
      } else {
        showWebNotification(unread.length);
      }
    } catch (err) {
      console.error('cheque due reminder failed', err);
    }
  }, [navigate]);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    run();
  }, [run]);

  useEffect(() => {
    const openDue = () => navigate('/reports/cheque-register?filter=due');
    if (!window.electron?.ipcRenderer?.on) return undefined;
    return window.electron.ipcRenderer.on('cheque-open-due-register', openDue);
  }, [navigate]);

  return null;
};

export default ChequeDueListener;
