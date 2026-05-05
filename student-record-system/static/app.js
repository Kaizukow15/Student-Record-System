// ─── DATA STORE (fetched from Python backend) ─────────────────────
let students = [];
let profSubjects = [];
let editingIndex = -1;

// ─── API HELPERS ──────────────────────────────────────────────────
async function apiGet(url) {
  const res = await fetch(url);
  return res.json();
}

async function apiPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function apiPut(url, body) {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function apiDelete(url) {
  const res = await fetch(url, { method: 'DELETE' });
  return res.json();
}

// ─── INIT: Load all data from Python backend ──────────────────────
async function initApp() {
  const data = await apiGet('/api/data');
  students = data.students || [];
  profSubjects = data.subjects || [];
  showPage('page-dashboard');
}

// ─── NAVIGATION ───────────────────────────────────────────────────
function showPageRaw(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

function showPage(id) {
  showPageRaw(id);
  if (id === 'page-records') renderRecords(students);
  if (id === 'page-dashboard') { updateStats(); }
  if (id === 'page-search') { document.getElementById('search-input').value = ''; resetSearchUI(); }
  if (id === 'page-add') renderSubjectInputs('subjects-container');
  if (id === 'page-subjects') renderProfSubjects();
  if (id === 'page-settings') initSettings();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// ─── STATS ────────────────────────────────────────────────────────
// Stats are computed by the Python backend; we just fetch and display them.
async function updateStats() {
  const data = await apiGet('/api/data');
  students = data.students || [];
  profSubjects = data.subjects || [];
  const s = data.stats;
  animateNum('stat-total', s.total);
  animateNum('stat-pass', s.passing);
  animateNum('stat-fail', s.failing);
  document.getElementById('stat-avg').textContent = s.avg_all;
}

function animateNum(id, target) {
  const el = document.getElementById(id);
  let cur = 0;
  const step = Math.ceil(target / 20) || 1;
  const t = setInterval(() => {
    cur = Math.min(cur + step, target);
    el.textContent = cur;
    if (cur >= target) clearInterval(t);
  }, 30);
}

function fmtAvg(avg) {
  if (!avg || avg === '—') return '—';
  return avg;
}

// ─── PROFESSOR SUBJECTS ───────────────────────────────────────────
function renderProfSubjects() {
  const c = document.getElementById('prof-subjects-list');
  if (!c) return;
  if (!profSubjects.length) {
    c.innerHTML = '<div class="empty-state" style="padding:2rem"><div class="empty-icon">📚</div><p>No subjects added yet</p><small>Add the subjects you teach above</small></div>';
    return;
  }
  c.innerHTML = profSubjects.map((s, i) => `
    <div class="prof-subj-item">
      <span class="prof-subj-name">📖 ${escHtml(s)}</span>
      <button class="remove-subj" onclick="removeProfSubject(${i})">✕</button>
    </div>`).join('');
}

async function addProfSubject() {
  const inp = document.getElementById('new-subject-input');
  const name = inp.value.trim();
  if (!name) return;
  const res = await apiPost('/api/subjects', { name });
  if (res.error) { showToast('subjects-toast', res.error, 'error'); return; }
  inp.value = '';
  const data = await apiGet('/api/data');
  profSubjects = data.subjects || [];
  renderProfSubjects();
  showToast('subjects-toast', res.message, 'success');
}

async function removeProfSubject(i) {
  if (!confirm(`Remove course "${profSubjects[i]}"? Existing student records are not affected.`)) return;
  const res = await apiDelete(`/api/subjects/${i}`);
  const data = await apiGet('/api/data');
  profSubjects = data.subjects || [];
  renderProfSubjects();
  showToast('subjects-toast', res.message || '✅ Course removed.', 'success');
}

// ─── SUBJECT INPUT ROWS ───────────────────────────────────────────
function renderSubjectInputs(containerId, existingSubjects = []) {
  const c = document.getElementById(containerId);
  if (!c) return;
  if (!profSubjects.length) {
    c.innerHTML = '<p class="no-subjects-warn">⚠️ No subjects set up yet. Go to <strong>Manage Subjects</strong> first.</p>';
    return;
  }
  c.innerHTML = profSubjects.map(subj => {
    const ex = existingSubjects.find(s => s.subject === subj);
    const grade = ex && ex.grade !== 'N/A' ? ex.grade : '';
    return `<div class="subject-row">
      <span class="subj-name-fixed">${escHtml(subj)}</span>
      <input type="number" placeholder="Grade (1.00–3.00 or 5.00)" class="subj-grade"
        data-subject="${escHtml(subj)}" min="1.00" max="5.00" step="0.25" value="${escHtml(grade)}">
    </div>`;
  }).join('');
}

// ─── ADD STUDENT ──────────────────────────────────────────────────
async function saveStudent() {
  const name = document.getElementById('inp-name').value.trim();
  const id = document.getElementById('inp-id').value.trim();
  const program = document.getElementById('inp-program').value.trim();
  if (!name || !id || !program) { showToast('add-toast', '⚠️ Please fill in Name, Student ID, and Program.', 'error'); return; }
  const subjectList = collectSubjects('subjects-container');
  const res = await apiPost('/api/students', { name, id, program, subjects: subjectList });
  if (res.error) { showToast('add-toast', res.error, 'error'); return; }
  // Refresh data from server
  const data = await apiGet('/api/data');
  students = data.students || [];
  document.getElementById('inp-name').value = '';
  document.getElementById('inp-id').value = '';
  document.getElementById('inp-program').value = '';
  renderSubjectInputs('subjects-container');
  showToast('add-toast', res.message, 'success');
}

function collectSubjects(containerId) {
  const rows = document.querySelectorAll(`#${containerId} .subject-row`);
  const subjectList = [];
  rows.forEach(row => {
    const subjEl = row.querySelector('.subj-name-fixed');
    const gradeEl = row.querySelector('.subj-grade');
    if (!subjEl || !gradeEl) return;
    const subj = subjEl.textContent.trim();
    let grade = gradeEl.value.trim();
    if (grade && !isNaN(parseFloat(grade)) && parseFloat(grade) > 3.00) grade = '5';
    subjectList.push({ subject: subj, grade: grade || 'N/A' });
  });
  return subjectList;
}

function showToast(id, msg, type) {
  const t = document.getElementById(id);
  t.textContent = msg; t.className = `toast ${type}`;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.className = 'toast'; }, 3500);
}

// ─── VIEW RECORDS ─────────────────────────────────────────────────
function renderRecords(data) {
  const tbody = document.getElementById('records-body');
  const empty = document.getElementById('empty-records');
  const table = document.getElementById('records-table');
  const count = document.getElementById('record-count');
  count.textContent = `${data.length} student${data.length !== 1 ? 's' : ''}`;
  if (!data.length) { tbody.innerHTML = ''; table.style.display = 'none'; empty.style.display = 'block'; return; }
  table.style.display = ''; empty.style.display = 'none';
  tbody.innerHTML = data.map((s, ri) => {
    const avg = s.avg || '—';
    const rem = s.remarks || { label: 'INC', cls: 'badge-inc' };
    return `<tr>
      <td><strong>${escHtml(s.name)}</strong></td>
      <td><code style="color:var(--accent2)">${escHtml(s.id)}</code></td>
      <td>${escHtml(s.program || s.course)}</td>
      <td><strong>${avg}</strong></td>
      <td><span class="badge ${rem.cls}">${rem.label}</span></td>
      <td><button class="icon-btn edit" onclick="openEdit(${ri})">✏️</button></td>
      <td><button class="icon-btn del" onclick="deleteStudent(${ri})">🗑️</button></td>
    </tr>`;
  }).join('');
}

function filterRecords() {
  const q = document.getElementById('filter-input').value.toLowerCase();
  renderRecords(students.filter(s =>
    s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) ||
    (s.program || s.course || '').toLowerCase().includes(q)));
}

async function deleteStudent(i) {
  if (!confirm(`Delete "${students[i].name}"? This cannot be undone.`)) return;
  await apiDelete(`/api/students/${i}`);
  const data = await apiGet('/api/data');
  students = data.students || [];
  updateStats();
  renderRecords(students);
}

// ─── EDIT ─────────────────────────────────────────────────────────
function openEdit(index) {
  editingIndex = index;
  const s = students[index];
  document.getElementById('edit-name').value = s.name;
  document.getElementById('edit-id').value = s.id;
  document.getElementById('edit-program').value = s.program || s.course || '';
  renderSubjectInputs('edit-subjects-container', s.subjects || []);
  document.getElementById('edit-modal').classList.add('active');
}

async function updateStudent() {
  if (editingIndex < 0) return;
  const name = document.getElementById('edit-name').value.trim();
  const id = document.getElementById('edit-id').value.trim();
  const program = document.getElementById('edit-program').value.trim();
  if (!name || !id || !program) { alert('Please fill all required fields.'); return; }
  const subjectList = collectSubjects('edit-subjects-container');
  const res = await apiPut(`/api/students/${editingIndex}`, { name, id, program, subjects: subjectList });
  if (res.error) { alert(res.error); return; }
  const data = await apiGet('/api/data');
  students = data.students || [];
  updateStats();
  renderRecords(students);
  document.getElementById('edit-modal').classList.remove('active');
}

function closeModal(e) {
  if (e.target === document.getElementById('edit-modal'))
    document.getElementById('edit-modal').classList.remove('active');
}

// ─── SEARCH ───────────────────────────────────────────────────────
function searchStudents() {
  const q = document.getElementById('search-input').value.trim().toLowerCase();
  const container = document.getElementById('search-results');
  if (!q) { resetSearchUI(); return; }
  const results = students.filter(s =>
    s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) ||
    (s.program || s.course || '').toLowerCase().includes(q));
  if (!results.length) {
    container.innerHTML = `<div class="empty-state search-empty"><div class="empty-icon">😕</div><p>No students found</p><small>Try a different name, ID, or program</small></div>`;
    return;
  }
  container.innerHTML = results.map(s => {
    const avg = s.avg || '—';
    const rem = s.remarks || { label: 'INC', cls: 'badge-inc' };
    const subjectList = (s.subjects || [])
      .filter(sub => sub.grade && sub.grade !== 'N/A')
      .map(sub => `<span style="display:inline-block;margin-right:8px;color:var(--text-muted)">${escHtml(sub.subject)}: <strong style="color:var(--text)">${escHtml(sub.grade)}</strong></span>`).join('');
    return `<div class="search-result-card">
      <span class="res-avg">${avg}</span>
      <div class="res-name">${escHtml(s.name)}</div>
      <div class="res-details">
        <span style="color:var(--accent2);font-weight:600">${escHtml(s.id)}</span>
        &nbsp;•&nbsp;${escHtml(s.program || s.course)}
        &nbsp;•&nbsp;<span class="badge ${rem.cls}">${rem.label}</span>
      </div>
      ${subjectList ? `<div style="margin-top:0.6rem;font-size:0.82rem">${subjectList}</div>` : ''}
    </div>`;
  }).join('');
}

function resetSearchUI() {
  document.getElementById('search-results').innerHTML = `
    <div class="empty-state search-empty"><div class="empty-icon">🔎</div>
      <p>Enter a search term above</p><small>Search by student name, ID, or program</small>
    </div>`;
}

// ─── EXIT ─────────────────────────────────────────────────────────
function confirmExit() { document.getElementById('exit-modal').classList.add('active'); }
function closeExitModal(e) {
  if (e.target === document.getElementById('exit-modal'))
    document.getElementById('exit-modal').classList.remove('active');
}

// ─── SETTINGS & DATA ──────────────────────────────────────────────
function initSettings() {
  // No-op – account settings removed
}

async function exportData() {
  const res = await fetch('/api/export');
  const data = await res.json();
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
  const a = document.createElement('a');
  a.setAttribute("href", dataStr);
  a.setAttribute("download", "student-records-backup.json");
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('settings-toast', '✅ Data exported successfully!', 'success');
}

async function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const data = JSON.parse(e.target.result);
      const res = await apiPost('/api/import', data);
      if (res.error) { showToast('settings-toast', res.error, 'error'); return; }
      showToast('settings-toast', res.message + ' Reloading...', 'success');
      setTimeout(() => location.reload(), 1500);
    } catch (err) {
      showToast('settings-toast', '⚠️ Invalid JSON file format.', 'error');
      console.error(err);
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

// ─── UTILS ────────────────────────────────────────────────────────
function escHtml(str) {
  if (str == null) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── INIT ─────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => { initApp(); });
