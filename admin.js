// Admin Script - Modular Tab Management System
// Manages admin interface for tabs defined in tabs-config.json

// Core System Variables
let githubToken = '';

// The repository this admin page is allowed to write to. It is loaded from
// site-config.json and frozen; nothing in the admin can change it at runtime.
// content-manager.js builds its API paths from githubConfig.owner / .repo / .branch.
let SITE = null;
let githubConfig = Object.freeze({ owner: '', repo: '', branch: 'main' });

const GITHUB_API_ROOT = 'https://api.github.com';
const FINE_GRAINED_TOKEN_PREFIX = 'github_pat_';

// Tab management variables
let tabsConfig = null;
let editingTabIndex = -1;

// Tab editor cover photo library (tab.coverPhotos, files under <tab>/covers/)
let tabCoverLibrary = [];    // existing repo paths
let newTabCovers = [];       // File objects queued for upload (file.coverName set)
let tabCoversToDelete = [];  // existing repo paths removed from the library
const NEW_COVER_PREFIX = 'new:';

// Home page management variables
let homeConfig = null;
let homePhotos = [];
let homePhotosToDelete = [];
let newHomePhotos = [];

// Initialization - Load site config and any saved token
window.addEventListener('DOMContentLoaded', async () => {
    // Old framework versions stored the repo target in localStorage. It is
    // no longer read, so remove any stale copies.
    localStorage.removeItem('github-owner');
    localStorage.removeItem('github-repo');

    try {
        await loadSiteConfig();
        const repoEl = document.getElementById('pinned-repo');
        if (repoEl) repoEl.textContent = `${githubConfig.owner}/${githubConfig.repo}`;
    } catch (error) {
        showTokenStatus(`Error: ${error.message}`, 'error');
        return;
    }

    const saved = localStorage.getItem('github-token');
    if (saved) {
        if (saved.startsWith(FINE_GRAINED_TOKEN_PREFIX)) {
            githubToken = saved;
            document.getElementById('github-token').value = saved;
            showTokenStatus(`Token loaded from browser storage (writes go to ${githubConfig.owner}/${githubConfig.repo})`, 'success');
        } else {
            // A classic token from an older setup: drop it and ask for a fine-grained one.
            localStorage.removeItem('github-token');
            showTokenStatus('A classic token was removed from this browser. Please save a fine-grained token.', 'error');
        }
    }
});

// Load and freeze site-config.json
async function loadSiteConfig() {
    if (SITE) return SITE;

    const response = await fetch('site-config.json', { cache: 'no-store' });
    if (!response.ok) {
        throw new Error('site-config.json could not be loaded');
    }
    const config = await response.json();
    const gh = config.github || {};
    if (!gh.owner || !gh.repo) {
        throw new Error('site-config.json is missing github.owner / github.repo');
    }

    githubConfig = Object.freeze({
        owner: String(gh.owner),
        repo: String(gh.repo),
        branch: String(gh.branch || 'main')
    });
    SITE = Object.freeze({ ...config, github: githubConfig });
    return SITE;
}

// GitHub API Integration

// Validate and save a GitHub token.
// Only fine-grained tokens are accepted, and they must have write (push)
// access to the pinned repository.
async function saveToken() {
    const token = document.getElementById('github-token').value.trim();
    const repoName = `${githubConfig.owner}/${githubConfig.repo}`;

    if (!token) {
        showTokenStatus('Please enter a token', 'error');
        return;
    }

    if (!token.startsWith(FINE_GRAINED_TOKEN_PREFIX)) {
        showTokenStatus(`Only fine-grained tokens are accepted. Create one restricted to the ${repoName} repository with Contents: Read and write.`, 'error');
        return;
    }

    try {
        loadGitHubConfig();

        // 1. The token must be able to see the pinned repo and have push access.
        const repoResponse = await fetch(`${GITHUB_API_ROOT}/repos/${repoName}`, {
            headers: tokenHeaders(token)
        });
        if (repoResponse.status === 401) {
            throw new Error('Invalid or expired token');
        }
        if (!repoResponse.ok) {
            throw new Error(`Token cannot access ${repoName}`);
        }
        const repoInfo = await repoResponse.json();
        if (!repoInfo.permissions || repoInfo.permissions.push !== true) {
            throw new Error(`Token does not have write access to ${repoName}. Grant Contents: Read and write.`);
        }

        // There is deliberately no "can it reach other repos" check: GitHub's
        // /user/repos listing describes the account, not the token (verified
        // 2026-12-02), so a client cannot tell. Writes outside the pinned repo
        // are prevented by the URL guard in githubAPI() instead.

        githubToken = token;
        localStorage.setItem('github-token', token);
        showTokenStatus(`✓ Connected to ${repoName} (fine-grained token)`, 'success');

    } catch (error) {
        showTokenStatus(`Error: ${error.message}`, 'error');
        console.error('Token validation error:', error);
    }
}

function tokenHeaders(token) {
    return {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
    };
}

function showTokenStatus(message, type) {
    const status = document.getElementById('token-status');
    status.textContent = message;
    status.className = `token-status ${type}`;
}

function loadGitHubConfig() {
    if (!SITE || !githubConfig.owner || !githubConfig.repo) {
        throw new Error('site-config.json has not been loaded. Reload the page.');
    }
}

// GitHub API Helper

// Returns true when the URL targets the pinned repository. Everything else
// is refused before any request is made.
function isAllowedGitHubUrl(url) {
    const repoBase = `${GITHUB_API_ROOT}/repos/${githubConfig.owner}/${githubConfig.repo}`;
    return url === repoBase || url.startsWith(`${repoBase}/`);
}

async function githubAPI(endpoint, options = {}) {
    loadGitHubConfig();

    const url = endpoint.startsWith('http') ? endpoint : `${GITHUB_API_ROOT}${endpoint}`;

    if (!isAllowedGitHubUrl(url)) {
        throw new Error(`Blocked request outside the configured repository (${githubConfig.owner}/${githubConfig.repo})`);
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            ...tokenHeaders(githubToken),
            'Content-Type': 'application/json',
            ...options.headers
        }
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(friendlyGitHubError(error.message, response.status));
    }

    return response.json();
}

// Translate the GitHub API's terser messages into something actionable
function friendlyGitHubError(message, status) {
    const text = String(message || '');
    if (/not a fast forward/i.test(text)) {
        return 'The repository changed while you were saving (another save or push landed first). Reload the page and try again.';
    }
    if (status === 401) {
        return 'GitHub rejected the token (expired or revoked). Save a new fine-grained token.';
    }
    if (status === 403 && /rate limit/i.test(text)) {
        return 'GitHub API rate limit reached. Wait a few minutes and try again.';
    }
    return text || `GitHub API error: ${status}`;
}

// Paths the admin page is never allowed to create, change or delete. This
// keeps a leaked token from rewriting the admin code or the pinned repo
// through the admin page itself.
const PROTECTED_PATH_PATTERNS = [
    /^site-config\.json$/i,
    /^CNAME$/,
    /^scripts\//,
    /^\.github\//,
    /^\.gitignore$/,
    /\.(js|html|css|py|md)$/i
];

function assertWritablePaths(treeEntries) {
    for (const entry of treeEntries) {
        const path = String(entry.path || '');
        if (!path || path.startsWith('/') || path.split('/').includes('..')) {
            throw new Error(`Refusing to write invalid path "${path}"`);
        }
        if (PROTECTED_PATH_PATTERNS.some(re => re.test(path))) {
            throw new Error(`Refusing to write protected path "${path}" from the admin page`);
        }
    }
    return treeEntries;
}

// UTF-8 safe base64 helpers (btoa/atob alone break on characters above U+00FF)
function encodeBase64Utf8(str) {
    return btoa(unescape(encodeURIComponent(str)));
}

function decodeBase64Utf8(b64) {
    const binary = atob(b64.replace(/\n/g, ''));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
}

// Creating a blob is idempotent (same bytes, same sha), so a failed attempt
// can simply be retried. Network-level failures surface as TypeError
// ("Failed to fetch"), e.g. a dropped TLS connection mid-upload.
async function createBlob(content, attempts = 4) {
    loadGitHubConfig();
    let delay = 1000;
    for (let attempt = 1; ; attempt++) {
        try {
            return await githubAPI(`/repos/${githubConfig.owner}/${githubConfig.repo}/git/blobs`, {
                method: 'POST',
                body: JSON.stringify({
                    content: content,
                    encoding: 'base64'
                })
            });
        } catch (error) {
            const isNetwork = error instanceof TypeError || /Failed to fetch|NetworkError|network/i.test(error.message);
            if (!isNetwork || attempt >= attempts) throw error;
            console.warn(`Blob upload failed (attempt ${attempt}/${attempts}), retrying in ${delay / 1000}s:`, error.message);
            await new Promise(resolve => setTimeout(resolve, delay));
            delay *= 2;
        }
    }
}

// Upload a prepared file once. The resulting sha is remembered on the File
// object, so if a later step of the same save fails and the form is
// re-submitted, finished photos are not sent again.
async function uploadFileBlob(file, prepared) {
    if (file.blobSha && file.blobShaFor === prepared.base64.length) {
        return file.blobSha;
    }
    const blob = await createBlob(prepared.base64);
    file.blobSha = blob.sha;
    file.blobShaFor = prepared.base64.length;
    return blob.sha;
}

// Image preparation. Photos straight from a phone are 3-12 MB; the site
// shows them at most ~1200 px wide. Downsizing to IMAGE_MAX_EDGE px JPEG
// cuts each upload to well under 1 MB, which keeps the repo small (GitHub
// Pages has a 1 GB soft limit), makes the gallery load faster, and makes
// the long POSTs that fail on flaky connections short.
const IMAGE_MAX_EDGE = 2000;
const IMAGE_JPEG_QUALITY = 0.85;
const IMAGE_PASSTHROUGH_BYTES = 1.5 * 1024 * 1024;

function formatBytes(bytes) {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(bytes / 1024)} KB`;
}

async function decodeImage(file) {
    if (typeof createImageBitmap === 'function') {
        try {
            // from-image applies the EXIF orientation so portrait phone photos stay upright
            return await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch (error) {
            // fall through to the <img> path
        }
    }
    return await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
        img.src = url;
    });
}

// Returns { base64, ext, bytes, originalBytes }. The result is cached on the
// File so re-submitting a failed save does not redo the work.
async function prepareImageForUpload(file) {
    if (file.prepared) return file.prepared;

    const type = (file.type || '').toLowerCase();
    const ext = fileExtension(file);

    // Not a raster photo (gif/svg/unknown): upload the bytes as they are
    if (!type.startsWith('image/') || type === 'image/gif' || type === 'image/svg+xml') {
        file.prepared = { base64: await readFileAsBase64(file), ext: ext, bytes: file.size, originalBytes: file.size, resized: false };
        return file.prepared;
    }

    let image;
    try {
        image = await decodeImage(file);
    } catch (error) {
        throw new Error(`"${file.name}" could not be decoded by this browser (HEIC/HEIF photos need to be exported as JPEG first).`);
    }

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const longEdge = Math.max(width, height);

    // Small JPEGs are fine as they are
    if (type === 'image/jpeg' && longEdge <= IMAGE_MAX_EDGE && file.size <= IMAGE_PASSTHROUGH_BYTES) {
        if (image.close) image.close();
        file.prepared = { base64: await readFileAsBase64(file), ext: ext, bytes: file.size, originalBytes: file.size, resized: false };
        return file.prepared;
    }

    const scale = Math.min(1, IMAGE_MAX_EDGE / longEdge);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // PNG transparency becomes white in the JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (image.close) image.close();

    const dataUrl = canvas.toDataURL('image/jpeg', IMAGE_JPEG_QUALITY);
    const base64 = dataUrl.split(',')[1];
    const bytes = Math.round(base64.length * 3 / 4);
    file.prepared = { base64: base64, ext: 'jpg', bytes: bytes, originalBytes: file.size, resized: true };
    return file.prepared;
}

// Extension a photo will have in the repo once prepared (JPEG for anything
// that will be re-encoded). Used to assign file names before upload.
function uploadExtension(file) {
    const type = (file.type || '').toLowerCase();
    if (type.startsWith('image/') && type !== 'image/gif' && type !== 'image/svg+xml') {
        const ext = fileExtension(file);
        return (type === 'image/jpeg' && file.size <= IMAGE_PASSTHROUGH_BYTES) ? ext : 'jpg';
    }
    return fileExtension(file);
}

// Read a JSON file from the repository. With a token it reads the current
// commit through the API (fresh); without one it falls back to the deployed
// copy, which can lag behind by the Pages build plus up to 10 minutes of cache.
async function readRepoJson(path) {
    if (githubToken) {
        const file = await githubAPI(`/repos/${githubConfig.owner}/${githubConfig.repo}/contents/${path}?ref=${githubConfig.branch}`);
        return JSON.parse(decodeBase64Utf8(file.content));
    }
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) {
        throw new Error(`Could not load ${path} (HTTP ${response.status})`);
    }
    return response.json();
}

// Commit a set of tree entries on top of the current branch head, in one
// commit. Entries with sha: null delete that path. The final ref update is a
// non-force PATCH, so it is rejected if the branch moved in the meantime.
async function commitTree(treeItems, message, onProgress = () => {}) {
    loadGitHubConfig();
    assertWritablePaths(treeItems);

    onProgress('Getting repository info...');
    const refData = await githubAPI(`/repos/${githubConfig.owner}/${githubConfig.repo}/git/refs/heads/${githubConfig.branch}`);
    const latestCommitSha = refData.object.sha;
    const commitData = await githubAPI(`/repos/${githubConfig.owner}/${githubConfig.repo}/git/commits/${latestCommitSha}`);

    onProgress('Creating file tree...');
    const newTree = await githubAPI(`/repos/${githubConfig.owner}/${githubConfig.repo}/git/trees`, {
        method: 'POST',
        body: JSON.stringify({ base_tree: commitData.tree.sha, tree: treeItems })
    });

    onProgress('Creating commit...');
    const newCommit = await githubAPI(`/repos/${githubConfig.owner}/${githubConfig.repo}/git/commits`, {
        method: 'POST',
        body: JSON.stringify({ message: message, tree: newTree.sha, parents: [latestCommitSha] })
    });

    onProgress('Pushing to GitHub...');
    await githubAPI(`/repos/${githubConfig.owner}/${githubConfig.repo}/git/refs/heads/${githubConfig.branch}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: newCommit.sha })
    });

    return newCommit;
}

// File Helper Functions

function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const base64 = reader.result.split(',')[1];
            resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// Safe file extension for a repo path ("jpg" when the name has none)
function fileExtension(file, fallback = 'jpg') {
    const name = String(file && file.name || '');
    const ext = name.includes('.') ? name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    return ext || fallback;
}

// Progress Overlay Functions

function showProgress(message, percent) {
    const overlay = document.getElementById('progress-overlay');
    const fill = document.getElementById('progress-bar-fill');
    const messageEl = document.getElementById('progress-message');

    if (overlay) overlay.classList.add('active');
    if (fill) fill.style.width = `${percent}%`;
    if (messageEl) messageEl.textContent = message;
}

function hideProgress() {
    const overlay = document.getElementById('progress-overlay');
    if (overlay) overlay.classList.remove('active');
}

// Tab Management System

// Switch between admin sections
function switchAdminTab(tab) {
    document.querySelectorAll('.admin-tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.admin-section').forEach(section => section.style.display = 'none');

    // Per-tab item managers live under Manage Tabs, so they keep that button active
    const topLevel = ['home', 'contact', 'tabs'].includes(tab) ? tab : 'tabs';
    const btn = document.getElementById(`admin-tab-btn-${topLevel}`);
    if (btn) btn.classList.add('active');

    if (tab === 'home' || tab === 'contact') {
        // Both forms edit home-config.json
        document.getElementById(`admin-${tab}-section`).style.display = 'block';
        loadHomeConfig();
    } else if (tab === 'tabs') {
        document.getElementById('admin-tabs-section').style.display = 'block';
        showTabsOverview();
        loadTabsConfig();
    } else {
        // Item manager for one tab, inside the Manage Tabs section
        document.getElementById('admin-tabs-section').style.display = 'block';
        showTabsSubview(tab);
        if (!tabsConfig) loadTabsConfig();
    }
}

// --- Manage Tabs layout: the "Current Tabs" list on top, and below it either
// the tab editor or one tab's item manager. Entering an editor collapses the
// list; it can be re-expanded with the Show button at any time.

function showTabsOverview() {
    setCurrentTabsCollapsed(false);
    document.getElementById('tab-editor').style.display = 'none';
    document.querySelectorAll('.tab-item-manager').forEach(s => s.style.display = 'none');
}

// view: 'editor' (tab form) or a tab id (that tab's item manager)
function showTabsSubview(view) {
    document.getElementById('tab-editor').style.display = view === 'editor' ? 'block' : 'none';
    document.querySelectorAll('.tab-item-manager').forEach(s => {
        s.style.display = s.id === `admin-${view}-section` ? 'block' : 'none';
    });
    setCurrentTabsCollapsed(true);
    const target = view === 'editor' ? document.getElementById('tab-editor') : document.getElementById(`admin-${view}-section`);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setCurrentTabsCollapsed(collapsed) {
    const panel = document.getElementById('current-tabs');
    const toggle = document.getElementById('current-tabs-toggle');
    if (!panel || !toggle) return;
    panel.classList.toggle('collapsed', collapsed);
    toggle.textContent = collapsed ? 'Show' : 'Hide';
    const summary = document.getElementById('current-tabs-summary');
    if (summary && tabsConfig) {
        summary.textContent = `(${tabsConfig.tabs.length} tab${tabsConfig.tabs.length === 1 ? '' : 's'})`;
    }
}

function toggleCurrentTabs() {
    const panel = document.getElementById('current-tabs');
    setCurrentTabsCollapsed(!panel.classList.contains('collapsed'));
}

// "+ New Tab": open the tab editor in create mode
function startNewTab() {
    resetTabForm();
    showTabsSubview('editor');
}

// Load tabs configuration
async function loadTabsConfig() {
    try {
        tabsConfig = await readRepoJson('tabs-config.json');
        displayTabsList();
    } catch (error) {
        console.error('Error loading tabs config:', error);
        alert('Error loading tabs configuration');
    }
}

// Display list of tabs
function displayTabsList() {
    const container = document.getElementById('tabs-list');
    container.innerHTML = '';
    const summary = document.getElementById('current-tabs-summary');
    if (summary && tabsConfig) summary.textContent = `(${(tabsConfig.tabs || []).length} tabs)`;

    if (!tabsConfig || !tabsConfig.tabs || tabsConfig.tabs.length === 0) {
        container.innerHTML = '<p>No tabs configured yet.</p>';
        return;
    }

    tabsConfig.tabs.forEach((tab, index) => {
        const item = document.createElement('div');
        item.className = 'tab-item';

        const subtypesHtml = tab.subtypes && tab.subtypes.length > 0
            ? `<div class="tab-subtypes">
                ${tab.subtypes.map(st => `<span class="subtype-badge" title="${st.coverPhoto ? 'Has cover photo' : 'No cover photo'}">${st.icon || ''} ${st.label}${st.coverPhoto ? ' 📷' : ''}</span>`).join('')}
               </div>`
            : '<div class="tab-subtypes"><span style="color: #999;">No subtypes</span></div>';

        item.innerHTML = `
            <div class="tab-item-header">
                <div>
                    <div class="tab-item-title">${tab.label}${tab.coverPhoto ? ' 📷' : ''} <small style="color: #999;">(${tab.id})</small></div>
                    <small style="color: ${tab.enabled ? 'green' : 'red'};">${tab.enabled ? 'Enabled' : 'Disabled'}</small>
                </div>
                <div class="tab-item-actions">
                    <button class="manage-items-btn" onclick="switchAdminTab('${tab.id}')">Manage items</button>
                    <button class="edit-tab-btn" onclick="editTab(${index})">Edit tab</button>
                    <button class="delete-tab-btn" onclick="deleteTab(${index})">Delete</button>
                </div>
            </div>
            ${subtypesHtml}
        `;

        container.appendChild(item);
    });
}

// Edit a tab
function editTab(index) {
    editingTabIndex = index;
    const tab = tabsConfig.tabs[index];

    document.getElementById('tab-editor-title').textContent = 'Edit Tab';
    document.getElementById('editing-tab-id').value = tab.id;
    document.getElementById('tab-id').value = tab.id;
    document.getElementById('tab-id').disabled = true; // Can't change ID when editing
    document.getElementById('tab-label').value = tab.label;
    document.getElementById('tab-header-text').value = tab.headerText || '';
    document.getElementById('tab-enabled').checked = tab.enabled;
    initTabCoverLibrary(tab);

    // Clear and populate subtypes (each row's cover picker reads the library)
    const container = document.getElementById('subtypes-container');
    container.innerHTML = '';

    if (tab.subtypes && tab.subtypes.length > 0) {
        tab.subtypes.forEach(subtype => {
            addSubtypeField(subtype);
        });
    }

    showTabsSubview('editor');
}

// Delete a tab
async function deleteTab(index) {
    const tab = tabsConfig.tabs[index];

    if (!confirm(`Are you sure you want to delete the "${tab.label}" tab? This cannot be undone.`)) {
        return;
    }

    tabsConfig.tabs.splice(index, 1);

    try {
        await saveTabsConfig();
        displayTabsList();
        alert('Tab deleted successfully!');
    } catch (error) {
        alert('Error deleting tab: ' + error.message);
    }
}

// Add a subtype field to the form
function addSubtypeField(subtype = null) {
    const container = document.getElementById('subtypes-container');

    const field = document.createElement('div');
    field.className = 'subtype-field';
    const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const cover = subtype?.coverPhoto || '';
    field.innerHTML = `
        <div class="subtype-row">
            <input type="text" class="subtype-icon" placeholder="Icon" value="${esc(subtype?.icon)}" data-field="icon">
            <input type="text" class="subtype-id" placeholder="Subtype ID (e.g., web-apps)" value="${esc(subtype?.id)}" data-field="id" required>
            <input type="text" class="subtype-label" placeholder="Subtype Label (e.g., Web Apps)" value="${esc(subtype?.label)}" data-field="label" required>
            <button type="button" class="remove-subtype-btn" onclick="removeSubtypeField(this)">Remove</button>
        </div>
        <textarea data-field="description" placeholder="Description shown beside this subtype's cover photo (blank = use the tab header text)">${esc(subtype?.description)}</textarea>
        <div class="subtype-options">
            <label style="display: inline-flex; align-items: center; gap: 0.4rem; margin: 0; font-weight: normal; color: inherit;">
                <input type="checkbox" data-field="dateRange" ${subtype?.dateRange ? 'checked' : ''}> Items use a start/end date range
            </label>
        </div>
        <div class="subtype-cover-label">Cover photo <small>(pick from the library above)</small></div>
        <div class="cover-picker" data-cover="${esc(cover)}"></div>
    `;

    container.appendChild(field);
    renderCoverPicker(field.querySelector('.cover-picker'));
}

// Remove a subtype field (the whole block, not just the first row)
function removeSubtypeField(button) {
    button.closest('.subtype-field').remove();
}

// Reset the tab form to create mode
function resetTabForm() {
    editingTabIndex = -1;
    document.getElementById('tab-editor-title').textContent = 'Create New Tab';
    document.getElementById('tab-form').reset();
    document.getElementById('tab-id').disabled = false;
    document.getElementById('editing-tab-id').value = '';
    document.getElementById('tab-header-text').value = '';
    document.getElementById('subtypes-container').innerHTML = '';
    initTabCoverLibrary(null);
}

// Cancel / back: reset the form and return to the tab list
function cancelTabEdit() {
    resetTabForm();
    showTabsOverview();
}

// ---- Tab cover photo library ----
// Each tab keeps a library of cover photos (tab.coverPhotos, all stored in
// <tab>/covers/). The "All" view and every subtype pick one from it, the way
// the home page picks profile photos from its collection. Uploading adds to
// the library; a file is only deleted when its red X is clicked and the tab
// is saved. Pending uploads are referenced as "new:<file name>" until saved.

function initTabCoverLibrary(tab) {
    const selections = tab ? [tab.coverPhoto, ...(tab.subtypes || []).map(st => st.coverPhoto)] : [];
    // Older configs have no coverPhotos list: seed it from the selected covers
    tabCoverLibrary = [...new Set([...(tab?.coverPhotos || []), ...selections].filter(Boolean))];
    newTabCovers.forEach(file => URL.revokeObjectURL(file.previewUrl));
    newTabCovers = [];
    tabCoversToDelete = [];
    const picker = document.getElementById('tab-cover-picker');
    if (picker) picker.dataset.cover = tab?.coverPhoto || '';
    renderTabCoverLibrary();
}

function newCoverRef(file) {
    return NEW_COVER_PREFIX + file.coverName;
}

// Queue files for upload. The name is fixed now so a selection made before
// saving still points at the right file afterwards.
function addNewTabCovers(files) {
    const stamp = Date.now();
    files.forEach((file, i) => {
        file.coverName = `cover-${stamp}-${newTabCovers.length + i}.${uploadExtension(file)}`;
        file.previewUrl = URL.createObjectURL(file);
    });
    newTabCovers.push(...files);
    renderTabCoverLibrary();
}

// Existing and pending library entries, in display order
function coverLibraryEntries() {
    return [
        ...tabCoverLibrary.map((path, index) => ({ ref: path, src: path, isNew: false, index })),
        ...newTabCovers.map((file, index) => ({ ref: newCoverRef(file), src: file.previewUrl, isNew: true, index }))
    ];
}

function renderTabCoverLibrary() {
    const grid = document.getElementById('tab-cover-library');
    if (!grid) return;
    grid.innerHTML = '';
    const entries = coverLibraryEntries();
    if (entries.length === 0) {
        grid.innerHTML = '<p style="color: #999; grid-column: 1 / -1;">No cover photos yet. Upload some above.</p>';
    }

    entries.forEach(entry => {
        const item = document.createElement('div');
        item.className = 'photo-item';
        item.title = entry.isNew ? 'Uploads on save' : entry.ref;

        const img = document.createElement('img');
        img.src = entry.src;
        img.alt = '';
        item.appendChild(img);

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'remove-btn';
        deleteBtn.title = 'Delete from library';
        deleteBtn.innerHTML = '&times;';
        deleteBtn.onclick = e => { e.stopPropagation(); deleteTabCover(entry); };
        item.appendChild(deleteBtn);

        if (entry.isNew) {
            const badge = document.createElement('div');
            badge.className = 'cover-badge';
            badge.textContent = 'NEW';
            item.appendChild(badge);
        }
        grid.appendChild(item);
    });

    document.querySelectorAll('#tab-form .cover-picker').forEach(renderCoverPicker);
}

function deleteTabCover(entry) {
    if (entry.isNew) {
        URL.revokeObjectURL(newTabCovers[entry.index].previewUrl);
        newTabCovers.splice(entry.index, 1);
    } else {
        if (!confirm('Delete this cover photo from the library? The file is removed from the repo when you save the tab.')) return;
        tabCoversToDelete.push(entry.ref);
        tabCoverLibrary.splice(entry.index, 1);
    }
    // Whatever pointed at it has no cover now
    document.querySelectorAll('#tab-form .cover-picker').forEach(picker => {
        if (picker.dataset.cover === entry.ref) picker.dataset.cover = '';
    });
    renderTabCoverLibrary();
}

// One picker: a "None" tile plus one tile per library photo. The chosen
// value (repo path, or "new:<name>" for a pending upload) lives in data-cover.
function renderCoverPicker(picker) {
    if (!picker) return;
    picker.innerHTML = '';
    const current = picker.dataset.cover || '';
    [{ ref: '', src: null }, ...coverLibraryEntries()].forEach(entry => {
        const tile = document.createElement('div');
        tile.className = 'cover-tile' + (entry.ref === current ? ' selected' : '');
        if (entry.src) {
            const img = document.createElement('img');
            img.src = entry.src;
            img.alt = '';
            tile.appendChild(img);
            tile.title = entry.isNew ? 'Uploads on save' : entry.ref;
        } else {
            tile.textContent = 'None';
            tile.title = 'No cover photo';
        }
        tile.onclick = () => {
            picker.dataset.cover = entry.ref;
            renderCoverPicker(picker);
        };
        picker.appendChild(tile);
    });
}

// Drop zone + hidden file input that hand image files to `onFiles`
function setupPhotoDropZone(zoneId, inputId, onFiles) {
    const dropZone = document.getElementById(zoneId);
    const input = document.getElementById(inputId);
    if (!dropZone || !input) return;

    input.addEventListener('change', function() {
        onFiles(Array.from(this.files));
        this.value = '';
    });
    dropZone.addEventListener('dragenter', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
    dropZone.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    dropZone.addEventListener('dragleave', e => { if (e.target === dropZone) dropZone.classList.remove('drag-over'); });
    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        const files = Array.from(e.dataTransfer.files).filter(file => file.type.startsWith('image/'));
        if (files.length > 0) onFiles(files);
    });
    dropZone.addEventListener('click', e => {
        if (!e.target.classList.contains('browse-btn')) input.click();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    setupPhotoDropZone('tab-cover-drop-zone', 'tab-cover-files', addNewTabCovers);
});

// Handle tab form submission
document.addEventListener('DOMContentLoaded', () => {
    const tabForm = document.getElementById('tab-form');
    if (tabForm) {
        console.log('Tab form found, attaching submit handler');
        tabForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            console.log('Tab form submitted');

            const tabId = document.getElementById('tab-id').value.trim();
            const tabLabel = document.getElementById('tab-label').value.trim();
            const tabHeaderText = document.getElementById('tab-header-text').value.trim();
            const tabEnabled = document.getElementById('tab-enabled').checked;

            console.log('Tab data:', { tabId, tabLabel, tabHeaderText, tabEnabled });

            // Validate tab ID format
            if (!/^[a-z0-9-]+$/.test(tabId)) {
                alert('Tab ID must contain only lowercase letters, numbers, and hyphens');
                return;
            }

            // Collect subtypes. Any invalid row aborts the save (a `return`
            // inside forEach would only skip that row and save the rest).
            const subtypes = [];
            for (const field of document.querySelectorAll('.subtype-field')) {
                const icon = field.querySelector('[data-field="icon"]').value.trim();
                const id = field.querySelector('[data-field="id"]').value.trim();
                const label = field.querySelector('[data-field="label"]').value.trim();
                const description = field.querySelector('[data-field="description"]').value.trim();
                const dateRange = field.querySelector('[data-field="dateRange"]').checked;
                const coverPhoto = field.querySelector('.cover-picker').dataset.cover || '';

                if (!id && !label) continue; // empty row
                if (!id || !label) {
                    alert('Each subtype needs both an ID and a label');
                    return;
                }
                if (!/^[a-z0-9-]+$/.test(id)) {
                    alert(`Subtype ID "${id}" must contain only lowercase letters, numbers, and hyphens`);
                    return;
                }
                if (subtypes.some(st => st.id === id)) {
                    alert(`Subtype ID "${id}" is used twice`);
                    return;
                }
                subtypes.push({ id, label, icon, description, coverPhoto, dateRange });
            }

            // Keep keys the form doesn't edit (dataKey, ...) when editing
            const existingTab = editingTabIndex >= 0 ? tabsConfig.tabs[editingTabIndex] : {};

            // Cover selections may still be "new:<name>" refs; saveTabsConfig
            // resolves them to repo paths once the files are uploaded.
            const tab = {
                ...existingTab,
                id: tabId,
                label: tabLabel,
                dataFile: existingTab.dataFile || `${tabId}/${tabId}.json`,
                enabled: tabEnabled,
                headerText: tabHeaderText,
                coverPhoto: document.getElementById('tab-cover-picker').dataset.cover || '',
                coverPhotos: [...tabCoverLibrary],
                subtypes: subtypes
            };

            try {
                if (editingTabIndex >= 0) {
                    // Update existing tab
                    tabsConfig.tabs[editingTabIndex] = tab;
                } else {
                    // Check if tab ID already exists
                    if (tabsConfig.tabs.some(t => t.id === tabId)) {
                        alert('A tab with this ID already exists');
                        return;
                    }
                    // Add new tab
                    tabsConfig.tabs.push(tab);
                }

                await saveTabsConfig({ tab, newFiles: newTabCovers, deletePaths: tabCoversToDelete });
                displayTabsList();
                cancelTabEdit();
                alert('Tab saved successfully!');
            } catch (error) {
                alert('Error saving tab: ' + error.message);
            }
        });
    }
});

// Save tabs config to GitHub.
// coverChanges (tab form saves only): { tab, newFiles, deletePaths }. New
// library photos are uploaded to <tab>/covers/, photos removed from the
// library are deleted (only inside that folder), and the tab's cover
// selections are resolved from "new:<name>" refs to repo paths.
async function saveTabsConfig(coverChanges = null) {
    if (!githubToken) {
        throw new Error('Please save your GitHub token first');
    }

    loadGitHubConfig();
    showProgress('Saving tabs configuration...', 0);

    try {
        const treeItems = [];

        if (coverChanges) {
            const { tab, newFiles, deletePaths } = coverChanges;
            const coverDir = `${tab.id}/covers/`;
            const uploaded = {}; // "new:<name>" -> repo path

            for (let i = 0; i < newFiles.length; i++) {
                const file = newFiles[i];
                showProgress(`Uploading cover photo ${i + 1}/${newFiles.length}...`, 10 + (i / newFiles.length) * 40);
                const prepared = await prepareImageForUpload(file);
                // A small JPEG passes through unchanged, so keep the extension in step
                const path = coverDir + file.coverName.replace(/\.[a-z0-9]+$/i, `.${prepared.ext}`);
                const sha = await uploadFileBlob(file, prepared);
                treeItems.push({ path: path, sha: sha, mode: '100644', type: 'blob' });
                uploaded[newCoverRef(file)] = path;
            }

            deletePaths.filter(p => p.startsWith(coverDir)).forEach(path => {
                treeItems.push({ path: path, sha: null, mode: '100644', type: 'blob' });
            });

            tab.coverPhotos = [...(tab.coverPhotos || []).filter(p => !deletePaths.includes(p)), ...Object.values(uploaded)];
            const resolve = ref => {
                if (!ref || deletePaths.includes(ref)) return '';
                if (ref.startsWith(NEW_COVER_PREFIX)) return uploaded[ref] || '';
                return ref;
            };
            tab.coverPhoto = resolve(tab.coverPhoto);
            (tab.subtypes || []).forEach(st => { st.coverPhoto = resolve(st.coverPhoto); });
        }

        showProgress('Uploading configuration...', 55);
        const configBlob = await createBlob(encodeBase64Utf8(JSON.stringify(tabsConfig, null, 2)));
        treeItems.push({ path: 'tabs-config.json', sha: configBlob.sha, mode: '100644', type: 'blob' });

        await commitTree(treeItems, 'Update tabs configuration', message => showProgress(message, 80));

        showProgress('Complete!', 100);
        setTimeout(() => hideProgress(), 1000);

    } catch (error) {
        hideProgress();
        throw error;
    }
}

// Home Page Management

// Load home page configuration
async function loadHomeConfig() {
    try {
        homeConfig = await readRepoJson('home-config.json');
        populateHomeForm();
    } catch (error) {
        console.error('Error loading home config:', error);
        alert('Error loading home page configuration: ' + error.message);
    }
}

// Populate home page form with current values
function populateHomeForm() {
    if (!homeConfig) return;

    document.getElementById('home-tagline').value = homeConfig.tagline || '';
    document.getElementById('home-about').value = homeConfig.about || homeConfig.aboutParagraph1 || '';

    document.getElementById('home-current').value = homeConfig.professionalBackground?.current || '';
    document.getElementById('home-education').value = homeConfig.professionalBackground?.education || '';
    document.getElementById('home-specialties').value = homeConfig.professionalBackground?.specialties || '';
    document.getElementById('home-technologies').value = homeConfig.professionalBackground?.technologies || '';

    document.getElementById('home-contact-intro').value = homeConfig.contactIntro || '';
    populateContactImageSelect(homeConfig.contactImage || '');

    // Initialize photo collection
    homePhotos = [...(homeConfig.allProfilePhotos || homeConfig.profilePhotos || [])];
    homePhotosToDelete = [];
    newHomePhotos = [];
    displayHomePhotoGrid();
}

// Display home page photo grid
function displayHomePhotoGrid() {
    const grid = document.getElementById('home-photo-grid');
    if (!grid) {
        console.error('home-photo-grid element not found');
        return;
    }

    grid.innerHTML = '';

    const allPhotos = [...homePhotos, ...newHomePhotos];
    const selectedPhotos = homeConfig?.selectedProfilePhotos || homeConfig?.profilePhotos || [];

    console.log('Displaying home photo grid:', {
        totalPhotos: allPhotos.length,
        existingPhotos: homePhotos.length,
        newPhotos: newHomePhotos.length,
        selectedCount: selectedPhotos.length,
        selectedPhotos: selectedPhotos
    });

    allPhotos.forEach((photo, index) => {
        const isExisting = index < homePhotos.length;
        const photoPath = isExisting ? photo : URL.createObjectURL(photo);
        // Existing photos are repo paths; new photos carry the repo path they
        // will be uploaded under (assigned once in addNewHomePhotos)
        const actualPath = isExisting ? photo : photo.repoPath;

        const isSelected = selectedPhotos.includes(actualPath);

        const photoDiv = document.createElement('div');
        photoDiv.className = 'photo-item';
        photoDiv.dataset.photoPath = actualPath; // Store for easy access
        photoDiv.dataset.photoIndex = index;
        photoDiv.dataset.isExisting = isExisting;
        if (isSelected) photoDiv.classList.add('selected');

        // Create img element
        const img = document.createElement('img');
        img.src = photoPath;
        img.alt = `Profile photo ${index + 1}`;
        photoDiv.appendChild(img);

        // Create delete button (red X in top right)
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'remove-btn';
        deleteBtn.innerHTML = '&times;';
        deleteBtn.onclick = function(e) {
            e.stopPropagation();
            window.deleteHomePhoto(index, isExisting);
        };
        photoDiv.appendChild(deleteBtn);

        // Create selected badge (like COVER badge)
        if (isSelected) {
            const badge = document.createElement('div');
            badge.className = 'selected-badge';
            badge.innerHTML = '✓ SELECTED';
            photoDiv.appendChild(badge);
        }

        // Make entire photo clickable to select/deselect
        photoDiv.onclick = function(e) {
            if (!e.target.classList.contains('remove-btn')) {
                window.toggleHomePhotoSelection(index, isExisting);
            }
        };

        console.log(`Photo ${index} created - selected: ${isSelected}`);

        grid.appendChild(photoDiv);
    });

    if (allPhotos.length === 0) {
        grid.innerHTML = '<p style="color: #999;">No photos uploaded yet. Upload photos above to get started.</p>';
    } else {
        console.log('Photo grid populated with', allPhotos.length, 'photos');
    }
}

// Toggle home photo selection
window.toggleHomePhotoSelection = function(index, isExisting) {
    console.log('Toggle photo selection:', { index, isExisting });

    const allPhotos = [...homePhotos, ...newHomePhotos];
    let selectedPhotos = [...(homeConfig?.selectedProfilePhotos || homeConfig?.profilePhotos || [])];

    // Existing photos are repo paths; new photos carry their future repo path
    let photoPath;
    if (isExisting) {
        photoPath = homePhotos[index];
    } else {
        photoPath = newHomePhotos[index - homePhotos.length].repoPath;
    }

    const isSelected = selectedPhotos.includes(photoPath);

    console.log('Photo selection state:', { photoPath, isSelected, currentlySelected: selectedPhotos });

    if (isSelected) {
        // Deselect
        selectedPhotos = selectedPhotos.filter(p => p !== photoPath);
        console.log('Deselected photo:', photoPath);
    } else {
        // Select (max 2)
        if (selectedPhotos.length >= 2) {
            alert('You can only select 2 profile photos. Deselect one of the currently selected photos first by clicking it.');
            return;
        }
        selectedPhotos.push(photoPath);
        console.log('Selected photo:', photoPath);
    }

    // Update config
    if (!homeConfig.selectedProfilePhotos) {
        homeConfig.selectedProfilePhotos = [];
    }
    homeConfig.selectedProfilePhotos = selectedPhotos;

    console.log('New selection:', selectedPhotos);
    displayHomePhotoGrid();
}

// Delete home photo
window.deleteHomePhoto = function(index, isExisting) {
    console.log('Delete photo clicked:', { index, isExisting });

    if (!confirm('Are you sure you want to delete this photo from your collection? It will be removed when you save.')) {
        console.log('Delete cancelled by user');
        return;
    }

    if (isExisting) {
        const photoPath = homePhotos[index];
        console.log('Deleting existing photo:', photoPath);
        homePhotosToDelete.push(photoPath);
        homePhotos.splice(index, 1);

        // Remove from selected if it was selected
        if (homeConfig.selectedProfilePhotos) {
            homeConfig.selectedProfilePhotos = homeConfig.selectedProfilePhotos.filter(p => p !== photoPath);
            console.log('Removed from selected photos');
        }
    } else {
        const newIndex = index - homePhotos.length;
        console.log('Deleting new photo at index:', newIndex);
        newHomePhotos.splice(newIndex, 1);
    }

    console.log('Photos remaining:', { existing: homePhotos.length, new: newHomePhotos.length });
    displayHomePhotoGrid();
}

// Queue new home photos. Each File gets the repo path it will be saved
// under right away, so selecting it before saving records the right path
// (the old code generated a different timestamp at display and at upload).
function addNewHomePhotos(files) {
    const stamp = Date.now();
    files.forEach((file, i) => {
        file.repoPath = `photos/profile-${stamp}-${newHomePhotos.length + i}.${uploadExtension(file)}`;
    });
    newHomePhotos.push(...files);
    displayHomePhotoGrid();
}

// Handle photo file selection
document.addEventListener('DOMContentLoaded', () => {
    const photoInput = document.getElementById('home-photo-files');
    if (photoInput) {
        photoInput.addEventListener('change', function() {
            addNewHomePhotos(Array.from(this.files));
            this.value = ''; // Reset input
        });
    }

    // Setup drag-and-drop for home photos
    const dropZone = document.getElementById('home-photo-drop-zone');
    if (dropZone) {
        dropZone.addEventListener('dragenter', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });

        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        dropZone.addEventListener('dragleave', (e) => {
            // Only remove highlight if leaving the drop zone entirely
            if (e.target === dropZone) {
                dropZone.classList.remove('drag-over');
            }
        });

        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');

            const files = Array.from(e.dataTransfer.files).filter(file =>
                file.type.startsWith('image/')
            );

            if (files.length > 0) {
                addNewHomePhotos(files);
            }
        });

        // Make the entire drop zone clickable to open file picker
        dropZone.addEventListener('click', (e) => {
            // Don't trigger if clicking the button
            if (!e.target.classList.contains('browse-btn')) {
                document.getElementById('home-photo-files').click();
            }
        });
    }
});

// Handle Home / Contact form submission
document.addEventListener('DOMContentLoaded', () => {
    // The Home and Contact forms both write the whole of home-config.json.
    // Every field of both forms stays in the DOM, so collectHomeConfig() can
    // read everything whichever form was submitted.
    [['home-form', 'Home page'], ['contact-admin-form', 'Contact page']].forEach(([formId, label]) => {
        const form = document.getElementById(formId);
        if (!form) return;
        form.addEventListener('submit', async function(e) {
            e.preventDefault();
            try {
                await saveHomeConfig(collectHomeConfig(), newHomePhotos, homePhotosToDelete);
                alert(`${label} updated successfully!`);
                // Reload to show new photos
                await loadHomeConfig();
            } catch (error) {
                alert(`Error saving ${label.toLowerCase()}: ` + error.message);
            }
        });
    });
});

// Read every home-config.json field from the Home and Contact admin forms
function collectHomeConfig() {
    const value = id => document.getElementById(id).value.trim();
    return {
        allProfilePhotos: homePhotos, // All photos in collection
        selectedProfilePhotos: homeConfig?.selectedProfilePhotos || [],
        tagline: value('home-tagline'),
        about: value('home-about'),
        professionalBackground: {
            current: value('home-current'),
            education: value('home-education'),
            specialties: value('home-specialties'),
            technologies: value('home-technologies')
        },
        // contact.html
        contactImage: document.getElementById('home-contact-image').value || '',
        contactIntro: value('home-contact-intro')
    };
}

// Fill the contact-page photo select from the saved profile photo collection
function populateContactImageSelect(current) {
    const select = document.getElementById('home-contact-image');
    if (!select) return;
    select.innerHTML = '<option value="">None</option>';

    (homeConfig?.allProfilePhotos || []).forEach(path => {
        const option = document.createElement('option');
        option.value = path;
        option.textContent = path.split('/').pop();
        select.appendChild(option);
    });

    if (current && !Array.from(select.options).some(o => o.value === current)) {
        const option = document.createElement('option');
        option.value = current;
        option.textContent = `${current} (current)`;
        select.appendChild(option);
    }
    select.value = current;
}

// Save home config to GitHub
async function saveHomeConfig(config, newPhotos = [], photosToDelete = []) {
    if (!githubToken) {
        throw new Error('Please save your GitHub token first');
    }

    loadGitHubConfig();
    showProgress('Saving home page...', 0);

    try {
        const treeItems = [];

        // Upload new photos under the paths assigned when they were added
        for (let i = 0; i < newPhotos.length; i++) {
            const photo = newPhotos[i];
            showProgress(`Uploading photo ${i + 1}/${newPhotos.length}...`, 10 + (i / newPhotos.length) * 40);

            const prepared = await prepareImageForUpload(photo);
            // A small JPEG passes through unchanged, so the path's extension may
            // differ from the pre-assigned one; keep them in step.
            const photoPath = (photo.repoPath || `photos/profile-${Date.now()}-${i}.jpg`).replace(/\.[a-z0-9]+$/i, `.${prepared.ext}`);
            photo.repoPath = photoPath;
            const sha = await uploadFileBlob(photo, prepared);
            treeItems.push({ path: photoPath, sha: sha, mode: '100644', type: 'blob' });

            if (!config.allProfilePhotos.includes(photoPath)) {
                config.allProfilePhotos.push(photoPath);
            }
        }

        // Deleted photos: remove the file and every reference to it
        photosToDelete.forEach(photoPath => {
            treeItems.push({ path: photoPath, sha: null, mode: '100644', type: 'blob' });
            config.allProfilePhotos = config.allProfilePhotos.filter(p => p !== photoPath);
            config.selectedProfilePhotos = (config.selectedProfilePhotos || []).filter(p => p !== photoPath);
            if (config.contactImage === photoPath) config.contactImage = '';
        });

        showProgress('Uploading configuration...', 55);
        const configBlob = await createBlob(encodeBase64Utf8(JSON.stringify(config, null, 2)));
        treeItems.push({ path: 'home-config.json', sha: configBlob.sha, mode: '100644', type: 'blob' });

        await commitTree(treeItems, 'Update home page configuration and photos', message => showProgress(message, 80));

        showProgress('Complete!', 100);
        homeConfig = config;
        setTimeout(() => hideProgress(), 1000);

    } catch (error) {
        hideProgress();
        throw error;
    }
}
