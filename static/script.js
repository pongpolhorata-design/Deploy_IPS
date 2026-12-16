'use strict';

(() => {
    const COOKIE_NAME = 'admin_email';
    const COOKIE_DAYS = 30;
    const POLL_MS = 2000;
    const FETCH_TIMEOUT_MS = 5000;

    const $ = (id) => document.getElementById(id);

    // ---------- Cookie ----------
    function setCookie(name, value, days) {
        const expires = new Date(Date.now() + days * 864e5).toUTCString();
        document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
    }

    function getCookie(name) {
        const row = document.cookie.split('; ').find((r) => r.startsWith(name + '='));
        if (!row) return null;
        try {
            return decodeURIComponent(row.slice(name.length + 1)) || null;
        } catch {
            return null;
        }
    }

    function deleteCookie(name) {
        document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
    }

    // ---------- HTTP ----------
    async function fetchWithTimeout(url, options = {}) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
        try {
            return await fetch(url, { ...options, signal: ctrl.signal });
        } catch (err) {
            if (err.name === 'AbortError') throw new Error('Server ไม่ตอบสนอง (timeout)');
            throw err;
        } finally {
            clearTimeout(timer);
        }
    }

    async function postJSON(url, body) {
        const res = await fetchWithTimeout(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        let data = {};
        if ((res.headers.get('content-type') || '').includes('application/json')) {
            data = await res.json().catch(() => ({}));
        }
        if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
        if (data.status === 'error') throw new Error(data.message || 'Server error');
        return data;
    }

    // ---------- UI: อีเมล ----------
    function showModal() {
        $('emailModal').style.display = 'flex';
        $('emailInput').focus();
    }

    function hideModal() {
        $('emailModal').style.display = 'none';
        setFormError('');
    }

    function setFormError(msg) {
        const el = $('emailError');
        el.textContent = msg;
        el.hidden = !msg;
    }

    function showControls(email) {
        $('userEmailDisplay').textContent = email;
        $('userControls').style.display = 'flex';
    }

    function hideControls() {
        $('userEmailDisplay').textContent = '';
        $('userControls').style.display = 'none';
    }

    async function onSubmitEmail(e) {
        e.preventDefault();
        const input = $('emailInput');
        const btn = $('emailSubmit');
        const email = input.value.trim();

        if (!email || !input.checkValidity()) {
            setFormError('กรุณากรอกอีเมลให้ถูกต้อง เช่น admin@example.com');
            input.focus();
            return;
        }

        btn.disabled = true;
        btn.textContent = 'กำลังบันทึก...';
        try {
            await postJSON('/api/register_email', { email });
            setCookie(COOKIE_NAME, email, COOKIE_DAYS);
            showControls(email);
            hideModal();
        } catch (err) {
            setFormError('ลงทะเบียนอีเมลไม่สำเร็จ: ' + err.message);
        } finally {
            btn.disabled = false;
            btn.textContent = 'เริ่มการปกป้องระบบ';
        }
    }

    async function logout() {
        const email = getCookie(COOKIE_NAME);
        if (!confirm('คุณต้องการหยุดรับการแจ้งเตือนผ่านอีเมลนี้ใช่หรือไม่?')) return;

        const btn = $('btnLogout');
        btn.disabled = true;
        try {
            if (email) await postJSON('/api/logout_email', { email });
        } catch (err) {
            alert('แจ้ง Server ไม่สำเร็จ: ' + err.message + '\nระบบอาจยังส่งอีเมลแจ้งเตือนอยู่ กรุณาลองใหม่');
            btn.disabled = false;
            return;
        }
        btn.disabled = false;
        deleteCookie(COOKIE_NAME);
        hideControls();
        $('emailInput').value = '';
        showModal();
    }

    // ---------- UI: Alerts ----------
    function isBlocked(status) {
        return String(status || '').toLowerCase().includes('block');
    }

    function cell(content, className) {
        const td = document.createElement('td');
        if (className) td.className = className;
        if (content instanceof Node) td.appendChild(content);
        else td.textContent = content;
        return td;
    }

    function badge(text, className) {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text;
        return span;
    }

    function buildRow(a) {
        const ports = Array.isArray(a.dangerous_ports) ? a.dangerous_ports : [];
        const tr = document.createElement('tr');

        let dangerContent;
        if (ports.length) {
            dangerContent = document.createDocumentFragment();
            ports.forEach((p) => dangerContent.appendChild(badge(String(p), 'danger-badge')));
        } else {
            dangerContent = badge('None', 'no-danger');
        }

        const statusBadge = isBlocked(a.status)
            ? badge('🚫 Blocked IP', 'status-blocked')
            : badge('⚠️ Monitoring', 'status-monitor');

        tr.append(
            cell(a.time ?? '-'),
            cell(a.ip ?? '-', ports.length ? 'critical-ip' : ''),
            cell(`${Number(a.ports_count) || 0} ports`),
            cell(dangerContent),
            cell(statusBadge),
        );
        return tr;
    }

    function placeholderRow(text) {
        const tr = document.createElement('tr');
        const td = cell(text, 'placeholder');
        td.colSpan = 5;
        tr.appendChild(td);
        return tr;
    }

    function renderAlerts(alerts) {
        const tbody = $('alert-table-body');
        if (!alerts.length) {
            tbody.replaceChildren(placeholderRow('Waiting for network traffic...'));
        } else {
            const frag = document.createDocumentFragment();
            alerts.forEach((a) => frag.appendChild(buildRow(a)));
            tbody.replaceChildren(frag);
        }

        const blocked = alerts.filter((a) => isBlocked(a.status)).length;
        $('summary').textContent =
            `ตรวจพบ ${alerts.length} รายการ · บล็อกแล้ว ${blocked} IP · อัปเดตล่าสุด ${new Date().toLocaleTimeString('th-TH')}`;
    }

    function setConnection(ok, err) {
        const el = $('systemStatus');
        if (ok) {
            el.textContent = '🟢 System Active: Monitoring & Auto-Blocking Threats...';
            el.classList.remove('offline');
        } else {
            el.textContent = '🔴 เชื่อมต่อ Detector ไม่ได้ — กำลังลองใหม่...';
            el.classList.add('offline');
            if (err) console.error('Error fetching alerts:', err);
        }
    }

    let pollTimer = null;
    let polling = false;

    async function fetchAlerts() {
        if (polling) return;
        polling = true;
        clearTimeout(pollTimer);
        try {
            const res = await fetchWithTimeout('/api/alerts', { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const alerts = await res.json();
            if (!Array.isArray(alerts)) throw new Error('รูปแบบข้อมูลจาก /api/alerts ไม่ถูกต้อง');
            renderAlerts(alerts);
            setConnection(true);
        } catch (err) {
            setConnection(false, err);
        } finally {
            polling = false;
            pollTimer = setTimeout(fetchAlerts, POLL_MS);
        }
    }

    // ---------- Init ----------
    document.addEventListener('DOMContentLoaded', () => {
        $('emailForm').addEventListener('submit', onSubmitEmail);
        $('btnLogout').addEventListener('click', logout);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) fetchAlerts();
        });

        const savedEmail = getCookie(COOKIE_NAME);
        if (savedEmail) {
            showControls(savedEmail);
            // ลงทะเบียนซ้ำเผื่อ Server รีสตาร์ทแล้วลืมอีเมล
            postJSON('/api/register_email', { email: savedEmail })
                .catch((err) => console.warn('Re-register email failed:', err));
        } else {
            showModal();
        }

        fetchAlerts();
    });
})();
