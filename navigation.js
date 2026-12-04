// Dynamic navigation system
let tabsConfig = null;
let currentTab = null;
let currentSubtype = null;

// Load tabs configuration
async function loadTabsConfig() {
    try {
        const response = await fetch('tabs-config.json');
        tabsConfig = await response.json();
        return tabsConfig;
    } catch (error) {
        console.error('Error loading tabs config:', error);
        return null;
    }
}

// Determine current page/tab
function getCurrentPage() {
    const path = window.location.pathname;
    const page = path.split('/').pop().replace('.html', '');

    if (page === '' || page === 'index') {
        return 'home';
    }

    // If we're on content.html, get tab from URL parameter
    if (page === 'content') {
        const params = new URLSearchParams(window.location.search);
        return params.get('tab') || 'content';
    }

    return page;
}

// Get current subtype from URL
function getCurrentSubtype() {
    const params = new URLSearchParams(window.location.search);
    return params.get('subtype');
}

// Initialize navigation
async function initNavigation() {
    const config = await loadTabsConfig();
    if (!config) return;

    const page = getCurrentPage();
    currentSubtype = getCurrentSubtype();

    // Find current tab
    currentTab = config.tabs.find(tab => tab.id === page);

    // Render navigation (tabs with subtypes get a hover dropdown)
    renderNavigation(config, page);

    // Load header text if on a tab page
    if (currentTab && currentTab.headerText) {
        loadHeaderText(currentTab.headerText);
    }
}

// Load header text for the page
function loadHeaderText(headerText) {
    const headerElement = document.getElementById('page-header-text');
    if (headerElement && headerText) {
        headerElement.textContent = headerText;
    }
}

// Render main navigation
function renderNavigation(config, currentPage) {
    const navMenu = document.querySelector('.nav-menu');
    if (!navMenu) return;

    // Clear existing items
    navMenu.innerHTML = '';

    // Add Home link
    const homeLi = document.createElement('li');
    const homeLink = document.createElement('a');
    homeLink.href = 'index.html#home';
    homeLink.textContent = 'Home';
    if (currentPage === 'home') {
        homeLink.classList.add('active');
    }
    homeLi.appendChild(homeLink);
    navMenu.appendChild(homeLi);

    // Add tab links
    config.tabs.forEach(tab => {
        if (!tab.enabled) return;

        const li = document.createElement('li');
        const a = document.createElement('a');
        // Route all tabs through content.html with tab parameter
        a.href = `content.html?tab=${tab.id}`;
        a.textContent = tab.label;

        if (currentPage === tab.id) {
            a.classList.add('active');
        }

        li.appendChild(a);

        // Subtypes: hover dropdown with "All" + one entry per subtype
        if (tab.subtypes && tab.subtypes.length > 0) {
            li.className = 'nav-item has-dropdown';
            a.setAttribute('aria-haspopup', 'true');
            a.setAttribute('aria-expanded', 'false');

            const menu = document.createElement('ul');
            menu.className = 'nav-dropdown';

            const entries = [{ id: '', label: 'All', href: `content.html?tab=${tab.id}` }]
                .concat(tab.subtypes.map(st => ({ id: st.id, label: `${st.icon || ''} ${st.label}`.trim(), href: `content.html?tab=${tab.id}&subtype=${st.id}` })));

            entries.forEach(entry => {
                const item = document.createElement('li');
                const link = document.createElement('a');
                link.href = entry.href;
                link.textContent = entry.label;
                if (currentPage === tab.id && (currentSubtype || '') === entry.id) {
                    link.classList.add('active');
                }
                item.appendChild(link);
                menu.appendChild(item);
            });

            li.appendChild(menu);

            // Touch devices have no hover: the first tap opens the menu, the
            // second (or a tap on an entry) follows the link.
            a.addEventListener('click', (e) => {
                if (!window.matchMedia('(hover: none)').matches) return;
                if (!li.classList.contains('open')) {
                    e.preventDefault();
                    document.querySelectorAll('.nav-item.open').forEach(o => o.classList.remove('open'));
                    li.classList.add('open');
                    a.setAttribute('aria-expanded', 'true');
                }
            });
        }

        navMenu.appendChild(li);
    });

    // Tap outside closes any open dropdown
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.nav-item.open')) {
            document.querySelectorAll('.nav-item.open').forEach(o => {
                o.classList.remove('open');
                o.querySelector('a').setAttribute('aria-expanded', 'false');
            });
        }
    });

    // Add Contact link
    const contactLi = document.createElement('li');
    const contactLink = document.createElement('a');
    contactLink.href = 'contact.html';
    contactLink.textContent = 'Contact';
    if (currentPage === 'contact') {
        contactLink.classList.add('active');
    }
    contactLi.appendChild(contactLink);
    navMenu.appendChild(contactLi);
}

// Export current filter state for use by page scripts
function getActiveFilter() {
    return {
        tab: currentTab,
        subtype: currentSubtype
    };
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', initNavigation);
