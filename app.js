/* Claimly — Admin dashboard (standalone) */
// =========================================================
// API CONFIG — env-config.js sets window.__CLAIMLY_API_ORIGIN__
// =========================================================
const API_ORIGIN =
  (typeof window !== 'undefined' && window.__CLAIMLY_API_ORIGIN__) ?
    String(window.__CLAIMLY_API_ORIGIN__).replace(/\/$/, '') :
    'http://localhost:3001';
const API_BASE = `${API_ORIGIN}/api`;

// =========================================================
// STATE — separate localStorage key from subscriber app
// =========================================================
let state = {
  adminToken: null,
  adminClaimsCache: [],
  adminTab: 'claims',
};

function saveState() {
  localStorage.setItem(
    'claimly_admin_state',
    JSON.stringify({ adminToken: state.adminToken }),
  );
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem('claimly_admin_state') || '{}');
    if (saved && saved.adminToken) state.adminToken = saved.adminToken;
  } catch (e) {
    console.warn('Failed to load admin state:', e);
  }
}

// =========================================================
// UTILITIES
// =========================================================
function fmt(amount) {
  return 'R' + Number(amount).toLocaleString('en-ZA');
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function generateOTP() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function generateClaimRef() {
  return 'CLM-' + Date.now().toString().slice(-6);
}

function generatePolicyNumber() {
  return 'POL-' + Date.now().toString().slice(-8);
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' });
}
function showToast(message, type = 'info', duration = 3500) {
  const tc = document.getElementById('toastContainer');
  const icons = {
    info:    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
    success: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>`,
    error:   `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>`,
    warning: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
  };
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span>${message}</span>`;
  tc.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateY(-10px)'; t.style.transition = 'all 0.3s'; setTimeout(() => t.remove(), 300); }, duration);
}

// =========================================================
// MODAL
// =========================================================
function openModal(html) {
  document.getElementById('modalContent').innerHTML = html;
  document.getElementById('modalOverlay').classList.add('open');
}
function closeModal() {
  document.getElementById('modalOverlay').classList.remove('open');
}
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('modalOverlay').addEventListener('click', (e) => {
    if (e.target === document.getElementById('modalOverlay')) closeModal();
  });
});
const App = {
  go(screenId) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const target = document.getElementById(screenId);
    if (target) {
      target.classList.add('active');
      target.scrollTop = 0;
      if (window.lucide) lucide.createIcons();
    }
  },

  async apiRequest(path, { method = 'GET', token = null, body = null } = {}) {
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    headers['Content-Type'] = 'application/json';

    const url = `${API_BASE}${path}`;
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (netErr) {
      const hint =
        'Cannot reach API. Check CORS on the backend, the API URL, or wait if the host was asleep.';
      const msg = netErr?.message ? `${netErr.message} — ${hint}` : hint;
      showToast(msg, 'error');
      throw new Error(msg);
    }

    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }

    if (!res.ok) {
      const msg = data?.error || `Request failed (${res.status})`;
      showToast(msg, 'error');
      const err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },

  async init() {
    loadState();
    if (state.adminToken) {
      this.go('screen-admin');
      this.adminSetTab('claims');
      await this.refreshAdminClaims();
    } else {
      this.go('screen-admin-login');
    }
  },

  async adminLogin() {
    const pw = document.getElementById('adminPassword').value;
    document.getElementById('errAdminPw').classList.remove('show');

    try {
      const data = await this.apiRequest('/admin/login', {
        method: 'POST',
        body: { password: pw },
      });
      state.adminToken = data.token;
      saveState();
      this.go('screen-admin');
      this.adminSetTab('claims');
      await this.refreshAdminClaims();
      showToast('Admin access granted', 'success');
    } catch (e) {
      document.getElementById('errAdminPw').classList.add('show');
    }
  },
  async refreshAdminClaims() {
    if (!state.adminToken) return;
    await this.renderAdminClaims();
  },

  adminSetTab(tab) {
    state.adminTab = tab;
    const usersPanel = document.getElementById('adminUsersPanel');
    const stats = document.getElementById('adminStats');
    const claimsContainer = document.getElementById('adminClaimsContainer');
    const claimsHeader = document.getElementById('adminStatusFilter')?.closest('div')?.parentElement;
    const claimsTitleRow = document.getElementById('adminStatusFilter')?.closest('div')?.parentElement;
    // Simpler: toggle by known elements
    if (usersPanel) usersPanel.style.display = tab === 'users' ? 'block' : 'none';
    if (stats) stats.style.display = tab === 'claims' ? 'grid' : 'none';
    if (claimsTitleRow) claimsTitleRow.style.display = tab === 'claims' ? 'flex' : 'none';
    if (claimsContainer) claimsContainer.style.display = tab === 'claims' ? 'block' : 'none';

    const btnClaims = document.getElementById('adminTabClaims');
    const btnUsers = document.getElementById('adminTabUsers');
    if (btnClaims) btnClaims.style.opacity = tab === 'claims' ? '1' : '0.6';
    if (btnUsers) btnUsers.style.opacity = tab === 'users' ? '1' : '0.6';

    if (tab === 'users') this.renderAdminUsers();
    if (tab === 'claims') this.renderAdminClaims();
  },
  async renderAdminUsers() {
    if (!state.adminToken) return;
    const container = document.getElementById('adminUsersContainer');
    const empty = document.getElementById('adminUsersEmpty');
    if (!container) return;
    const q = encodeURIComponent((document.getElementById('adminUserSearch')?.value || '').trim());

    let users = [];
    try {
      const res = await this.apiRequest(`/admin/users?q=${q}`, { token: state.adminToken });
      users = res?.users || [];
    } catch (e) {}

    if (!users.length) {
      container.innerHTML = '';
      if (empty) empty.style.display = 'block';
      return;
    }
    if (empty) empty.style.display = 'none';

    container.innerHTML = users.map(u => `
      <div class="card" style="padding:14px 16px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <div style="font-size:14px;font-weight:800;color:var(--navy);">${u.name || 'Subscriber'}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${u.phone}${u.policy ? ` · ${u.policy.tier.toUpperCase()} · ${u.policy.product}` : ''}</div>
            <div style="font-size:11px;color:var(--mid-gray);margin-top:2px;">Claims: ${u.claimCount}</div>
          </div>
          <button class="btn btn-secondary btn-sm" style="width:auto;" onclick="App.adminViewUser('${u.phone}')">View</button>
        </div>
      </div>
    `).join('');
    if (window.lucide) lucide.createIcons();
  },

  async adminViewUser(phone) {
    if (!state.adminToken) return;
    try {
      const res = await this.apiRequest(`/admin/users/${encodeURIComponent(phone)}`, { token: state.adminToken });
      const u = res.user;
      const pol = res.policy;
      const claims = res.claims || [];
      const html = `
        <div>
          <div class="modal-title">User</div>
          <div style="font-size:14px;font-weight:800;color:var(--navy);">${u.name || 'Subscriber'}</div>
          <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${u.phone} · SA ID: ${u.saIdMasked || '-'}</div>

          <div class="divider"></div>

          <p style="font-size:12px;font-weight:800;color:var(--navy);margin-bottom:8px;">Policy</p>
          ${pol ? `
            <div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">
              <div><strong style="color:var(--text-primary);">Product:</strong> ${pol.productLabel}</div>
              <div><strong style="color:var(--text-primary);">Tier:</strong> ${pol.tier.toUpperCase()}</div>
              <div><strong style="color:var(--text-primary);">Premium:</strong> ${fmt(pol.premium)}/month</div>
              <div><strong style="color:var(--text-primary);">Next debit:</strong> ${pol.nextDebit}</div>
            </div>
          ` : `<div style="font-size:12px;color:var(--text-secondary);">No active policy</div>`}

          <div class="divider"></div>

          <p style="font-size:12px;font-weight:800;color:var(--navy);margin-bottom:8px;">Notification prefs</p>
          <div style="display:flex;gap:14px;align-items:center;">
            <label style="font-size:12px;color:var(--text-secondary);display:flex;gap:8px;align-items:center;">
              <input type="checkbox" id="adminUserPrefClaims" ${u.notificationPrefs?.claims === false ? '' : 'checked'} />
              Claim updates
            </label>
            <label style="font-size:12px;color:var(--text-secondary);display:flex;gap:8px;align-items:center;">
              <input type="checkbox" id="adminUserPrefDebit" ${u.notificationPrefs?.debit === false ? '' : 'checked'} />
              Debit reminders
            </label>
          </div>
          <button class="btn btn-primary btn-sm" style="width:100%;margin-top:12px;" onclick="App.adminSaveUserPrefs('${u.phone}')">Save Preferences</button>

          <div class="divider"></div>

          <p style="font-size:12px;font-weight:800;color:var(--navy);margin-bottom:8px;">Recent claims</p>
          ${claims.length ? claims.map(c => `
            <div style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <div style="font-size:12px;font-weight:700;color:var(--navy);">${c.ref}</div>
                <span class="badge badge-${App.statusBadgeClass(c.status)}">${App.statusLabel(c.status)}</span>
              </div>
              <div style="font-size:11px;color:var(--text-secondary);margin-top:2px;">${c.typeLabel} · ${c.date}</div>
            </div>
          `).join('') : `<div style="font-size:12px;color:var(--text-secondary);">No claims</div>`}

          <button class="btn btn-secondary" style="width:auto;margin-top:16px;" onclick="closeModal()">Close</button>
        </div>
      `;
      openModal(html);
    } catch (e) {
      showToast('Failed to load user', 'error');
    }
  },

  async adminSaveUserPrefs(phone) {
    if (!state.adminToken) return;
    const claims = document.getElementById('adminUserPrefClaims')?.checked ?? true;
    const debit = document.getElementById('adminUserPrefDebit')?.checked ?? true;
    try {
      await this.apiRequest(`/admin/users/${encodeURIComponent(phone)}`, {
        method: 'PATCH',
        token: state.adminToken,
        body: { notificationPrefs: { claims, debit } },
      });
      showToast('Preferences saved', 'success');
      closeModal();
      this.renderAdminUsers();
    } catch (e) {
      showToast('Failed to save preferences', 'error');
    }
  },
  statusBadgeClass(s) {
    const map = { submitted:'review', under_review:'review', approved:'active', paid:'paid', rejected:'rejected' };
    return map[s] || 'review';
  },
  statusLabel(s) {
    const map = { submitted:'Submitted', under_review:'Under Review', approved:'Approved', paid:'Paid', rejected:'Rejected' };
    return map[s] || s;
  },
  async renderAdminClaims() {
    if (!state.adminToken) return;

    const filterVal = document.getElementById('adminStatusFilter')?.value || 'all';
    const searchRaw = document.getElementById('adminSearch')?.value || '';
    const searchVal = searchRaw.trim().toLowerCase();
    const normalizedSearch = searchVal.replace(/\s/g, '');

    const container = document.getElementById('adminClaimsContainer');
    if (!container) return;

    // Stats call (all claims)
    let statsClaims = [];
    try {
      const statsRes = await this.apiRequest(`/admin/claims?status=all&q=`, { token: state.adminToken });
      statsClaims = statsRes?.claims || [];
    } catch (e) {}

    const total = statsClaims.length;
    const review = statsClaims.filter(c => ['submitted', 'under_review'].includes(c.status)).length;
    const paid = statsClaims.filter(c => c.status === 'paid').length;
    const statTotal = document.getElementById('adminStatTotal');
    const statReview = document.getElementById('adminStatReview');
    const statPaid = document.getElementById('adminStatPaid');
    if (statTotal) statTotal.textContent = total;
    if (statReview) statReview.textContent = review;
    if (statPaid) statPaid.textContent = paid;

    // Claims call (filtered)
    let claims = [];
    try {
      const q = encodeURIComponent(normalizedSearch);
      const status = encodeURIComponent(filterVal);
      const res = await this.apiRequest(`/admin/claims?status=${status}&q=${q}`, { token: state.adminToken });
      claims = res?.claims || [];
    } catch (e) {}

    state.adminClaimsCache = claims;

    if (!claims.length) {
      container.innerHTML = `<div class="empty-state"><div class="es-icon"><svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/></svg></div><div class="es-title">No claims found</div><div class="es-desc">No claims match the selected filter.</div></div>`;
      return;
    }

    container.innerHTML = claims.map(c => {
      const subName = c.subscriber?.name || 'Subscriber';
      const phone = c.subscriber?.phone ? ` · ${c.subscriber.phone}` : '';
      return `
        <div class="card" style="padding:16px;margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">
            <div>
              <p style="font-size:14px;font-weight:700;color:var(--navy);">${c.ref}</p>
              <p style="font-size:12px;color:var(--text-secondary);">${subName}${phone} · ${c.typeLabel}</p>
              <p style="font-size:11px;color:var(--mid-gray);">Submitted: ${formatDate(c.date)}</p>
            </div>
            <span class="badge badge-${App.statusBadgeClass(c.status)}">${App.statusLabel(c.status)}</span>
          </div>
          ${c.notes ? `<p style="font-size:12px;color:var(--text-secondary);margin-bottom:10px;padding:8px;background:var(--light-gray);border-radius:6px;">${c.notes}</p>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button class="btn btn-secondary btn-sm" style="width:auto;" onclick="App.adminViewClaim('${c.ref}')">Details</button>
            <label style="font-size:11px;font-weight:600;color:var(--text-secondary);">Update Status:</label>
            <select class="form-select" style="flex:1;min-width:120px;padding:7px 28px 7px 10px;font-size:12px;" id="adminSelect-${c.ref}" onchange="App.adminUpdateStatus('${c.ref}')">
              <option value="submitted"    ${c.status==='submitted'    ?'selected':''}>Submitted</option>
              <option value="under_review" ${c.status==='under_review' ?'selected':''}>Under Review</option>
              <option value="approved"     ${c.status==='approved'     ?'selected':''}>Approved</option>
              <option value="paid"         ${c.status==='paid'         ?'selected':''}>Paid</option>
              <option value="rejected"     ${c.status==='rejected'     ?'selected':''}>Rejected</option>
            </select>
            ${c.status==='approved' ? `<button class="btn btn-primary btn-sm" onclick="App.adminMarkPaid('${c.ref}')">Mark as Paid</button>` : ''}
          </div>
        </div>`;
    }).join('');
    if (window.lucide) lucide.createIcons();
  },

  async adminViewClaim(ref) {
    let claim = (state.adminClaimsCache || []).find(c => c.ref === ref);
    if (!claim) {
      showToast('Claim not found', 'error');
      return;
    }

    const sub = claim.subscriber || {};

    // If admin cache is stale (e.g., files were uploaded after the list was fetched),
    // fetch the specific claim again so Documents display correctly.
    let files = Array.isArray(claim.files) ? claim.files : [];
    if (files.length === 0 && state.adminToken) {
      try {
        const q = encodeURIComponent(ref);
        const res = await this.apiRequest(`/admin/claims?status=all&q=${q}`, { token: state.adminToken });
        const updated = (res?.claims || []).find(c => c.ref === ref);
        if (updated) {
          const cache = Array.isArray(state.adminClaimsCache) ? state.adminClaimsCache : [];
          const idx = cache.findIndex(c => c.ref === ref);
          if (idx >= 0) cache[idx] = updated;
          else cache.push(updated);
          state.adminClaimsCache = cache;
          claim = updated;
          files = Array.isArray(updated.files) ? updated.files : [];
        }
      } catch (_) {}
    }

    const statusLabel = this.statusLabel(claim.status);
    const badgeClass = this.statusBadgeClass(claim.status);

    const payoutLine = sub.bank
      ? `${sub.bank} ${sub.accNumMasked ? `· ${sub.accNumMasked}` : ''}`
      : '-';

    const payoutDestination = claim.payoutDestination || {};
    const isVehicleExcess = claim.type === 'excess';
    const payToLabel = payoutDestination.kind === 'repair_shop'
      ? 'Repair Shop'
      : payoutDestination.kind === 'insurer'
        ? 'Insurer'
        : 'Subscriber';

    const html = `
      <div>
        <div class="modal-title">Claim Details</div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px;">
          <div>
            <div style="font-size:16px;font-weight:800;color:var(--navy);margin-bottom:2px;">${claim.ref}</div>
            <div style="font-size:12px;color:var(--text-secondary);">Submitted: ${claim.date ? formatDate(claim.date) : '-'}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">Type: ${claim.typeLabel || claim.type || '-'}</div>
          </div>
          <span class="badge badge-${badgeClass}">${statusLabel}</span>
        </div>

        <div class="divider"></div>

        <p style="font-size:12px;font-weight:700;color:var(--navy);margin-bottom:8px;">Subscriber</p>
        <div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">
          <div><strong style="color:var(--text-primary);">Name:</strong> ${sub.name || '-'}</div>
          <div><strong style="color:var(--text-primary);">Phone:</strong> ${sub.phone || '-'}</div>
          <div><strong style="color:var(--text-primary);">SA ID:</strong> ${sub.saIdMasked || '-'}</div>
          <div><strong style="color:var(--text-primary);">Payout:</strong> ${payoutLine}</div>
        </div>

        ${isVehicleExcess ? `
          <div class="divider"></div>
          <p style="font-size:12px;font-weight:700;color:var(--navy);margin-bottom:8px;">Excess Payout Destination</p>
          <div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">
            <div><strong style="color:var(--text-primary);">Pay To:</strong> ${escapeHtml(payToLabel)}</div>
            <div><strong style="color:var(--text-primary);">Name:</strong> ${escapeHtml(payoutDestination.name || '-')}</div>
            <div><strong style="color:var(--text-primary);">Reference:</strong> ${escapeHtml(payoutDestination.reference || '-')}</div>
            <div><strong style="color:var(--text-primary);">Extra Details:</strong> ${escapeHtml(payoutDestination.details || '-')}</div>
          </div>
        ` : ''}

        ${claim.notes ? `
          <div class="divider"></div>
          <p style="font-size:12px;font-weight:700;color:var(--navy);margin-bottom:8px;">Admin Notes</p>
          <div style="font-size:12px;color:var(--text-secondary);line-height:1.6;background:var(--light-gray);border:1px solid var(--border);padding:12px;border-radius:8px;">
            ${claim.notes}
          </div>
        ` : ''}

        <div class="divider"></div>
        <p style="font-size:12px;font-weight:700;color:var(--navy);margin-bottom:8px;">Documents (${files.length})</p>
        ${files.length ? files.map((f) => {
          const name = f?.name || f?.originalName || f?.key || 'Document';
          const url = f?.url || '';
          const backendBase = API_BASE.replace('/api', '');
          const href = url && url.startsWith('/') ? `${backendBase}${url}` : (url || '');
          const safeName = escapeHtml(name);

          if (href) {
            return `
              <div style="font-size:12px;color:var(--text-secondary);margin-bottom:6px;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--white);">
                <a href="${href}" target="_blank" rel="noopener noreferrer" style="color:var(--teal);font-weight:700;text-decoration:none;">${safeName}</a>
              </div>
            `;
          }

          return `
            <div style="font-size:12px;color:var(--text-secondary);margin-bottom:6px;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--white);">
              ${safeName}
            </div>
          `;
        }).join('') : `<div style="font-size:12px;color:var(--text-secondary);">No documents stored in this demo.</div>`}

        <div class="divider"></div>
        <p style="font-size:12px;font-weight:700;color:var(--navy);margin-bottom:8px;">Status Timeline</p>
        <div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">
          <div>Submitted: ${claim.date ? formatDate(claim.date) : '-'}</div>
          <div>Under Review: ${claim.underReviewDate ? formatDate(claim.underReviewDate) : '-'}</div>
          <div>Approved: ${claim.approvedDate ? formatDate(claim.approvedDate) : '-'}</div>
          <div>Paid: ${claim.paidDate ? formatDate(claim.paidDate) : '-'}</div>
          <div>Rejected: ${claim.rejectedDate ? formatDate(claim.rejectedDate) : '-'}</div>
        </div>

        <button class="btn btn-secondary" style="width:auto;margin-top:16px;padding:10px 16px;" onclick="closeModal()">Close</button>
      </div>
    `;

    openModal(html);
  },

  async adminUpdateStatus(ref) {
    if (!state.adminToken) return;
    const select = document.getElementById(`adminSelect-${ref}`);
    if (!select) return;
    const newStatus = select.value;

    const cached = (state.adminClaimsCache || []).find(c => c.ref === ref);
    const currentStatus = cached?.status || '';

    try {
      await this.apiRequest(`/admin/claims/${encodeURIComponent(ref)}/status`, {
        method: 'PATCH',
        token: state.adminToken,
        body: { status: newStatus },
      });
      await this.refreshAdminClaims();
      showToast(`Claim ${ref} updated to: ${this.statusLabel(newStatus)}`, 'success');
    } catch (e) {
      showToast(`Update failed: ${e.message || 'Unknown error'}`, 'error');
      if (currentStatus) select.value = currentStatus;
    }
  },

  async adminMarkPaid(ref) {
    if (!state.adminToken) return;
    const cached = (state.adminClaimsCache || []).find(c => c.ref === ref);
    if (cached?.status !== 'approved') {
      showToast('Only approved claims can be marked as paid', 'warning');
      return;
    }

    try {
      await this.apiRequest(`/admin/claims/${encodeURIComponent(ref)}/status`, {
        method: 'PATCH',
        token: state.adminToken,
        body: { status: 'paid' },
      });
      await this.refreshAdminClaims();
      showToast(`Payout processed for ${ref}`, 'success');
    } catch (e) {
      showToast(`Mark paid failed: ${e.message || 'Unknown error'}`, 'error');
    }
  },
  logout() {
    state.adminToken = null;
    state.adminClaimsCache = [];
    saveState();
    this.go('screen-admin-login');
    showToast('Signed out', 'info');
  },

};

document.addEventListener('DOMContentLoaded', () => {
  App.init().then(() => {
    if (window.lucide) lucide.createIcons();
  });
});
