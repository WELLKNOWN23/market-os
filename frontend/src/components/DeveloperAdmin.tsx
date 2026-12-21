
import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  Users,
  X,
} from 'lucide-react';
import './DeveloperAdmin.css';

const API_URL = ((import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, ''));

const STATUS_LABEL = {
  AVAILABLE: 'Unused',
  USED: 'Redeemed',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
} as const;

type AdminUser = {
  fullName: string;
  email: string;
};

type InvitationKey = {
  id: string;
  label: string | null;
  expiresAt: string | null;
  redeemedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  status: 'AVAILABLE' | 'REVOKED' | 'USED' | 'EXPIRED';
  redeemedBy: {
    fullName: string;
    email: string;
  } | null;
};

type Props = {
  user: AdminUser;
  onLogout: () => void;
};

function DeveloperAdmin({ user, onLogout }: Props) {
  const [keys, setKeys] = useState<InvitationKey[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [label, setLabel] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('30');

  const [generated, setGenerated] = useState<{
    id: string;
    key: string;
    label: string | null;
    expiresAt: string | null;
  } | null>(null);

  // Plaintext keys generated in this browser session only (never persisted).
  const [sessionKeys, setSessionKeys] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState('');

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('ALL');

  const loadKeys = useCallback(async () => {
    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/admin/keys`, {
        credentials: 'include',
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Unable to load invitation keys.');
      }

      setKeys(result.keys || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load invitation keys.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  function createKey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void requestKey();
  }

  async function requestKey() {
    setIsCreating(true);
    setError('');
    setMessage('');
    setGenerated(null);

    try {
      const response = await fetch(`${API_URL}/admin/keys`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: label.trim() || undefined,
          // null = never expires; the server defaults to 30 days if omitted
          expiresInDays: expiresInDays ? Number(expiresInDays) : null,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Unable to create invitation key.');
      }

      const created = result.invitation;

      setGenerated({
        id: created.id,
        key: created.key,
        label: created.label,
        expiresAt: created.expiresAt,
      });

      setSessionKeys(prev => ({
        ...prev,
        [created.id]: created.key,
      }));

      setMessage('');
      setLabel('');

      await loadKeys();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to create invitation key.'
      );
    } finally {
      setIsCreating(false);
    }
  }

  async function copyText(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 2000);
    } catch {
      setError(
        'Unable to copy automatically. Select the key and copy it manually.'
      );
    }
  }

  async function revokeKey(id: string) {
    const confirmed = window.confirm(
      'Revoke this invitation key? It will no longer be usable.'
    );

    if (!confirmed) return;

    setError('');
    setMessage('');

    try {
      const response = await fetch(`${API_URL}/admin/keys/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Unable to revoke this key.');
      }

      setMessage(result.message || 'Invitation key revoked.');
      await loadKeys();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to revoke this key.'
      );
    }
  }

  const available = keys.filter(key => key.status === 'AVAILABLE').length;
  const used = keys.filter(key => key.status === 'USED').length;
  const revoked = keys.filter(key => key.status === 'REVOKED').length;
  const expired = keys.filter(key => key.status === 'EXPIRED').length;

  const filteredKeys = keys.filter(key =>
    filter === 'ALL' ? true : key.status === filter
  );

  function formatDate(value: string | null) {
    if (!value) return 'No expiry';

    return new Date(value).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <div className="admin-brand-icon">M</div>
          <div>
            <strong>market<span>OS</span></strong>
            <small>PLATFORM CONTROL</small>
          </div>
        </div>

        <div className="admin-sidebar-label">ADMINISTRATION</div>

        <div className="admin-side-link active">
          <ShieldCheck size={18} />
          <span>Overview</span>
        </div>

        <div className="admin-side-link">
          <KeyRound size={18} />
          <span>Invitation keys</span>
        </div>

        <div className="admin-sidebar-bottom">
          <div className="admin-identity">
            <div className="admin-avatar">
              {user.fullName.slice(0, 1).toUpperCase()}
            </div>

            <div className="admin-identity-info">
              <strong>{user.fullName}</strong>
              <small>Developer Admin</small>
            </div>
          </div>

          <button className="admin-logout" onClick={onLogout}>
            <LogOut size={17} />
            Sign out
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <span className="admin-breadcrumb">MARKET OS / ADMIN</span>
            <h2>Platform control</h2>
          </div>

          <div className="admin-top-actions">
            <span className="admin-secure">
              <ShieldCheck size={15} /> Secure session
            </span>

            <button className="admin-top-logout" onClick={onLogout}>
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </header>

        <div className="admin-content">
          <section className="admin-welcome">
            <div>
              <span className="admin-eyebrow">DEVELOPER CONTROL CENTRE</span>
              <h1>Welcome back, {user.fullName.split(' ')[0]}.</h1>
              <p>
                Manage platform access and control who can create a Market OS
                account.
              </p>
            </div>

            <div className="admin-welcome-icon">
              <ShieldCheck size={30} />
            </div>
          </section>

          {error && (
            <div className="admin-alert error">
              <AlertCircle size={17} />
              {error}

              <button onClick={() => setError('')} aria-label="Dismiss error">
                <X size={16} />
              </button>
            </div>
          )}

          {message && (
            <div className="admin-alert success">
              <CheckCircle2 size={17} />
              {message}

              <button
                onClick={() => setMessage('')}
                aria-label="Dismiss message"
              >
                <X size={16} />
              </button>
            </div>
          )}

          <section className="admin-stats">
            <div className="admin-stat-card">
              <div className="admin-stat-icon green">
                <KeyRound size={19} />
              </div>
              <span>Total keys</span>
              <strong>{keys.length}</strong>
              <small>All invitation keys created</small>
            </div>

            <div className="admin-stat-card">
              <div className="admin-stat-icon blue">
                <CheckCircle2 size={19} />
              </div>
              <span>Available</span>
              <strong>{available}</strong>
              <small>Ready for account registration</small>
            </div>

            <div className="admin-stat-card">
              <div className="admin-stat-icon purple">
                <Users size={19} />
              </div>
              <span>Used</span>
              <strong>{used}</strong>
              <small>Successfully redeemed keys</small>
            </div>

            <div className="admin-stat-card">
              <div className="admin-stat-icon orange">
                <Activity size={19} />
              </div>
              <span>Unavailable</span>
              <strong>{revoked + expired}</strong>
              <small>Revoked or expired keys</small>
            </div>
          </section>

          <section className="admin-workspace-grid">
            <div className="admin-panel admin-create-panel">
              <div className="admin-panel-heading">
                <div>
                  <span className="admin-eyebrow">ACCESS MANAGEMENT</span>
                  <h3>Create invitation key</h3>
                  <p>Generate a unique key for one new account.</p>
                </div>

                <div className="admin-panel-icon">
                  <Plus size={19} />
                </div>
              </div>

              <form onSubmit={createKey} className="admin-key-form">
                <label>
                  Key label <span>(optional)</span>
                  <input
                    value={label}
                    onChange={event => setLabel(event.target.value)}
                    placeholder="e.g. First business account"
                    maxLength={80}
                  />
                </label>

                <label>
                  Key expiration
                  <select
                    value={expiresInDays}
                    onChange={event => setExpiresInDays(event.target.value)}
                  >
                    <option value="7">7 days</option>
                    <option value="30">30 days</option>
                    <option value="90">90 days</option>
                    <option value="180">180 days</option>
                    <option value="365">1 year</option>
                    <option value="">Never expires</option>
                  </select>
                </label>

                <button
                  type="submit"
                  className="admin-create-button"
                  disabled={isCreating}
                >
                  {isCreating ? (
                    <>
                      <RefreshCw size={17} className="admin-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Plus size={17} />
                      Generate invitation key
                    </>
                  )}
                </button>
              </form>

              <p className="admin-key-note">
                Only a hash of each key is stored. Keys generated in this
                session stay copyable in the table below until you leave or
                refresh this page.
              </p>
            </div>

            <div className="admin-panel admin-security-panel">
              <div className="admin-panel-heading">
                <div>
                  <span className="admin-eyebrow">PLATFORM SECURITY</span>
                  <h3>Access rules</h3>
                  <p>How account registration is protected.</p>
                </div>

                <div className="admin-panel-icon">
                  <ShieldCheck size={19} />
                </div>
              </div>

              <div className="admin-security-item">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Invitation required</strong>
                  <span>Registration requires a valid key.</span>
                </div>
              </div>

              <div className="admin-security-item">
                <CheckCircle2 size={18} />
                <div>
                  <strong>One account per key</strong>
                  <span>Each key can only be redeemed once.</span>
                </div>
              </div>

              <div className="admin-security-item">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Protected admin routes</strong>
                  <span>
                    Only Developer Admin accounts can manage keys.
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="admin-panel admin-keys-panel">
            <div className="admin-panel-heading admin-keys-heading">
              <div>
                <span className="admin-eyebrow">REGISTRATION CONTROL</span>
                <h3>Invitation key history</h3>
                <p>
                  Review keys, their current status and who redeemed them.
                </p>
              </div>

              <button
                className="admin-refresh-button"
                onClick={loadKeys}
                disabled={isLoading}
              >
                <RefreshCw
                  size={16}
                  className={isLoading ? 'admin-spin' : ''}
                />
                Refresh
              </button>
            </div>

            <div className="admin-key-filters">
              {['ALL', 'AVAILABLE', 'USED', 'REVOKED', 'EXPIRED'].map(
                status => (
                  <button
                    key={status}
                    className={filter === status ? 'selected' : ''}
                    onClick={() => setFilter(status)}
                  >
                    {status === 'ALL'
                      ? `All (${keys.length})`
                      : status === 'AVAILABLE'
                        ? `Unused (${available})`
                        : status === 'USED'
                          ? `Redeemed (${used})`
                          : status === 'REVOKED'
                            ? `Revoked (${revoked})`
                            : `Expired (${expired})`}
                  </button>
                )
              )}
            </div>

            {isLoading ? (
              <div className="admin-empty-state">
                <RefreshCw size={22} className="admin-spin" />
                <p>Loading invitation keys...</p>
              </div>
            ) : filteredKeys.length === 0 ? (
              <div className="admin-empty-state">
                <KeyRound size={26} />
                <strong>No invitation keys found</strong>
                <p>Create a key or select another filter.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>KEY LABEL</th>
                      <th>CREATED</th>
                      <th>EXPIRES</th>
                      <th>REDEEMED BY</th>
                      <th>STATUS</th>
                      <th>ACTION</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredKeys.map(key => (
                      <tr key={key.id}>
                        <td>
                          <strong>{key.label || 'Unlabelled key'}</strong>
                          <small className="admin-key-id">
                            {key.id.slice(0, 8)}...
                          </small>
                        </td>

                        <td>{formatDate(key.createdAt)}</td>
                        <td>{formatDate(key.expiresAt)}</td>

                        <td>
                          {key.redeemedBy ? (
                            <div className="admin-redeemed-user">
                              <strong>{key.redeemedBy.fullName}</strong>
                              <small>{key.redeemedBy.email}</small>
                            </div>
                          ) : (
                            'â€”'
                          )}
                        </td>

                        <td>
                          <span
                            className={`admin-status ${key.status.toLowerCase()}`}
                          >
                            {STATUS_LABEL[key.status]}
                          </span>
                        </td>

                        <td>
                          {key.status === 'AVAILABLE' ? (
                            <div className="admin-row-actions">
                              {sessionKeys[key.id] && (
                                <button
                                  className="admin-copy-button"
                                  onClick={() =>
                                    copyText(sessionKeys[key.id], key.id)
                                  }
                                >
                                  {copiedId === key.id ? (
                                    <Check size={15} />
                                  ) : (
                                    <Copy size={15} />
                                  )}
                                  {copiedId === key.id ? 'Copied' : 'Copy'}
                                </button>
                              )}

                              <button
                                className="admin-revoke-button"
                                onClick={() => revokeKey(key.id)}
                              >
                                <ShieldX size={15} />
                                Revoke
                              </button>
                            </div>
                          ) : (
                            <span className="admin-no-action">â€”</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {generated && (
            <div
              className="admin-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-key-modal-title"
            >
              <div className="admin-modal">
                <div className="admin-generated-heading">
                  <CheckCircle2 size={20} />
                  <strong id="admin-key-modal-title">Key generated</strong>
                </div>

                <span className="admin-eyebrow">NEW INVITATION KEY</span>

                <div className="admin-modal-key">
                  <code>{generated.key}</code>
                </div>

                <div className="admin-modal-meta">
                  <span className="admin-status available">Unused</span>
                  <small>
                    {generated.expiresAt
                      ? `Expires ${formatDate(generated.expiresAt)}`
                      : 'Never expires'}
                  </small>
                </div>

                <button
                  type="button"
                  className="admin-create-button"
                  onClick={() => copyText(generated.key, generated.id)}
                >
                  {copiedId === generated.id ? (
                    <Check size={17} />
                  ) : (
                    <Copy size={17} />
                  )}
                  {copiedId === generated.id
                    ? 'Copied to clipboard'
                    : 'Copy key'}
                </button>

                <p className="admin-modal-hint">
                  You can copy this key again from the table below while this
                  page stays open. After that, only a hash exists and it
                  cannot be shown again.
                </p>

                <div className="admin-modal-actions">
                  <button
                    type="button"
                    onClick={() => requestKey()}
                    disabled={isCreating}
                  >
                    <Plus size={16} />
                    Generate another
                  </button>

                  <button
                    type="button"
                    onClick={() => setGenerated(null)}
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}

          <footer className="admin-footer">
            <span>Â© 2026 Market OS. Platform administration.</span>
            <span>Signed in as {user.email}</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default DeveloperAdmin;

