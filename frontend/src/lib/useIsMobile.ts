import { useEffect, useState } from 'react';

/** Larghezza sotto la quale il gestionale usa il layout da telefono (barra in basso, elenchi a schede). */
export const MOBILE_QUERY = '(max-width: 760px)';

export function useIsMobile() {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}
