// Pagina «Altro» del telefono: tutte le sezioni che non stanno nella barra in basso.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { navGroups, useCanSee } from '../../components/layout/Sidebar';
import { PERCORSI_BARRA } from '../../components/layout/MobileNav';
import { useAuthStore } from '../../stores/auth.store';
import { addebitivSospesoApi } from '../../lib/addebiti-sospesi.api';
import { mezziApi } from '../../lib/api';
import { Icon } from '../../components/ds';
import './Altro.css';

export default function Altro() {
  const canSee = useCanSee();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [sospesi, setSospesi] = useState(0);
  const [scadenze, setScadenze] = useState<number | null>(null);

  useEffect(() => {
    if (canSee('addebiti-sospesi')) addebitivSospesoApi.list({ stato: 'PENDENTE' }).then(d => setSospesi(d.length)).catch(() => {});
    if (canSee('flotta')) mezziApi.stats().then(s => setScadenze(s.scadenzeImminenti ?? null)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initials = `${user?.nome?.[0] || ''}${user?.cognome?.[0] || ''}`.toUpperCase() || 'U';
  const ruolo = user?.ruolo === 'ADMIN' ? 'Amministratore' : user?.ruolo === 'OPERATORE' ? 'Operatore' : user?.ruolo === 'VIEWER' ? 'Solo lettura' : '';

  return (
    <div className="ds-page alt">
      <h1 className="ds-h1">Altro</h1>
      {canSee('ricerca') && (
        <Link to="/ricerca" className="alt-search"><Icon name="search" size={16} /><span>Cerca ovunque: targa, padroncino, codice…</span></Link>
      )}
      {scadenze !== null && scadenze > 0 && (
        <Link to="/flotta" className="alt-alert"><span className="ds-dot ds-dot-warn">Scadenze mezzi</span><strong>{scadenze} entro 30 giorni</strong><Icon name="chevRight" size={14} /></Link>
      )}
      {navGroups.map(g => {
        const items = g.items.filter(i => canSee(i.key) && !PERCORSI_BARRA.includes(i.path));
        if (!items.length) return null;
        return (
          <section key={g.title || 'main'} className="alt-group">
            <h2>{g.title || 'Operativo'}</h2>
            <div className="alt-grid">
              {items.map(it => (
                <Link key={it.path} to={it.path} className="alt-item">
                  <span aria-hidden="true" className="alt-ico" style={{ background: it.color ?? '#52525B' }}><Icon name={it.icon} size={14} stroke={2.4} /></span>
                  <span className="alt-label">{it.label}</span>
                  {it.path === '/addebiti-sospesi' && sospesi > 0 && <span className="alt-count">{sospesi > 99 ? '99+' : sospesi}</span>}
                </Link>
              ))}
            </div>
          </section>
        );
      })}
      <div className="alt-user">
        <span aria-hidden="true" className="alt-avatar">{initials}</span>
        <span className="alt-user-text">
          <strong>{[user?.nome, user?.cognome].filter(Boolean).join(' ') || 'Utente'}</strong>
          <span>{ruolo}</span>
        </span>
        <button type="button" className="ds-btn" onClick={() => { logout(); navigate('/login', { replace: true }); }}><Icon name="logout" size={15} />Esci</button>
      </div>
    </div>
  );
}
