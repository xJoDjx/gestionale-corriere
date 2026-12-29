// Barra di navigazione in basso, solo su telefono (vedi styles/mobile.css).
import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { addebitivSospesoApi } from '../../lib/addebiti-sospesi.api';
import { useIsMobile } from '../../lib/useIsMobile';
import { Icon } from '../ds';
import type { IconName } from '../ds';
import { useCanSee } from './Sidebar';

const VOCI: { path: string; label: string; icon: IconName; key: string }[] = [
  { path: '/', label: 'Panoramica', icon: 'oggi', key: 'dashboard' },
  { path: '/padroncini', label: 'Padroncini', icon: 'pad', key: 'padroncini' },
  { path: '/conteggi', label: 'Conteggi', icon: 'cont', key: 'conteggi' },
  { path: '/flotta', label: 'Flotta', icon: 'mezzi', key: 'flotta' },
];
/** Percorsi raggiunti dalla barra: tutto il resto accende «Altro». */
export const PERCORSI_BARRA = VOCI.map(v => v.path);

export default function MobileNav() {
  const canSee = useCanSee();
  const { pathname } = useLocation();
  const mobile = useIsMobile();
  const [avvisi, setAvvisi] = useState(0);
  // pallino su «Altro» quando ci sono sospesi pendenti (come il numero nel menu laterale)
  useEffect(() => {
    if (!mobile || !canSee('addebiti-sospesi')) return;
    addebitivSospesoApi.list({ stato: 'PENDENTE' }).then(d => setAvvisi(d.length)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobile, pathname]);
  const voci = VOCI.filter(v => canSee(v.key));
  const base = '/' + (pathname.split('/')[1] ?? '');
  const altroAttivo = !voci.some(v => v.path === base);

  return (
    <nav aria-label="Sezioni principali" className="mnav">
      {voci.map(v => (
        <NavLink key={v.path} to={v.path} end={v.path === '/'} className={({ isActive }) => `mnav-item${isActive ? ' is-active' : ''}`}>
          <Icon name={v.icon} size={22} />
          <span>{v.label}</span>
        </NavLink>
      ))}
      <NavLink to="/altro" className={`mnav-item${altroAttivo ? ' is-active' : ''}`} aria-current={altroAttivo ? 'page' : undefined}>
        <span className="mnav-ico">
          <Icon name="menu" size={22} />
          {avvisi > 0 && <span className="mnav-dot" aria-label={`${avvisi} da vedere`} />}
        </span>
        <span>Altro</span>
      </NavLink>
    </nav>
  );
}
